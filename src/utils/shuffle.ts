export interface LineToken {
  id: string;
  text: string;
}

/**
 * Deterministic Fisher-Yates shuffle seeded by level id so lines never start sorted
 * and never simplify to a predictable simple reverse pattern.
 */
export function deterministicShuffle(lines: string[], seedKey: string): LineToken[] {
  const tokens = lines.map((text, i) => ({ id: `line-${i}`, text }));
  if (tokens.length <= 1) return tokens;

  const shuffled = [...tokens];
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }

  for (let i = shuffled.length - 1; i > 0; i--) {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
    const j = hash % (i + 1);
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }

  // Guarantee scrambled state differs from exact solution order
  const stillSorted = shuffled.every((item, idx) => item.text === lines[idx]);
  if (stillSorted && shuffled.length >= 2) {
    const tmp = shuffled[0];
    shuffled[0] = shuffled[shuffled.length - 1];
    shuffled[shuffled.length - 1] = tmp;
  }

  return shuffled;
}
