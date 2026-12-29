import { budget } from './market';
import type { Market, Card } from './market-catalog';
import type { Moment } from './state';
import type { ProductHistory, Appearance } from './shelf';

export type OfferWindow = Appearance &
  ({ ok: true; at: number; balance: number } | { ok: false; reason: string; short?: number });

// A slot may stay on the shelf while the player spends gold or frees a bench slot.
// Recheck the whole interval, without carrying any hypothetical purchases across frames.
export function offerWindows(
  catalog: ProductHistory[],
  steps: Moment[],
  market: Market,
  target: Card,
  reserve: number,
) {
  const results: OfferWindow[] = [];
  if (target.substitute) return results;
  for (const { cell, hits } of catalog) {
    if (cell.kind !== 'char' || cell.chess !== target.id || cell.n !== target.name || cell.standInFor)
      continue;
    for (const hit of hits) {
      const reasons = new Set<string>();
      let short: number | undefined;
      let match: OfferWindow | undefined;
      for (let at = hit.start; at <= hit.end; at++) {
        const v = steps[at].state;
        if (v.pendingCommand) {
          reasons.add('等待指令');
          continue;
        }
        const result = budget(v, market, reserve, [hit.slot]);
        if (result.ok) {
          match = { ...hit, ok: true, at, balance: result.balance };
          break;
        }
        reasons.add(result.reason);
        if (result.reason === '超出可用金币' && v.gold != null) {
          short = Math.min(short ?? Infinity, hit.price + reserve - v.gold);
        }
      }
      results.push(match ?? { ...hit, ok: false, reason: [...reasons].join('、'), short });
    }
  }
  return results.sort((a, b) => a.start - b.start || a.slot - b.slot);
}
