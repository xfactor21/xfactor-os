/**
 * Deterministic fuzzy search (Phase 4, Command Deck 2.0).
 *
 * Subsequence matching with a fixed scoring rubric — no randomness,
 * no locale-dependent ordering: ties break by score, then shorter
 * label, then label code points, then id. The same query over the
 * same data always returns the same order (tested).
 *
 * Scoring per matched character:
 * - base 1
 * - +8 when the match starts the label or follows a word boundary
 * - +5 when consecutive with the previous matched character
 * - +2 when the case matches exactly
 * Whole-label bonuses:
 * - +40 exact (case-insensitive) label match
 * - +25 label starts with the query
 * - +12 label contains the query as a substring
 */

export interface FuzzyHit<T> {
  item: T;
  score: number;
  /** Indexes into the label that matched (for highlighting). */
  matchedIndexes: number[];
}

const WORD_BOUNDARY = /[\s\-_/.:·]/;

/** Score `query` against `label`; null when the query is not a subsequence. */
export function fuzzyScore(query: string, label: string): { score: number; matchedIndexes: number[] } | null {
  const q = query.trim();
  if (!q) return { score: 0, matchedIndexes: [] };
  const qLower = q.toLowerCase();
  const labelLower = label.toLowerCase();

  let score = 0;
  if (labelLower === qLower) score += 40;
  else if (labelLower.startsWith(qLower)) score += 25;
  else if (labelLower.includes(qLower)) score += 12;

  const matchedIndexes: number[] = [];
  let labelIndex = 0;
  let prevMatched = -2;
  for (let qi = 0; qi < qLower.length; qi += 1) {
    const ch = qLower[qi];
    let found = -1;
    for (let li = labelIndex; li < labelLower.length; li += 1) {
      if (labelLower[li] === ch) { found = li; break; }
    }
    if (found === -1) return null;
    let charScore = 1;
    if (found === 0 || WORD_BOUNDARY.test(label[found - 1])) charScore += 8;
    if (found === prevMatched + 1) charScore += 5;
    if (label[found] === q[qi]) charScore += 2;
    score += charScore;
    matchedIndexes.push(found);
    prevMatched = found;
    labelIndex = found + 1;
  }
  return { score, matchedIndexes };
}

/**
 * Rank items by fuzzy score against their label (and optional
 * secondary text at a penalty). Deterministic total order.
 */
export function fuzzyRank<T>(
  query: string,
  items: T[],
  labelOf: (item: T) => string,
  secondaryOf?: (item: T) => string,
  limit = 20,
): Array<FuzzyHit<T>> {
  const q = query.trim();
  if (!q) return [];
  const hits: Array<FuzzyHit<T> & { label: string; id: string }> = [];
  for (const item of items) {
    const label = labelOf(item);
    const primary = fuzzyScore(q, label);
    let best = primary;
    if (secondaryOf) {
      const secondary = fuzzyScore(q, secondaryOf(item));
      if (secondary) {
        const penalized = { score: secondary.score - 6, matchedIndexes: [] as number[] };
        if (!best || penalized.score > best.score) best = penalized;
      }
    }
    if (!best) continue;
    const id = (item as { id?: unknown }).id;
    hits.push({ item, score: best.score, matchedIndexes: best.matchedIndexes, label, id: typeof id === 'string' ? id : '' });
  }
  hits.sort((a, b) =>
    b.score - a.score
    || a.label.length - b.label.length
    || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return hits.slice(0, limit).map(({ item, score, matchedIndexes }) => ({ item, score, matchedIndexes }));
}
