import { describe, expect, it } from 'vitest';
import { chunkPages, cosineSimilarity, mapLimit } from './chunking.ts';

describe('BE-ING-06 chunkPages', () => {
  it('BE-ING-06 keeps page numbers and never mixes pages', () => {
    const chunks = chunkPages([
      { pageNumber: 2, text: 'Segunda página.' },
      { pageNumber: 1, text: 'Primer párrafo.\n\nSegundo párrafo.' },
      { pageNumber: 3, text: null },
    ]);
    expect(chunks).toEqual([
      { pageNumber: 1, content: 'Primer párrafo.\n\nSegundo párrafo.' },
      { pageNumber: 2, content: 'Segunda página.' },
    ]);
  });

  it('BE-ING-06 packs paragraphs up to ~500 tokens (2000 chars)', () => {
    const para = 'a'.repeat(900);
    const chunks = chunkPages([{ pageNumber: 1, text: [para, para, para].join('\n\n') }]);
    expect(chunks.map((c) => c.content.length)).toEqual([1802, 900]);
    expect(chunks.every((c) => c.content.length <= 2000)).toBe(true);
  });

  it('BE-ING-06 splits a long paragraph by sentences and hard-cuts runaway text', () => {
    const sentence = `${'palabra '.repeat(30).trim()}. `;
    const long = sentence.repeat(20);
    const chunks = chunkPages([{ pageNumber: 4, text: long }], 1000);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.content.length <= 1000 && c.pageNumber === 4)).toBe(true);
    const runaway = 'x'.repeat(2500);
    const cut = chunkPages([{ pageNumber: 1, text: runaway }], 1000);
    expect(cut.map((c) => c.content.length)).toEqual([1000, 1000, 500]);
  });
});

describe('BE-ING-04 cosineSimilarity', () => {
  it('BE-ING-04 is 1 for parallel vectors, 0 for orthogonal or zero vectors', () => {
    expect(cosineSimilarity([1, 2], [2, 4])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
  });
});

describe('mapLimit', () => {
  it('keeps order and caps concurrency', async () => {
    let inFlight = 0;
    let max = 0;
    const out = await mapLimit([1, 2, 3, 4, 5], 2, async (n) => {
      inFlight++;
      max = Math.max(max, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return n * 10;
    });
    expect(out).toEqual([10, 20, 30, 40, 50]);
    expect(max).toBe(2);
  });
});
