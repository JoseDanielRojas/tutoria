import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PROMPT_NAMES = [
  'tutor.system',
  'tutor.level-primary',
  'tutor.level-secondary',
  'tutor.level-advanced',
  'extract.system',
  'classify-subject.system',
  'classify-objectives.system',
  'grade.system',
  'assessment-questions.system',
  'safety.system',
  'summarize.system',
  'eval-judge.system',
] as const;

export type PromptName = (typeof PROMPT_NAMES)[number];

export type SchoolLevel = 'primary' | 'secondary' | 'advanced';

const PROMPTS_DIR = fileURLToPath(new URL('../prompts/', import.meta.url));
const cache = new Map<PromptName, string>();

/** Loads a prompt from packages/ai/prompts (read once, then cached; content is static). */
export function loadPrompt(name: PromptName): string {
  let text = cache.get(name);
  if (text === undefined) {
    text = readFileSync(`${PROMPTS_DIR}${name}.md`, 'utf8').trim();
    cache.set(name, text);
  }
  return text;
}

/**
 * Stable tutor system prompt for one level (§6.6). Byte-identical for every student of that
 * level so the prompt cache is shared; per-student data goes in the context block instead.
 */
export function tutorSystemPrompt(level: SchoolLevel): string {
  return `${loadPrompt('tutor.system')}\n\n${loadPrompt(`tutor.level-${level}`)}`;
}
