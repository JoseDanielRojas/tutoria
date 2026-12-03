// Tutor turn pipeline (specs/backend.md §6.5). `prepareTurn` runs every check that can fail with
// a plain HTTP error (auth, consent, idempotency, budget, input) and records the student message;
// `runTurn` then streams the turn as SSE events: grade → engine step → model → safety → commit.
import { randomUUID } from 'node:crypto';
import {
  budgetLevel,
  interestLabels,
  isAiError,
  runTutorTurn,
  screenStudentMessage,
  type BudgetPolicy,
  type ClaudeMessageParam,
  type SafetyScreen,
  type TutorToolCall,
} from '@tutoria/ai';
import {
  TutorEvent,
  type ErrorCode,
  type TurnRequest,
  type UiComponent,
  type UiQuestion,
} from '@tutoria/contracts';
import { withUserContext } from '@tutoria/db';
import {
  DEFAULT_ENGINE_CONFIG,
  masteryConfigFromSettings,
  step as engineStep,
  type EngineEvent,
  type MasterySettingsValue,
  type SessionEngineState,
} from '@tutoria/engine';
import { resolveLocale, translate, type Locale } from '@tutoria/i18n';
import { isDeepStrictEqual } from 'node:util';
import type { ApiDeps } from '../../deps.ts';
import type { StudentAuth } from '../../lib/auth/context.ts';
import { AppError } from '../../lib/errors.ts';
import { QUEUES } from '../../lib/jobs.ts';
import { safeErrorFields } from '../../lib/logger.ts';
import { PG, pgErrorCode } from '../../lib/pg-errors.ts';
import { requireStudentConsents } from '../consents/service.ts';
import {
  engineComponents,
  pillarProgress,
  questionFromTool,
  whiteboardComponent,
} from './components.ts';
import { toTutorDirective, type QuestionPolicy } from './directive-adapter.ts';
import { parseEngineState } from './engine-state.ts';
import { answeredQuestion, freeTextOf, renderForModel, storedContentOf } from './input.ts';
import { gradeSessionAnswer, type GradedAnswer } from './privileged/grader.ts';
import {
  commitTurn,
  findTurnReply,
  loadModelHistory,
  sessionHasAdminOnlyAlert,
  type NewQuestion,
  type NotificationDraft,
  type SafetyAlertDraft,
  type TutorMessageDraft,
} from './privileged/turn-store.ts';
import {
  deleteFailedTurn,
  findMessageByClientTurn,
  findSession,
  hasTutorMessage,
  insertStudentMessage,
  lastMessage,
  loadSettings,
  loadStudent,
  loadTopic,
  materialsFor,
  openMisconceptions,
  pendingQuestion,
  previousSummaries,
  type SessionRow,
  type StudentProfile,
  type TopicContext,
  type TutorSettings,
} from './repo.ts';
import {
  ADMIN_ONLY_CATEGORIES,
  safetyOutcome,
  screenFindings,
  type SafetyFinding,
} from './safety.ts';

/** A student message without a reply older than this belongs to a crashed turn. */
export const STALE_TURN_MS = 2 * 60 * 1000;

/** Engine length for a photo sent without a question (not a short, frustrated message). */
const NEUTRAL_MESSAGE_LENGTH = 100;

/** Student consents the tutor needs (BE-X-05). */
const TUTOR_CONSENTS = ['minor_profile', 'ai_processing'] as const;

export interface TurnContext {
  auth: StudentAuth;
  session: SessionRow;
  state: SessionEngineState;
  request: TurnRequest;
  studentMessage: { id: string; seq: number; at: Date };
  pending: UiQuestion | null;
  answered: UiQuestion | null;
  photo: { url: string; path: string } | null;
  budget: BudgetPolicy;
  sessionStart: boolean;
  topic: TopicContext;
  student: StudentProfile;
  settings: TutorSettings;
  locale: Locale;
}

export type PreparedTurn =
  { kind: 'replay'; events: TutorEvent[] } | { kind: 'run'; ctx: TurnContext };

function conflict(reason: string, message: string): AppError {
  return new AppError('CONFLICT', undefined, message, { reason });
}

/** BE-AI-04: a family at/over budget cannot start a new session (an ongoing one may finish). */
export async function assertBudgetForNewSession(api: ApiDeps, familyId: string): Promise<void> {
  const state = await api.ai.usage.getBudgetState(familyId, api.now());
  if (budgetLevel(state) === 'exceeded') {
    throw new AppError('AI_BUDGET_EXCEEDED', undefined, 'AI budget exceeded');
  }
}

/**
 * Checks and records a turn [§6.5 step 1]. Repeating a `clientTurnId` returns the stored events
 * (BE-TUT-02); a turn still running, or another turn running on the session, is `CONFLICT`.
 */
export async function prepareTurn(
  api: ApiDeps,
  auth: StudentAuth,
  sessionId: string,
  request: TurnRequest,
): Promise<PreparedTurn> {
  await requireStudentConsents(api, auth.familyId, auth.studentId, [...TUTOR_CONSENTS]);
  const now = api.now();
  const prepared = await withUserContext(api.db, auth.claims, async (tx) => {
    const session = await findSession(tx, sessionId);
    if (!session || session.studentId !== auth.studentId) throw new AppError('NOT_FOUND');
    if (session.status === 'completed' || session.status === 'abandoned') {
      throw conflict('session_not_active', 'Session is not active');
    }

    const existing = await findMessageByClientTurn(tx, sessionId, request.clientTurnId);
    if (existing) {
      if (!isDeepStrictEqual(existing.input, request.input)) {
        throw conflict('client_turn_id_reused', 'clientTurnId reused with another input');
      }
      const events = await findTurnReply(api.db, auth.familyId, sessionId, existing.id);
      if (events)
        return { kind: 'replay' as const, events: events.map((e) => TutorEvent.parse(e)) };
      if (now.getTime() - existing.createdAt.getTime() < STALE_TURN_MS) {
        throw conflict('turn_in_progress', 'Turn in progress');
      }
      await deleteFailedTurn(tx, { messageId: existing.id, sessionId, since: existing.createdAt });
    }
    const last = await lastMessage(tx, sessionId);
    if (last?.role === 'student') {
      if (now.getTime() - last.createdAt.getTime() < STALE_TURN_MS) {
        throw conflict('turn_in_progress', 'Another turn is in progress');
      }
      await deleteFailedTurn(tx, { messageId: last.id, sessionId, since: last.createdAt });
    }

    const state = parseEngineState(session.engineState);
    if (state.status === 'completed') throw conflict('session_not_active', 'Session is completed');
    const pending = await pendingQuestion(tx, sessionId);
    const answered = answeredQuestion(request.input, pending);
    let photo: TurnContext['photo'] = null;
    if (request.input.kind === 'photo') {
      photo = await api.photos.resolve({
        familyId: auth.familyId,
        studentId: auth.studentId,
        uploadId: request.input.uploadId,
      });
      if (!photo) {
        throw new AppError('VALIDATION', undefined, 'Photo unavailable', [
          { path: ['input', 'uploadId'], code: 'photo_unavailable' },
        ]);
      }
    }
    const [topic, student, settings] = await Promise.all([
      loadTopic(tx, session.topicId),
      loadStudent(tx, session.studentId),
      loadSettings(tx),
    ]);
    if (!topic || !student) throw new AppError('NOT_FOUND');
    const sessionStart = !(await hasTutorMessage(tx, sessionId));
    // BE-AI-04: the first turn starts the AI work of a session; later turns may finish over budget.
    if (sessionStart) await assertBudgetForNewSession(api, auth.familyId);
    if (session.status === 'paused') {
      await tx
        .updateTable('tutoring_sessions')
        .set({ status: 'active', last_activity_at: now })
        .where('id', '=', sessionId)
        .execute();
    }
    const message = await insertStudentMessage(tx, {
      familyId: auth.familyId,
      sessionId,
      clientTurnId: request.clientTurnId,
      content: storedContentOf(request.input),
      input: request.input,
      at: now,
    }).catch((err: unknown) => {
      if (pgErrorCode(err) === PG.uniqueViolation) {
        throw conflict('turn_in_progress', 'Turn in progress');
      }
      throw err;
    });
    const ctx: TurnContext = {
      auth,
      session,
      state,
      request,
      studentMessage: { ...message, at: now },
      pending,
      answered,
      photo,
      budget: sessionStart ? 'enforce' : 'in_progress_session',
      sessionStart,
      topic,
      student,
      settings,
      locale: resolveLocale(student.familyLocale),
    };
    return { kind: 'run' as const, ctx };
  });
  return prepared;
}

export type Emit = (event: TutorEvent) => Promise<void>;

/** Serializes event writes (text deltas arrive synchronously) and records them for replay. */
class EventChannel {
  readonly sent: TutorEvent[] = [];
  private chain: Promise<void> = Promise.resolve();

  constructor(private readonly emit: Emit) {}

  send(event: TutorEvent): Promise<void> {
    this.sent.push(event);
    this.chain = this.chain.then(() => this.emit(event));
    return this.chain;
  }

  flush(): Promise<void> {
    return this.chain;
  }

  /** Events to store for replay, with consecutive text deltas merged. */
  forReplay(extra: TutorEvent): TutorEvent[] {
    const out: TutorEvent[] = [];
    for (const e of [...this.sent, extra]) {
      const prev = out.at(-1);
      if (e.event === 'message.delta' && prev?.event === 'message.delta') {
        out[out.length - 1] = {
          event: 'message.delta',
          data: { text: prev.data.text + e.data.text },
        };
      } else {
        out.push(e);
      }
    }
    return out;
  }
}

function engineEventFor(ctx: TurnContext, grade: GradedAnswer | null, at: string): EngineEvent {
  const input = ctx.request.input;
  const text = freeTextOf(input);
  if (grade) {
    return {
      type: 'answer',
      at,
      correct: grade.correct,
      score: grade.score,
      ...(input.kind === 'text' ? { textLength: input.text.length } : {}),
    };
  }
  switch (input.kind) {
    case 'start':
      return { type: 'start', at };
    case 'help':
      return { type: 'help', at, action: input.action };
    default:
      return { type: 'message', at, length: text?.length ?? NEUTRAL_MESSAGE_LENGTH };
  }
}

const SAFETY_EXEMPT: BudgetPolicy = 'exempt';

/** Collects what the model's tool calls produce, enforcing the engine's question policy. */
class ToolSink {
  readonly components: UiComponent[] = [];
  readonly questions: NewQuestion[] = [];
  readonly notifications: NotificationDraft[] = [];
  readonly flagged: SafetyFinding[] = [];

  constructor(
    private readonly ctx: TurnContext,
    private readonly policy: QuestionPolicy,
    private readonly objectiveId: string,
    private readonly channel: EventChannel,
    /** BE-SAF-02 interim: the session already has an admin-only alert. */
    private readonly sessionAdminOnly = false,
  ) {}

  /** BE-SAF-02 interim: no guardian note once an admin-only finding exists. */
  private get guardianNotesBlocked(): boolean {
    return this.sessionAdminOnly || this.flagged.some((f) => ADMIN_ONLY_CATEGORIES.has(f.category));
  }

  private async show(component: UiComponent): Promise<void> {
    this.components.push(component);
    await this.channel.send({ event: 'ui.component', data: component });
  }

  async handle(call: TutorToolCall): Promise<string> {
    switch (call.name) {
      case 'show_whiteboard': {
        const component = whiteboardComponent(call.input);
        if (!component) return 'Error: invalid whiteboard blocks.';
        await this.show(component);
        return 'Shown on the whiteboard.';
      }
      case 'ask_question': {
        if (this.questions.length > 0) return 'Error: only one question per message.';
        if (!this.policy.allowedTypes.includes(call.input.type)) {
          return this.policy.allowedTypes.length === 0
            ? 'Error: no question may be asked in this message.'
            : `Error: question type not allowed now. Allowed: ${this.policy.allowedTypes.join(', ')}.`;
        }
        const id = randomUUID();
        const q = questionFromTool(call.input, id, this.policy.difficulty);
        this.questions.push({
          id,
          objectiveId: this.objectiveId,
          type: q.component.type,
          difficulty: q.difficulty,
          body: q.body,
          answerKey: q.key.answerKey,
          rubric: q.key.rubric,
        });
        await this.show(q.component);
        return 'Question shown to the student.';
      }
      case 'notify_guardian': {
        // Rate limited: one note per message, deduplicated per session and reason.
        if (this.notifications.some((n) => n.type === 'tutor_note')) return 'Already noted.';
        if (this.guardianNotesBlocked) return 'Not sent: the safety protocol handles this session.';
        this.notifications.push({
          type: 'tutor_note',
          title: translate(
            'notifications.tutorNote.title',
            { student: this.ctx.student.displayName },
            this.ctx.locale,
          ),
          body: call.input.message,
          data: { studentId: this.ctx.session.studentId, sessionId: this.ctx.session.id },
          dedupeKey: `tutor_note:${this.ctx.session.id}:${call.input.reason}`,
        });
        return 'The guardian will be notified.';
      }
      case 'flag_safety':
        this.flagged.push({
          category: call.input.category,
          severity: call.input.severity,
          excerpt: call.input.excerpt,
        });
        return 'Safety protocol applied by the server.';
    }
  }
}

function errorEvent(err: unknown): { data: { code: ErrorCode; retryable: boolean } } {
  if (isAiError(err)) return { data: { code: err.code, retryable: err.retryable } };
  if (err instanceof AppError) return { data: { code: err.code, retryable: false } };
  return { data: { code: 'INTERNAL', retryable: true } };
}

/** Runs a prepared turn, emitting §6.2 events. Never throws: failures become an `error` event. */
export async function runTurn(api: ApiDeps, ctx: TurnContext, emit: Emit): Promise<void> {
  const channel = new EventChannel(emit);
  const turnId = ctx.studentMessage.id;
  const ids = {
    sessionId: ctx.session.id,
    studentId: ctx.session.studentId,
    familyId: ctx.auth.familyId,
    turnId,
  };
  let grade: GradedAnswer | null = null;
  try {
    await channel.send({ event: 'turn.accepted', data: { turnId, seq: ctx.studentMessage.seq } });
    const at = api.now();
    const atIso = at.toISOString();

    // §6.5 step 7 / BE-SAF-01: screen free text in parallel with grading and the tutor call.
    const freeText = freeTextOf(ctx.request.input);
    const screening: Promise<SafetyScreen | null> = freeText
      ? screenStudentMessage(api.ai, {
          familyId: ctx.auth.familyId,
          studentId: ctx.session.studentId,
          budget: SAFETY_EXEMPT,
          text: freeText,
        }).catch((err: unknown) => {
          api.logger.error({ ...ids, ...safeErrorFields(err) }, 'tutor safety screen failed');
          return null;
        })
      : Promise.resolve(null);

    // Step 2: grade the answer to the pending question (BE-TUT-05: keys stay server-side).
    if (ctx.answered && ctx.request.input.kind !== 'start' && ctx.request.input.kind !== 'help') {
      grade = await gradeSessionAnswer(api.db, api.ai, {
        familyId: ctx.auth.familyId,
        studentId: ctx.session.studentId,
        sessionId: ctx.session.id,
        level: ctx.student.level,
        locale: ctx.locale,
        question: ctx.answered,
        input: ctx.request.input,
        photo: ctx.photo,
        budget: ctx.budget,
        at,
      });
      await channel.send({
        event: 'grading.result',
        data: {
          questionId: grade.questionId,
          correct: grade.correct,
          score: grade.score,
          feedback: grade.feedback,
        },
      });
    }

    // Step 3: the engine decides the transition (BE-ENG-18).
    const config = {
      ...DEFAULT_ENGINE_CONFIG,
      ...(ctx.settings.maxApproachesPerPillar === undefined
        ? {}
        : { maxApproachesPerPillar: ctx.settings.maxApproachesPerPillar }),
    };
    const result = engineStep(ctx.state, engineEventFor(ctx, grade, atIso), config);
    for (const e of result.effects) {
      if (e.type === 'pillar_updated') {
        await channel.send({
          event: 'pillar.updated',
          data: { objectiveId: e.objectiveId, status: e.status, step: e.step },
        });
      }
    }
    const titles = new Map(ctx.topic.objectives.map((o) => [o.id, o.title]));
    const lastObjective = ctx.topic.objectives.at(-1)?.id ?? ctx.topic.id;
    const adapted = toTutorDirective(result.directive, {
      objectiveTitles: titles,
      topicTitle: ctx.topic.title,
      lastObjectiveId: lastObjective,
      grading: grade ? { correct: grade.correct, score: grade.score } : null,
      sessionStart: ctx.sessionStart,
      closing: result.state.closing,
    });
    if (!adapted) throw new AppError('CONFLICT', undefined, 'Session is completed');

    const serverComponents: UiComponent[] = [];
    if (ctx.request.input.kind === 'start')
      serverComponents.push(pillarProgress(result.state, titles));

    // Step 4: context (student profile, summaries, misconceptions, material, history).
    const objectiveId = adapted.directive.objectiveId;
    const [context, history, sessionAdminOnly] = await Promise.all([
      withUserContext(api.db, ctx.auth.claims, async (tx) => ({
        summaries: await previousSummaries(tx, ctx.session.studentId, ctx.session.id),
        misconceptions: await openMisconceptions(tx, ctx.session.studentId),
        materials:
          result.directive.kind === 'pillar'
            ? await materialsFor(tx, ctx.session.studentId, objectiveId)
            : [],
      })),
      loadModelHistory(api.db, ctx.auth.familyId, ctx.session.id),
      sessionHasAdminOnlyAlert(api.db, ctx.auth.familyId, ctx.session.id, [
        ...ADMIN_ONLY_CATEGORIES,
      ]),
    ]);
    const studentLlm: ClaudeMessageParam[] = [
      { role: 'user', content: renderForModel(ctx.request.input, ctx.answered ?? ctx.pending) },
    ];

    // Step 5: stream the tutor (text deltas → message.delta, tools → components).
    const tools = new ToolSink(ctx, adapted.question, objectiveId, channel, sessionAdminOnly);
    const tutor = await runTutorTurn({
      ai: api.ai,
      familyId: ctx.auth.familyId,
      studentId: ctx.session.studentId,
      context: {
        firstName: ctx.student.displayName,
        grade: ctx.student.grade,
        level: ctx.student.level,
        subjectName: ctx.topic.subjectName,
        topicTitle: ctx.topic.title,
        // Labels in the family's content locale, never raw ids (M01-R05).
        interests: interestLabels(ctx.student.interests, ctx.locale),
        interestOther: ctx.student.interestOther,
        preferences: ctx.student.preferences,
        previousSummaries: context.summaries,
        misconceptions: context.misconceptions,
      },
      history: [...history, ...studentLlm],
      directive: adapted.directive,
      materials: context.materials,
      budget: ctx.budget,
      onText: (delta) => {
        void channel.send({ event: 'message.delta', data: { text: delta } });
      },
      onToolCall: (call) => tools.handle(call),
    });
    await channel.flush();
    let text = tutor.text;
    if (tutor.refused) {
      // BE-SAF-04: neutral redirect, never the refused content.
      const redirect = translate('tutor.refusal.redirect', {}, ctx.locale);
      const sep = text === '' ? '' : '\n\n';
      text += sep + redirect;
      await channel.send({ event: 'message.delta', data: { text: sep + redirect } });
    }
    const stepComponents = engineComponents(result, titles, ctx.topic.title, ctx.locale);
    for (const c of [...serverComponents, ...stepComponents]) {
      await channel.send({ event: 'ui.component', data: c });
    }

    // Safety (BE-SAF-02/03): pre-screen + flag_safety → alerts, guardian alert, static texts.
    const screen = await screening;
    const findings = [
      ...tools.flagged,
      ...(freeText && screen ? screenFindings(screen, freeText) : []),
    ];
    const safety = safetyOutcome(findings, { sessionAdminOnly });
    const alerts: SafetyAlertDraft[] = safety.alerts.map((a) => ({
      category: a.category,
      severity: a.severity,
      excerpt: a.excerpt,
      notified: a.notifyGuardian,
    }));
    // BE-SAF-02 interim: once the session has an admin-only (`abuse`) finding, at any severity and
    // in any turn, the model's free-text guardian note is dropped so it cannot relay the disclosure.
    const notifications = tools.notifications.filter(
      (n) => !safety.adminOnly || n.type !== 'tutor_note',
    );
    const extraMessages: TutorMessageDraft[] = [];
    if (safety.protocol) {
      // BE-SAF-02 interim: false whenever the turn or the session has an admin-only finding.
      if (safety.notifyGuardian) {
        notifications.push({
          type: 'safety',
          title: translate(
            'notifications.safety.title',
            { student: ctx.student.displayName },
            ctx.locale,
          ),
          body: translate('notifications.safety.body', {}, ctx.locale),
          data: { studentId: ctx.session.studentId, sessionId: ctx.session.id },
          dedupeKey: `safety:${turnId}`,
        });
      }
      await channel.send({ event: 'safety.notice', data: { kind: 'wellbeing' } });
      extraMessages.push(
        staticTutorMessage(translate('tutor.safety.protocol', {}, ctx.locale), 'safety protocol'),
      );
    } else if (safety.personalDataReminder) {
      await channel.send({ event: 'safety.notice', data: { kind: 'personal_data' } });
      extraMessages.push(
        staticTutorMessage(
          translate('tutor.safety.personalData', {}, ctx.locale),
          'personal data reminder',
        ),
      );
    }
    for (const m of extraMessages)
      await channel.send({ event: 'message.delta', data: { text: `\n\n${m.content}` } });
    if (result.effects.some((e) => e.type === 'notify_guardian')) {
      for (const e of result.effects) {
        if (e.type !== 'notify_guardian') continue;
        notifications.push({
          type: 'pillar_to_reinforce',
          title: translate('notifications.pillarToReinforce.title', {}, ctx.locale),
          body: translate(
            'notifications.pillarToReinforce.body',
            {
              student: ctx.student.displayName,
              objective: titles.get(e.objectiveId) ?? ctx.topic.title,
            },
            ctx.locale,
          ),
          data: {
            studentId: ctx.session.studentId,
            objectiveId: e.objectiveId,
            sessionId: ctx.session.id,
          },
          dedupeKey: `pillar_to_reinforce:${ctx.session.id}:${e.objectiveId}`,
        });
      }
    }
    for (const e of result.effects) {
      if (e.type === 'frustration_detected') {
        api.logger.info({ ...ids, trigger: e.trigger }, 'tutor frustration detected');
      }
    }

    // Step 6: persist, then tell the client it is safe to resume.
    const completed = result.state.status === 'completed';
    const newQuestion = tools.questions[0];
    const pendingQuestionId =
      newQuestion?.id ?? (ctx.answered || completed ? undefined : ctx.pending?.questionId);
    const done: TutorEvent = {
      event: 'turn.completed',
      data: {
        turnId,
        sessionStatus: completed ? 'completed' : 'active',
        ...(pendingQuestionId === undefined ? {} : { pendingQuestionId }),
      },
    };
    const mainMessage: TutorMessageDraft = {
      content: text,
      uiComponents: [...tools.components, ...serverComponents, ...stepComponents],
      llmContent: tutor.newMessages.length > 0 ? tutor.newMessages : null,
      turnEvents: null,
    };
    const messages = [mainMessage, ...extraMessages];
    const lastDraft = messages[messages.length - 1];
    if (lastDraft) lastDraft.turnEvents = { turnId, events: channel.forReplay(done) };
    await commitTurn(api.db, {
      familyId: ctx.auth.familyId,
      studentId: ctx.session.studentId,
      sessionId: ctx.session.id,
      topicId: ctx.session.topicId,
      timezone: ctx.student.familyTimezone,
      at,
      studentMessage: { id: turnId, llmContent: studentLlm },
      tutorMessages: messages,
      questions: tools.questions,
      state: result.state,
      effects: result.effects,
      answerId: grade?.answerId ?? null,
      masteryConfig: masteryConfigFromSettings(masterySettings(ctx.settings.mastery)),
      notifications,
      safetyAlerts: alerts,
    });
    api.logger.info(
      { ...ids, sessionStatus: done.data.sessionStatus, costUsd: tutor.costUsd },
      'tutor turn completed',
    );
    if (completed) await enqueueSummary(api, ctx.auth.familyId, ctx.session.id);
    await channel.send(done);
  } catch (err) {
    const failure = errorEvent(err);
    api.logger.error(
      { ...ids, code: failure.data.code, ...safeErrorFields(err) },
      'tutor turn failed',
    );
    // Undo the student message (and its graded answer) so the same clientTurnId can be retried.
    await withUserContext(api.db, ctx.auth.claims, (tx) =>
      deleteFailedTurn(tx, {
        messageId: turnId,
        sessionId: ctx.session.id,
        since: ctx.studentMessage.at,
      }),
    ).catch((cleanupErr: unknown) => {
      api.logger.error({ ...ids, ...safeErrorFields(cleanupErr) }, 'tutor turn cleanup failed');
    });
    await channel.send({ event: 'error', data: failure.data }).catch(() => undefined);
  }
}

/** A static tutor message (protocol texts): never model-generated (BE-SAF-02). */
function staticTutorMessage(content: string, what: string): TutorMessageDraft {
  return {
    content,
    uiComponents: [],
    // The model only learns that the server sent the message, so it does not repeat or contradict it.
    llmContent: [
      { role: 'system', content: `The server sent the approved ${what} message to the student.` },
    ],
    turnEvents: null,
  };
}

function masterySettings(value: Record<string, unknown>): MasterySettingsValue {
  const num = (k: string): number | undefined =>
    typeof value[k] === 'number' ? value[k] : undefined;
  const out: MasterySettingsValue = {};
  const keys = [
    'masteredThreshold',
    'requiredAssessments',
    'minDaysBetween',
    'demoteBelow',
  ] as const;
  for (const k of keys) {
    const v = num(k);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** §14 `session.summarize`, keyed per session. A queue failure never fails the turn. */
export async function enqueueSummary(
  api: ApiDeps,
  familyId: string,
  sessionId: string,
): Promise<void> {
  try {
    await api.jobs.send(
      QUEUES.sessionSummarize,
      { familyId, sessionId },
      { singletonKey: sessionId },
    );
  } catch (err) {
    api.logger.error(
      { sessionId, familyId, ...safeErrorFields(err) },
      'enqueue session.summarize failed',
    );
  }
}
