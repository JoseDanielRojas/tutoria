// The ONLY place where model ids live (CLAUDE.md, BE-AI-01).
// Placeholders until the AI layer lands: fill in the ids from specs/backend.md BE-AI-01
// in the PR that implements callClaude(), together with its eval run.

export type ModelRole = 'TUTOR' | 'GRADER' | 'EXTRACT' | 'CLASSIFY' | 'SUMMARIZE';

export type Effort = 'low' | 'medium' | 'high';

export interface ModelConfig {
  /** Provider model id. `TODO` until configured; callers must not hard-code ids elsewhere. */
  readonly id: string;
  readonly effort?: Effort;
}

export const MODELS: Readonly<Record<ModelRole, ModelConfig>> = {
  TUTOR: { id: 'TODO', effort: 'low' },
  GRADER: { id: 'TODO', effort: 'medium' },
  EXTRACT: { id: 'TODO' },
  CLASSIFY: { id: 'TODO' },
  SUMMARIZE: { id: 'TODO' },
};

export const EMBEDDINGS = {
  /** Voyage multilingual model id (confirm in Phase 0). */
  id: 'TODO',
  dimensions: 1024,
} as const;
