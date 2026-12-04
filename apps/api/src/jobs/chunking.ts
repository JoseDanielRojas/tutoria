// Splits extracted page text into retrieval chunks of ~500 tokens with page numbers (BE-ING-06).
// Pure: no I/O.

/** ~500 tokens at ~4 characters per token (Spanish prose). */
export const CHUNK_MAX_CHARS = 2000;

export interface PageText {
  pageNumber: number;
  text: string | null;
}

export interface Chunk {
  pageNumber: number;
  content: string;
}

function splitLong(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  // Sentence boundaries first, then a hard cut on whitespace.
  const sentences = text.match(/[^.!?¿¡\n]+[.!?]*\s*/g) ?? [text];
  const out: string[] = [];
  let current = '';
  for (const s of sentences) {
    if (s.length > max) {
      if (current.trim() !== '') out.push(current.trim());
      current = '';
      let i = 0;
      while (i < s.length) {
        let end = Math.min(i + max, s.length);
        if (end < s.length) {
          const space = s.lastIndexOf(' ', end);
          if (space > i + max / 2) end = space;
        }
        out.push(s.slice(i, end).trim());
        i = end;
      }
      continue;
    }
    if (current.length + s.length > max) {
      out.push(current.trim());
      current = '';
    }
    current += s;
  }
  if (current.trim() !== '') out.push(current.trim());
  return out.filter((c) => c !== '');
}

/**
 * Chunks never span pages, so each one keeps its page number. Paragraphs are packed together
 * up to `maxChars`; a longer paragraph is split by sentences.
 */
export function chunkPages(pages: readonly PageText[], maxChars = CHUNK_MAX_CHARS): Chunk[] {
  const chunks: Chunk[] = [];
  for (const page of [...pages].sort((a, b) => a.pageNumber - b.pageNumber)) {
    const paragraphs = (page.text ?? '')
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter((p) => p !== '')
      .flatMap((p) => splitLong(p, maxChars));
    let current = '';
    for (const p of paragraphs) {
      if (current !== '' && current.length + 2 + p.length > maxChars) {
        chunks.push({ pageNumber: page.pageNumber, content: current });
        current = '';
      }
      current = current === '' ? p : `${current}\n\n${p}`;
    }
    if (current !== '') chunks.push({ pageNumber: page.pageNumber, content: current });
  }
  return chunks;
}

/** Cosine similarity of two equal-length vectors (0 when either is all zeros). */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

/** Runs `fn` over `items` with at most `limit` in flight, keeping order. */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i] as T, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
