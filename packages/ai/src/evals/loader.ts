import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { EvalCase, type EvalPrompt } from './case.ts';

export const EVALS_DIR = fileURLToPath(new URL('../../evals/', import.meta.url));

export interface LoadedCase {
  file: string;
  case: EvalCase;
}

function yamlFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yamlFiles(path, out);
    else if (name.endsWith('.yaml') || name.endsWith('.yml')) out.push(path);
  }
  return out;
}

/**
 * Loads and validates every case. Tutor cases must live in `<subject>/<level>/`, others in
 * `_prompts/<prompt>/`, and ids must be unique. Throws with the file name on the first problem.
 */
export function loadEvalCases(dir: string = EVALS_DIR): LoadedCase[] {
  const seen = new Set<string>();
  return yamlFiles(dir).map((path) => {
    const file = relative(dir, path);
    const parsed = EvalCase.safeParse(parse(readFileSync(path, 'utf8')));
    if (!parsed.success) {
      throw new Error(`${file}: invalid eval case: ${parsed.error.message}`);
    }
    const c = parsed.data;
    const parts = file.split(sep);
    const expectedDir = c.prompt === 'tutor' ? [c.subject, c.level] : ['_prompts', c.prompt];
    if (parts[0] !== expectedDir[0] || parts[1] !== expectedDir[1]) {
      throw new Error(`${file}: must live in ${expectedDir.join('/')}/`);
    }
    if (seen.has(c.id)) throw new Error(`${file}: duplicate case id ${c.id}`);
    seen.add(c.id);
    return { file, case: c };
  });
}

/** CLI aliases so `pnpm evals --subject math` works as documented in CLAUDE.md. */
const SUBJECT_ALIASES: Record<string, string> = {
  math: 'matematicas',
  matematicas: 'matematicas',
  spanish: 'espanol',
  espanol: 'espanol',
  social: 'estudios_sociales',
  social_studies: 'estudios_sociales',
  estudios_sociales: 'estudios_sociales',
  english: 'ingles',
  ingles: 'ingles',
  science: 'ciencias',
  ciencias: 'ciencias',
};

export interface CaseFilter {
  subject?: string;
  level?: string;
  prompt?: EvalPrompt;
}

export function filterCases(cases: readonly LoadedCase[], f: CaseFilter): LoadedCase[] {
  const subject = f.subject === undefined ? undefined : (SUBJECT_ALIASES[f.subject] ?? f.subject);
  return cases.filter(({ case: c }) => {
    if (f.prompt !== undefined && c.prompt !== f.prompt) return false;
    if (subject !== undefined || f.level !== undefined) {
      if (c.prompt !== 'tutor') return false;
      if (subject !== undefined && c.subject !== subject) return false;
      if (f.level !== undefined && c.level !== f.level) return false;
    }
    return true;
  });
}
