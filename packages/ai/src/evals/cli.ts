// `pnpm evals [--subject math] [--level primary] [--prompt tutor] [--no-judge] [--max-usd 5]
//             [--dry-run]`
// Real runs call the Claude API and cost money: ask before running (CLAUDE.md).
// `--dry-run` only loads and validates the case files.
import { parseArgs } from 'node:util';
import { createSdkTransport } from '../claude/transport.ts';
import type { EvalPrompt } from './case.ts';
import { filterCases, loadEvalCases } from './loader.ts';
import { formatReport, runEvals } from './runner.ts';

const PROMPTS: readonly EvalPrompt[] = [
  'tutor',
  'grade',
  'safety',
  'classify_subject',
  'extract',
  'assessment_questions',
];

function out(line: string): void {
  process.stdout.write(`${line}\n`);
}

export async function main(argv: string[]): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    options: {
      subject: { type: 'string' },
      level: { type: 'string' },
      prompt: { type: 'string' },
      'no-judge': { type: 'boolean', default: false },
      'max-usd': { type: 'string', default: '5' },
      'dry-run': { type: 'boolean', default: false },
    },
    allowPositionals: false,
  });
  const prompt = values.prompt as EvalPrompt | undefined;
  if (prompt !== undefined && !PROMPTS.includes(prompt)) {
    out(`Unknown --prompt ${prompt}. Use one of: ${PROMPTS.join(', ')}`);
    return 2;
  }
  const cases = filterCases(loadEvalCases(), {
    ...(values.subject === undefined ? {} : { subject: values.subject }),
    ...(values.level === undefined ? {} : { level: values.level }),
    ...(prompt === undefined ? {} : { prompt }),
  });
  out(`Loaded ${cases.length} eval case(s).`);
  if (values['dry-run'] || cases.length === 0) return 0;

  const maxCostUsd = Number(values['max-usd']);
  if (!Number.isFinite(maxCostUsd) || maxCostUsd <= 0) {
    out('--max-usd must be a positive number');
    return 2;
  }
  const apiKey = process.env['ANTHROPIC_API_KEY'];
  if (!apiKey) {
    out('ANTHROPIC_API_KEY is not set. Evals call the Claude API and cost money.');
    return 2;
  }
  const report = await runEvals({
    cases: cases.map((c) => c.case),
    transport: createSdkTransport({ apiKey }),
    judge: !values['no-judge'],
    maxCostUsd,
  });
  out(formatReport(report));
  return report.gatePassed ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1] ?? ''}`) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err: unknown) => {
      out(err instanceof Error ? err.message : 'evals failed');
      process.exit(1);
    },
  );
}
