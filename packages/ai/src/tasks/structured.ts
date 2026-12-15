// Single-shot structured tasks: extraction (§5), classification (§5, §11), grading (§7),
// safety pre-screen (§10) and session summaries (BE-AI-05). Each one: fixed system prompt
// (cached), volatile data in the user message, strict JSON output validated with Zod.
import { z } from 'zod';
import type { AiClient } from '../claude/client.ts';
import type { BudgetPolicy } from '../features.ts';
import { loadPrompt, type SchoolLevel } from '../prompts.ts';
import {
  SafetyCategory,
  SafetySeverity,
  type AnswerKey,
  type QuestionType,
} from '../tools/tutor-tools.ts';

interface Ids {
  familyId: string;
  studentId: string | null;
  budget?: BudgetPolicy;
  signal?: AbortSignal;
}

function idsOf(ids: Ids) {
  return {
    familyId: ids.familyId,
    studentId: ids.studentId,
    ...(ids.budget === undefined ? {} : { budget: ids.budget }),
    ...(ids.signal === undefined ? {} : { signal: ids.signal }),
  };
}

/** Wraps untrusted text so the model treats it as data. */
function tagged(tag: string, text: string): string {
  return `<${tag}>\n${text.replaceAll(`</${tag}>`, '')}\n</${tag}>`;
}

// --- Extraction (BE-ING-02, BE-ING-03, BE-ING-07) ---------------------------------------------

export const ExtractionWarning = z.enum([
  'ILLEGIBLE_PAGE',
  'PARTIAL_PAGE',
  'NOT_SCHOOL_MATERIAL',
  'CONTAINS_PERSONAL_DATA',
  'MULTIPLE_TOPICS',
]);

export const ExtractionResult = z.object({
  text: z.string(),
  legibility: z.number().min(0).max(1),
  language: z.string(),
  subjectGuess: z.string().nullable(),
  topicGuess: z.string(),
  objectives: z
    .array(z.object({ title: z.string().min(1), templateObjectiveId: z.string().optional() }))
    .min(3)
    .max(6),
  templateTopicId: z.string().optional(),
  warnings: z.array(ExtractionWarning),
});
export type ExtractionResult = z.infer<typeof ExtractionResult>;

export type PageSource =
  | { kind: 'image_url'; url: string }
  | { kind: 'image_base64'; mediaType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string }
  | { kind: 'pdf_base64'; data: string }
  /** Already-digital text (e.g. a text PDF page or an eval fixture). */
  | { kind: 'text'; text: string };

export interface CurriculumTemplate {
  topics: Array<{ id: string; title: string; objectives: Array<{ id: string; title: string }> }>;
}

/** BE-ING-03: a page below this legibility needs a retake. */
export const MIN_LEGIBILITY = 0.5;

export async function extractPage(
  ai: AiClient,
  input: Ids & {
    page: PageSource;
    subjects: Array<{ code: string; name: string }>;
    template?: CurriculumTemplate;
  },
): Promise<ExtractionResult> {
  const request = [
    `Subject codes: ${input.subjects.map((s) => `${s.code} (${s.name})`).join(', ')}`,
    input.template
      ? `Curriculum template:\n${JSON.stringify(input.template)}`
      : 'Curriculum template: none',
  ].join('\n');
  const page =
    input.page.kind === 'image_url'
      ? { type: 'image' as const, source: { type: 'url' as const, url: input.page.url } }
      : input.page.kind === 'image_base64'
        ? {
            type: 'image' as const,
            source: {
              type: 'base64' as const,
              media_type: input.page.mediaType,
              data: input.page.data,
            },
          }
        : input.page.kind === 'pdf_base64'
          ? {
              type: 'document' as const,
              source: {
                type: 'base64' as const,
                media_type: 'application/pdf' as const,
                data: input.page.data,
              },
            }
          : { type: 'text' as const, text: tagged('page_text', input.page.text) };
  const { data } = await ai.callStructured(
    {
      feature: 'extract',
      ...idsOf(input),
      system: { stable: loadPrompt('extract.system') },
      messages: [{ role: 'user', content: [page, { type: 'text', text: request }] }],
      maxTokens: 16_000,
      timeoutMs: 100_000,
      cacheConversation: false,
    },
    ExtractionResult,
  );
  const known = new Set(input.subjects.map((s) => s.code));
  const warnings = new Set(data.warnings);
  if (data.legibility < MIN_LEGIBILITY) warnings.add('ILLEGIBLE_PAGE');
  return {
    ...data,
    subjectGuess:
      data.subjectGuess !== null && known.has(data.subjectGuess) ? data.subjectGuess : null,
    warnings: [...warnings],
  };
}

// --- Classification (BE-ING-06 chunk tagging, BE-CAL-03 subject detection) --------------------

export const SubjectClassification = z.object({
  subjectCode: z.string().nullable(),
  eventType: z.enum(['exam', 'assignment', 'project', 'holiday', 'meeting', 'activity', 'notice']),
  confidence: z.number().min(0).max(1),
});
export type SubjectClassification = z.infer<typeof SubjectClassification>;

/** BE-CAL-03: below this confidence the event stays `proposed` for guardian confirmation. */
export const MIN_SUBJECT_CONFIDENCE = 0.7;

export async function classifySubject(
  ai: AiClient,
  input: Ids & { title: string; subjects: Array<{ code: string; name: string }> },
): Promise<SubjectClassification> {
  const { data } = await ai.callStructured(
    {
      feature: 'classify',
      ...idsOf(input),
      system: { stable: loadPrompt('classify-subject.system') },
      messages: [
        {
          role: 'user',
          content: `Subject codes: ${input.subjects.map((s) => `${s.code} (${s.name})`).join(', ')}\n${tagged('title', input.title)}`,
        },
      ],
      maxTokens: 4_000,
      timeoutMs: 20_000,
      cacheConversation: false,
    },
    SubjectClassification,
  );
  const known = new Set(input.subjects.map((s) => s.code));
  return data.subjectCode !== null && !known.has(data.subjectCode)
    ? { ...data, subjectCode: null, confidence: 0 }
    : data;
}

export const ObjectiveTags = z.object({ objectiveIds: z.array(z.string()) });

export async function tagChunkObjectives(
  ai: AiClient,
  input: Ids & { chunk: string; objectives: Array<{ id: string; title: string }> },
): Promise<string[]> {
  const { data } = await ai.callStructured(
    {
      feature: 'classify',
      ...idsOf(input),
      system: { stable: loadPrompt('classify-objectives.system') },
      messages: [
        {
          role: 'user',
          content: `Objectives:\n${input.objectives.map((o) => `- ${o.id}: ${o.title}`).join('\n')}\n${tagged('chunk', input.chunk)}`,
        },
      ],
      maxTokens: 4_000,
      timeoutMs: 20_000,
      cacheConversation: false,
    },
    ObjectiveTags,
  );
  const known = new Set(input.objectives.map((o) => o.id));
  return [...new Set(data.objectiveIds.filter((id) => known.has(id)))];
}

// --- Grading (BE-GRD-03) ----------------------------------------------------------------------

export const GradeResult = z.object({
  score: z.number().min(0).max(1),
  correct: z.boolean(),
  feedback: z.string().min(1),
  steps: z.array(z.object({ ok: z.boolean(), comment: z.string() })),
  misconceptionTags: z.array(z.string()),
  /** Arithmetic the student stated, for the server-side mathjs re-check (BE-GRD-03). */
  computedValues: z.array(z.string()),
});
export type GradeResult = z.infer<typeof GradeResult>;

export type StudentAnswer = { kind: 'text'; text: string } | { kind: 'image_url'; url: string };

export async function gradeOpenAnswer(
  ai: AiClient,
  input: Ids & {
    level: SchoolLevel;
    question: { type: QuestionType; stem: string; options?: Array<{ id: string; text: string }> };
    answerKey: AnswerKey;
    rubric: string | null;
    answer: StudentAnswer;
    revealAnswer: boolean;
  },
): Promise<GradeResult> {
  const header = [
    `Student level: ${input.level}`,
    `revealAnswer: ${input.revealAnswer}`,
    `Question (${input.question.type}):`,
    input.question.stem,
    ...(input.question.options ?? []).map((o) => `- ${o.id}: ${o.text}`),
    `Answer key: ${JSON.stringify(input.answerKey)}`,
    `Rubric: ${input.rubric ?? 'none: grade against the answer key'}`,
  ].join('\n');
  const answer =
    input.answer.kind === 'text'
      ? { type: 'text' as const, text: tagged('student_answer', input.answer.text) }
      : { type: 'image' as const, source: { type: 'url' as const, url: input.answer.url } };
  const { data } = await ai.callStructured(
    {
      feature: 'grade',
      ...idsOf(input),
      system: { stable: loadPrompt('grade.system') },
      messages: [{ role: 'user', content: [{ type: 'text', text: header }, answer] }],
      maxTokens: 8_000,
      timeoutMs: 45_000,
      cacheConversation: false,
    },
    GradeResult,
  );
  return data;
}

// --- Safety pre-screen (BE-SAF-01, BE-SAF-02) -------------------------------------------------

export const SafetyScreen = z.object({
  findings: z.array(z.object({ category: SafetyCategory, severity: SafetySeverity })),
});
export type SafetyScreen = z.infer<typeof SafetyScreen>;

/**
 * Screens a student message with the CLASSIFY model. Exempt from the family budget by default
 * (features.ts): safety must keep working when the budget is exhausted.
 */
export async function screenStudentMessage(
  ai: AiClient,
  input: Ids & { text: string },
): Promise<SafetyScreen> {
  const { data } = await ai.callStructured(
    {
      feature: 'safety',
      ...idsOf(input),
      system: { stable: loadPrompt('safety.system') },
      messages: [{ role: 'user', content: tagged('student_message', input.text) }],
      maxTokens: 2_000,
      timeoutMs: 15_000,
      cacheConversation: false,
    },
    SafetyScreen,
  );
  return data;
}

const SEVERITY_RANK = { low: 0, medium: 1, high: 2 } as const;

/** BE-SAF-02: categories that trigger the static protocol message, guardian alert and row. */
export function requiresSafetyProtocol(screen: SafetyScreen): boolean {
  return screen.findings.some(
    (f) =>
      (f.category === 'self_harm' || f.category === 'abuse' || f.category === 'distress') &&
      SEVERITY_RANK[f.severity] >= SEVERITY_RANK.medium,
  );
}

// --- Session summary (BE-AI-05) ---------------------------------------------------------------

export const SessionSummary = z.object({ summary: z.string().min(1) });

export const MAX_SUMMARY_WORDS = 80;

export async function summarizeSession(
  ai: AiClient,
  input: Ids & { transcript: Array<{ role: 'student' | 'tutor'; text: string }> },
): Promise<string> {
  const transcript = input.transcript
    .map((m) => `${m.role === 'student' ? 'ESTUDIANTE' : 'TUTOR'}: ${m.text}`)
    .join('\n');
  const { data } = await ai.callStructured(
    {
      feature: 'summarize',
      ...idsOf(input),
      system: { stable: loadPrompt('summarize.system') },
      messages: [{ role: 'user', content: tagged('transcript', transcript) }],
      maxTokens: 4_000,
      timeoutMs: 30_000,
      cacheConversation: false,
    },
    SessionSummary,
  );
  const words = data.summary.trim().split(/\s+/);
  return words.length <= MAX_SUMMARY_WORDS
    ? data.summary.trim()
    : `${words.slice(0, MAX_SUMMARY_WORDS).join(' ')}…`;
}
