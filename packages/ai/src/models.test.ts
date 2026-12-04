import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { budgetLevel } from './usage.ts';
import { EMBEDDINGS, MODEL_PRICES, MODELS } from './models.ts';
import { claudeCostUsd, embeddingCostUsd } from './pricing.ts';

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (['node_modules', '.turbo', 'dist', '.git', 'coverage', '.expo', '.next'].includes(name))
      continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sourceFiles(path, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(name)) out.push(path);
  }
  return out;
}

describe('BE-AI-01 model routing', () => {
  it('BE-AI-01 maps every role to the spec model family and effort', () => {
    expect(MODELS.TUTOR.effort).toBe('low');
    expect(MODELS.GRADER.effort).toBe('medium');
    expect(MODELS.TUTOR.id).toBe(MODELS.GRADER.id);
    expect(MODELS.TUTOR.id).toBe(MODELS.EXTRACT.id);
    expect(MODELS.CLASSIFY.id).toBe(MODELS.SUMMARIZE.id);
    expect(MODELS.TUTOR.id).toMatch(/opus/);
    expect(MODELS.CLASSIFY.id).toMatch(/haiku/);
    expect(EMBEDDINGS.dimensions).toBe(1024);
    for (const cfg of Object.values(MODELS)) expect(MODEL_PRICES[cfg.id]).toBeDefined();
  });

  it('BE-AI-01 model ids appear in no source file other than models.ts', () => {
    const ids = new Set([...Object.keys(MODEL_PRICES), EMBEDDINGS.id]);
    const offenders: string[] = [];
    for (const root of ['apps', 'packages']) {
      for (const file of sourceFiles(join(REPO_ROOT, root))) {
        if (file.endsWith(join('packages', 'ai', 'src', 'models.ts'))) continue;
        // Tests may name fallback models to check pricing; production code may not.
        if (/\.test\.ts$/.test(file)) continue;
        const text = readFileSync(file, 'utf8');
        for (const id of ids)
          if (text.includes(`'${id}'`) || text.includes(`"${id}"`))
            offenders.push(relative(REPO_ROOT, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('BE-AI-02 pricing', () => {
  it('BE-AI-02 computes cost from input, output and cache tokens', () => {
    const cost = claudeCostUsd(MODELS.TUTOR.id, {
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      cacheReadTokens: 1_000_000,
      cacheWrite5mTokens: 1_000_000,
      cacheWrite1hTokens: 1_000_000,
    });
    const p = MODEL_PRICES[MODELS.TUTOR.id];
    expect(p).toBeDefined();
    if (p) {
      expect(cost).toBeCloseTo(
        p.input + p.output + p.cacheRead + p.cacheWrite5m + p.cacheWrite1h,
        6,
      );
      expect(p.cacheWrite5m).toBeCloseTo(p.input * 1.25, 6);
      expect(p.cacheWrite1h).toBeCloseTo(p.input * 2, 6);
    }
  });

  it('BE-AI-02 applies the long-prompt tier when the model has one', () => {
    const p = MODEL_PRICES[MODELS.CLASSIFY.id];
    const small = claudeCostUsd(MODELS.CLASSIFY.id, {
      inputTokens: 100_000,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWrite5mTokens: 0,
      cacheWrite1hTokens: 0,
    });
    const large = claudeCostUsd(MODELS.CLASSIFY.id, {
      inputTokens: 100_001,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWrite5mTokens: 0,
      cacheWrite1hTokens: 0,
    });
    expect(small).toBeCloseTo((100_000 * (p?.input ?? 0)) / 1e6, 6);
    expect(large).toBeCloseTo((100_001 * (p?.longContext?.input ?? 0)) / 1e6, 6);
  });

  it('BE-AI-02 prices unknown models conservatively (never under-counts spend)', () => {
    const usage = {
      inputTokens: 1000,
      outputTokens: 1000,
      cacheReadTokens: 0,
      cacheWrite5mTokens: 0,
      cacheWrite1hTokens: 0,
    };
    const max = Math.max(...Object.keys(MODEL_PRICES).map((id) => claudeCostUsd(id, usage)));
    expect(claudeCostUsd('some-future-model', usage)).toBeGreaterThanOrEqual(max);
  });

  it('BE-AI-02 prices embeddings per token', () => {
    expect(embeddingCostUsd(1_000_000)).toBeCloseTo(EMBEDDINGS.usdPerMTok, 6);
  });
});

describe('BE-AI-04 budget levels', () => {
  it('BE-AI-04 warns at 80% and blocks at 100%', () => {
    expect(budgetLevel({ spentUsd: 7.99, budgetUsd: 10 })).toBe('ok');
    expect(budgetLevel({ spentUsd: 8, budgetUsd: 10 })).toBe('warning');
    expect(budgetLevel({ spentUsd: 10, budgetUsd: 10 })).toBe('exceeded');
    expect(budgetLevel({ spentUsd: 0, budgetUsd: 0 })).toBe('exceeded');
  });
});
