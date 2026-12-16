import type {
  ErrorCode,
  PillarStep,
  SafetyNoticeKind,
  SessionPillar,
  SessionState,
  TurnInput,
  TutorEvent,
  TutoringSession,
  UiComponent,
  UiQuestion,
  WhiteboardBlock,
} from '@tutoria/contracts';

/**
 * Session state for the tutoring screen (M05). Pure: the turn runner feeds it the SSE events of
 * the turn in flight and the local actions; resume, reconnect and replays are tested without a
 * server (M05-AC01, M05-AC02). The flow itself is decided by the engine on the server; this only
 * mirrors it.
 */

/** `TutorAvatar` states (X01-R11), driven by events only (M05-R09). */
export type AvatarState =
  | 'greeting'
  | 'listening'
  | 'explaining'
  | 'thinking'
  | 'hint'
  | 'celebrating'
  | 'resting'
  | 'error';

export type GradingResult = Extract<TutorEvent, { event: 'grading.result' }>['data'];

/** One bubble of the conversation, persisted or local. */
export interface ConversationMessage {
  /** Message id, the tutor's `turnId`, or the `clientTurnId` of a local student bubble. */
  key: string;
  role: 'student' | 'tutor' | 'system_event';
  content: string;
  /** Structured input of a student message (choice ids, help action...). */
  input: TurnInput | null;
  components: UiComponent[];
  /** Student answers only: set by `grading.result` (M05-R14). Not kept on resume. */
  grading: GradingResult | null;
  /** Tutor messages only: the safety protocol kind (M05-R16). */
  safety: SafetyNoticeKind | null;
}

export type TurnStatus = 'sending' | 'streaming' | 'reconnecting' | 'failed';

/** `code` is null when the connection itself failed (no `error` event). */
export interface TurnFailure {
  code: ErrorCode | null;
  retryable: boolean;
}

export interface PendingTurn {
  clientTurnId: string;
  input: TurnInput;
  status: TurnStatus;
  failure: TurnFailure | null;
}

/** The tutor message being streamed by the turn in flight (M05-R04, M05-R05). */
export interface StreamingTurn {
  turnId: string;
  text: string;
  components: UiComponent[];
  safety: SafetyNoticeKind | null;
  /** A graded answer was correct or a pillar became understood in this turn. */
  celebrate: boolean;
}

export interface SessionView {
  session: TutoringSession;
  pillars: SessionPillar[];
  messages: ConversationMessage[];
  pendingQuestion: UiQuestion | null;
  pendingTurn: PendingTurn | null;
  streaming: StreamingTurn | null;
  /** Blocks of the latest whiteboard; `open` matters on the phone only (M05-R06). */
  board: { blocks: WhiteboardBlock[]; open: boolean };
  avatar: AvatarState;
}

export type SessionAction =
  /** Build or rebuild the screen from `POST /v1/sessions` or `GET /v1/sessions/:id` (M05-R18). */
  | { type: 'hydrate'; state: SessionState }
  /** The student sends a turn: optimistic bubble, the id is kept until `turn.completed` (M05-R11). */
  | { type: 'send'; clientTurnId: string; input: TurnInput }
  /** One SSE event of the turn `clientTurnId` (already parsed with `TutorEvent`). */
  | { type: 'event'; clientTurnId: string; event: TutorEvent }
  /** The stream dropped before `turn.completed`; the runner is retrying the same id. */
  | { type: 'stream_dropped'; clientTurnId: string }
  /** The runner gave up after its retries; the screen shows «Reintentar». */
  | { type: 'stream_failed'; clientTurnId: string }
  /** «Reintentar»: the same turn again, same `clientTurnId` (M05-R18, M05-R19). */
  | { type: 'retry'; clientTurnId: string }
  | { type: 'set_board_open'; open: boolean };

const EXPLAIN_STEPS: readonly PillarStep[] = ['explain', 'reexplain'];

export function sessionFromState(state: SessionState): SessionView {
  const messages = state.messages.map((m): ConversationMessage => ({
    key: m.id,
    role: m.role,
    content: m.content,
    input: m.input,
    components: m.uiComponents,
    grading: null,
    safety: null,
  }));
  return {
    session: state.session,
    pillars: state.pillars,
    messages,
    pendingQuestion: state.pendingQuestion,
    pendingTurn: null,
    streaming: null,
    board: { blocks: latestBoard(messages), open: false },
    avatar: messages.length === 0 ? 'greeting' : 'listening',
  };
}

export function sessionReducer(view: SessionView, action: SessionAction): SessionView {
  switch (action.type) {
    case 'hydrate':
      return sessionFromState(action.state);

    case 'send': {
      // A failed turn does not block a new one: the student may ask something else instead of
      // retrying, and a non-retryable error ends the turn (M05-R19).
      if (isTurnInFlight(view)) return view;
      const bubble: ConversationMessage | null =
        action.input.kind === 'start'
          ? null
          : {
              key: action.clientTurnId,
              role: 'student',
              content: action.input.kind === 'text' ? action.input.text : '',
              input: action.input,
              components: [],
              grading: null,
              safety: null,
            };
      return {
        ...view,
        messages: bubble ? [...view.messages, bubble] : view.messages,
        pendingTurn: {
          clientTurnId: action.clientTurnId,
          input: action.input,
          status: 'sending',
          failure: null,
        },
        streaming: null,
        avatar: action.input.kind === 'start' ? 'greeting' : 'thinking',
      };
    }

    case 'event':
      if (view.pendingTurn?.clientTurnId !== action.clientTurnId) return view;
      return applyEvent(view, view.pendingTurn, action.event);

    case 'stream_dropped':
      return updateTurn(view, action.clientTurnId, { status: 'reconnecting' });

    case 'stream_failed': {
      const next = updateTurn(view, action.clientTurnId, {
        status: 'failed',
        failure: { code: null, retryable: true },
      });
      return next === view ? view : { ...next, streaming: null, avatar: 'error' };
    }

    case 'retry': {
      if (view.pendingTurn?.status !== 'failed' || !view.pendingTurn.failure?.retryable) {
        return view;
      }
      const next = updateTurn(view, action.clientTurnId, { status: 'sending', failure: null });
      return next === view ? view : { ...next, avatar: 'thinking' };
    }

    case 'set_board_open':
      return { ...view, board: { ...view.board, open: action.open } };
  }
}

function applyEvent(view: SessionView, turn: PendingTurn, event: TutorEvent): SessionView {
  switch (event.event) {
    case 'turn.accepted':
      // A retry replays the turn from its first event (BE-TUT-02): start the text over so a
      // replay never shows it twice.
      return {
        ...view,
        pendingTurn: { ...turn, status: 'streaming', failure: null },
        streaming: {
          turnId: event.data.turnId,
          text: '',
          components: [],
          safety: null,
          celebrate: false,
        },
      };

    case 'grading.result': {
      const streaming = ensureStreaming(view);
      return {
        ...view,
        messages: attachGrading(view.messages, event.data),
        streaming: { ...streaming, celebrate: streaming.celebrate || event.data.correct },
      };
    }

    case 'pillar.updated': {
      const streaming = ensureStreaming(view);
      let becameUnderstood = false;
      const pillars = view.pillars.map((p) => {
        if (p.objectiveId !== event.data.objectiveId) return p;
        becameUnderstood = event.data.status === 'understood' && p.status !== 'understood';
        return { ...p, status: event.data.status, step: event.data.step };
      });
      return {
        ...view,
        pillars,
        streaming: { ...streaming, celebrate: streaming.celebrate || becameUnderstood },
      };
    }

    case 'message.delta': {
      const streaming = ensureStreaming(view);
      const next = { ...view, streaming: { ...streaming, text: streaming.text + event.data.text } };
      return { ...next, avatar: streamingAvatar(next, turn) };
    }

    case 'ui.component': {
      const streaming = ensureStreaming(view);
      const component = event.data;
      return {
        ...view,
        streaming: { ...streaming, components: [...streaming.components, component] },
        board:
          component.kind === 'whiteboard' ? { blocks: component.blocks, open: true } : view.board,
      };
    }

    case 'safety.notice': {
      const streaming = ensureStreaming(view);
      return { ...view, streaming: { ...streaming, safety: event.data.kind } };
    }

    case 'turn.completed': {
      const streaming = view.streaming ?? emptyStreaming(event.data.turnId);
      const tutor: ConversationMessage | null =
        streaming.text || streaming.components.length > 0 || streaming.safety
          ? {
              key: event.data.turnId,
              role: 'tutor',
              content: streaming.text,
              input: null,
              components: streaming.components,
              grading: null,
              safety: streaming.safety,
            }
          : null;
      const next: SessionView = {
        ...view,
        session: { ...view.session, status: event.data.sessionStatus },
        messages: tutor ? [...view.messages, tutor] : view.messages,
        pendingQuestion: resolvePendingQuestion(
          view.pendingQuestion,
          streaming.components,
          event.data.pendingQuestionId,
        ),
        pendingTurn: null,
        streaming: null,
      };
      return { ...next, avatar: completedAvatar(streaming, turn) };
    }

    case 'error':
      return {
        ...view,
        pendingTurn: {
          ...turn,
          status: 'failed',
          failure: { code: event.data.code, retryable: event.data.retryable },
        },
        streaming: null,
        avatar: event.data.retryable ? 'error' : 'listening',
      };
  }
}

/** The pillar being worked on, if any. */
export function currentPillar(view: SessionView): SessionPillar | null {
  return view.pillars.find((p) => p.status === 'in_progress') ?? null;
}

/**
 * The avatar to render, or null when it must not be on screen: a question waiting for an answer
 * in the verify step (M05-R09, X01-AC08).
 */
export function selectAvatar(view: SessionView): AvatarState | null {
  if (view.pendingQuestion && currentPillar(view)?.step === 'verify') return null;
  return view.avatar;
}

/** The help buttons and answer controls are disabled while a turn is on its way (M05-R10). */
export function isTurnInFlight(view: SessionView): boolean {
  return view.pendingTurn !== null && view.pendingTurn.status !== 'failed';
}

function streamingAvatar(view: SessionView, turn: PendingTurn): AvatarState {
  if (turn.input.kind === 'start') return 'greeting';
  if (view.streaming?.celebrate) return 'celebrating';
  if (turn.input.kind === 'help' && turn.input.action === 'hint') return 'hint';
  const step = currentPillar(view)?.step;
  return step && EXPLAIN_STEPS.includes(step) ? 'explaining' : 'listening';
}

function completedAvatar(streaming: StreamingTurn, turn: PendingTurn): AvatarState {
  if (streaming.components.some((c) => c.kind === 'suggest_break')) return 'resting';
  if (turn.input.kind === 'start') return 'greeting';
  if (streaming.celebrate) return 'celebrating';
  if (turn.input.kind === 'help' && turn.input.action === 'hint') return 'hint';
  return 'listening';
}

function resolvePendingQuestion(
  current: UiQuestion | null,
  components: UiComponent[],
  pendingQuestionId: string | undefined,
): UiQuestion | null {
  if (!pendingQuestionId) return null;
  const fresh = components.find(
    (c): c is UiQuestion => c.kind === 'question' && c.questionId === pendingQuestionId,
  );
  if (fresh) return fresh;
  // A help turn keeps the question pending without sending it again.
  return current?.questionId === pendingQuestionId ? current : null;
}

function attachGrading(
  messages: ConversationMessage[],
  grading: GradingResult,
): ConversationMessage[] {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m?.role === 'student' && m.input && 'questionId' in m.input) {
      if (m.input.questionId !== grading.questionId) return messages;
      const next = [...messages];
      next[i] = { ...m, grading };
      return next;
    }
  }
  return messages;
}

function latestBoard(messages: ConversationMessage[]): WhiteboardBlock[] {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const components = messages[i]?.components ?? [];
    for (let j = components.length - 1; j >= 0; j -= 1) {
      const c = components[j];
      if (c?.kind === 'whiteboard') return c.blocks;
    }
  }
  return [];
}

function updateTurn(
  view: SessionView,
  clientTurnId: string,
  patch: Partial<PendingTurn>,
): SessionView {
  if (view.pendingTurn?.clientTurnId !== clientTurnId) return view;
  return { ...view, pendingTurn: { ...view.pendingTurn, ...patch } };
}

function ensureStreaming(view: SessionView): StreamingTurn {
  return view.streaming ?? emptyStreaming('');
}

function emptyStreaming(turnId: string): StreamingTurn {
  return { turnId, text: '', components: [], safety: null, celebrate: false };
}
