import type { RoundSummary } from './report';
import type { Comparison, Request } from './simulation';

export type Estimate = { round: number; mean: number; seeds: number };
export function reviewable(rows: RoundSummary) {
  return rows.filter((row) => row.at != null && row.leaks != null);
}
export function auditSummary(rows: RoundSummary, estimates: Estimate[]) {
  const pairs = reviewable(rows).flatMap((row) => {
    const item = estimates.find((e) => e.round === row.round);
    if (!item) return [];
    return [{ round: row.round, delta: item.mean - row.leaks! }];
  });
  const total = pairs.length;
  const mean = total ? pairs.reduce((sum, r) => sum + Math.abs(r.delta), 0) / total : null;
  const worst = pairs.filter((p) => p.delta !== 0).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
  return { total, mean, worst };
}
// Use one simulator request at a time. A completed round survives stopping the batch.
export async function audit(
  rows: RoundSummary,
  revision: number,
  known: Estimate[],
  signal: AbortSignal,
  simulate: (q: Request) => Promise<Comparison>,
  accept: (item: Estimate) => void,
) {
  const pending = reviewable(rows).filter((r) => !known.some((k) => k.round === r.round));
  for (const row of pending) {
    if (signal.aborted) return;
    const output = await simulate({ revision, step: row.at! });
    if (signal.aborted) return;
    if ('error' in output) throw Error('第 ' + row.round + ' 回合 · ' + output.error);
    accept({ round: row.round, mean: output.before.meanLeaks, seeds: output.seeds });
  }
}
