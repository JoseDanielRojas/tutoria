/** The UTC calendar month containing `at` (AI budget month, BE-AI-04). `key` is `YYYY-MM`. */
export function monthWindow(at: Date): { start: Date; end: Date; key: string } {
  const start = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1));
  const end = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1));
  const key = `${String(start.getUTCFullYear())}-${String(start.getUTCMonth() + 1).padStart(2, '0')}`;
  return { start, end, key };
}
