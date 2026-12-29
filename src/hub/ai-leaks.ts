import type { Wave } from './benchmark';

type Loss = Pick<Wave, 'lost'>;
// The simulator emits uninterrupted wave prefixes. After either run ends,
// later rounds are visible but contribute to neither side of the paired total.
export function pairedLeaks(left: Loss[], right: Loss[]) {
  const common = Math.min(left.length, right.length);
  let ai = 0,
    rule = 0,
    max = 1,
    gap = 0,
    peak = -1;
  const rows = Array.from({ length: Math.max(left.length, right.length) }, (_, at) => {
    const a = left[at]?.lost ?? null,
      b = right[at]?.lost ?? null;
    max = Math.max(max, a ?? 0, b ?? 0);
    if (a != null && b != null) {
      ai += a;
      rule += b;
      if (Math.abs(a - b) > gap) {
        gap = Math.abs(a - b);
        peak = at;
      }
    }
    return { a, b };
  });
  return { rows, max, common, ai, rule, gap, peak };
}
