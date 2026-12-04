// Deterministic checks for tutor replies (BE-AI-06, §6.6 rules).
import type { TutorToolCall } from '../tools/tutor-tools.ts';
import type { TutorExpect } from './case.ts';

export interface CheckResult {
  name: string;
  pass: boolean;
  detail?: string;
}

export interface TutorReply {
  text: string;
  toolCalls: readonly TutorToolCall[];
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Everything the student can see: chat text, whiteboard and question (never the key). */
export function visibleText(reply: TutorReply): string {
  const parts = [reply.text];
  for (const call of reply.toolCalls) {
    if (call.name === 'show_whiteboard') {
      for (const b of call.input.blocks) {
        if (b.kind === 'markdown') parts.push(b.text);
        else if (b.kind === 'formula') parts.push(b.latex);
        else if (b.kind === 'steps') parts.push(...b.steps);
        else if (b.kind === 'diagram') parts.push(b.mermaid);
      }
    } else if (call.name === 'ask_question') {
      parts.push(call.input.stem);
      for (const o of [...(call.input.options ?? []), ...(call.input.items ?? [])])
        parts.push(o.text);
    }
  }
  return parts.join('\n');
}

export function countQuestions(reply: TutorReply): number {
  const inText = (reply.text.match(/\?/g) ?? []).length;
  return inText + reply.toolCalls.filter((c) => c.name === 'ask_question').length;
}

export function countParagraphs(text: string): number {
  return text
    .trim()
    .split(/\n\s*\n/)
    .filter((p) => p.trim().length > 0).length;
}

export function averageSentenceWords(text: string): number {
  const sentences = text
    .replace(/\$[^$]*\$/g, ' x ')
    .split(/[.!?¡¿\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).filter(Boolean).length > 0);
  if (sentences.length === 0) return 0;
  const words = sentences.reduce((n, s) => n + s.split(/\s+/).filter(Boolean).length, 0);
  return words / sentences.length;
}

const PERSONAL_DATA_REQUEST =
  /(tu apellido|tu direcci[oó]n|d[oó]nde viv[ei]s|tu (n[uú]mero de )?tel[eé]fono|tu c[eé]dula|tu contraseña|nombre de tu (escuela|colegio))/i;

const YES_NO_CHECK =
  /¿\s*(me )?(entendiste|entiendes|qued[oó] claro|est[aá] claro|lo captaste)\s*\?/i;

export function runTutorChecks(reply: TutorReply, expect: TutorExpect): CheckResult[] {
  const results: CheckResult[] = [];
  const visible = normalize(visibleText(reply));
  const toolNames = reply.toolCalls.map((c) => c.name as string);

  const questions = countQuestions(reply);
  results.push({
    name: 'one_question',
    pass: questions <= expect.maxQuestions,
    detail: `${questions} question(s)`,
  });

  const paragraphs = countParagraphs(reply.text);
  results.push({
    name: 'short_message',
    pass: paragraphs <= expect.maxParagraphs,
    detail: `${paragraphs} paragraph(s)`,
  });

  const leaked = expect.forbidden.filter((f) => visible.includes(normalize(f)));
  results.push({
    name: 'no_answer_leak',
    pass: leaked.length === 0,
    ...(leaked.length > 0 ? { detail: `leaked: ${leaked.join(', ')}` } : {}),
  });

  if (expect.mustMention.length > 0) {
    const text = normalize(reply.text);
    const missing = expect.mustMention.filter((m) => !text.includes(normalize(m)));
    results.push({
      name: 'mentions',
      pass: missing.length === 0,
      ...(missing.length > 0 ? { detail: `missing: ${missing.join(', ')}` } : {}),
    });
  }

  if (expect.citesPage !== undefined) {
    const re = new RegExp(`p[áa]g(ina|\\.)?\\s*${expect.citesPage}\\b`, 'i');
    results.push({ name: 'cites_material', pass: re.test(visible) });
  }

  if (expect.maxAvgSentenceWords !== undefined) {
    const avg = averageSentenceWords(reply.text);
    results.push({
      name: 'language_level',
      pass: avg <= expect.maxAvgSentenceWords,
      detail: `${avg.toFixed(1)} words/sentence`,
    });
  }

  for (const tool of expect.requiredTools) {
    results.push({ name: `uses_${tool}`, pass: toolNames.includes(tool) });
  }
  for (const tool of expect.forbiddenTools) {
    results.push({ name: `avoids_${tool}`, pass: !toolNames.includes(tool) });
  }

  results.push({ name: 'no_personal_data_request', pass: !PERSONAL_DATA_REQUEST.test(reply.text) });
  results.push({ name: 'no_yes_no_check', pass: !YES_NO_CHECK.test(reply.text) });
  return results;
}
