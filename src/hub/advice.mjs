import { evaluate } from '../../vendor/stronghold-lab/engine.mjs';
import db from '../../vendor/stronghold-lab/db.json' with { type: 'json' };

const names = (units) => units.map((u) => u.n);
const unique = (list) => [...new Set(list)];
const minus = (a, b) => a.filter((n) => !b.includes(n));
export const modes = ['综合', '输出', '叠层', '生存', '最多盟约'];
export const targets = Object.keys(db.a);

// Only compare one swap at a time. Do not sell, assume a sale price, or
// suggest a merge: the names used by the scorer are not instance IDs.
export function advise(v, { reserve = 0, locks = [], mode = '综合', target = '' } = {}) {
  const skip = (reason) => ({ reason, plans: [] });
  if (!v.mySeat || (v.viewingSeat != null && v.viewingSeat !== v.mySeat))
    return skip('当前视角不属于本机，已暂停建议。');
  if (!['V3_1_1', 'V3_1'].includes(v.gameVersion)) return skip('当前数据版本还未适配。');
  // Mid-match captures lack the opening map and rules. Only compare the
  // visible roster's base traits. Never invent a map, level or deploy limit.
  const partial = !v.modeId || !v.mapId;
  if (v.phase !== 'prep' || v.choosing || v.selecting || v.prepReady)
    return skip('等待可调整阵容的休整阶段。');
  if (v.layoutPending || !v.board.length || v.gold == null) return skip('等待完整阵容和资金信息。');
  const owned = [...v.board, ...v.bench];
  if (
    v.bench.some((u) => u.slot < 0 || u.slot >= 10) ||
    unique(owned.map((u) => u.id)).length !== owned.length
  )
    return skip('格位信息不完整，等待下一次同步。');
  if (owned.some((u) => !Object.hasOwn(db.o, u.n))) return skip('存在未收录的干员，暂时保留原阵。');
  const field = names(v.board),
    bench = names(v.bench);
  const opts = {
    field,
    elite: unique(names(owned.filter((u) => u.star === 'b'))),
    mode,
    targets: target ? [target] : [],
    layers: Object.fromEntries(v.bonds.map((b) => [b.name, b.stackCount || 0])),
  };
  const base = evaluate(field, bench, opts);
  const score = (r) => r.score + (mode === '最多盟约' ? 10000 * r.active.length : 0);
  const candidates = [];
  const seen = new Set();
  const funds = Math.max(0, v.gold - Math.max(0, reserve));
  function consider(unit, shop) {
    if (
      !Object.hasOwn(db.o, unit.n) ||
      field.includes(unit.n) ||
      (!shop && bench.filter((n) => n === unit.n).length > 1)
    )
      return;
    const cost = shop ? unit.p : 0;
    if (
      shop &&
      (unit.kind !== 'char' ||
        !Number.isInteger(cost) ||
        cost < 0 ||
        cost > funds ||
        v.bench.length >= 10 ||
        bench.includes(unit.n))
    )
      return;
    for (const out of v.board) {
      if (locks.includes(out.id) || out.star === 'b' || out.eq.length || out.standInFor) continue;
      const next = v.board.map((u) => (u.id === out.id ? unit.n : u.n));
      const waiting = names(v.bench.filter((u) => shop || u.id !== unit.id)).concat(out.n);
      const result = evaluate(next, waiting, opts);
      const gain = score(result) - score(base) - cost * 0.22;
      if (gain <= 0) continue;
      if (
        partial &&
        (result.active.length <= base.active.length ||
          minus(base.active, result.active).length ||
          minus(base.high, result.high).length)
      )
        continue;
      const key = next.slice().sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const up = unique([...minus(result.active, base.active), ...minus(result.high, base.high)]);
      const down = unique([...minus(base.active, result.active), ...minus(base.high, result.high)]);
      candidates.push({
        unit,
        out,
        shop,
        cost,
        balance: v.gold - cost,
        up,
        down,
        gain,
        activated: minus(result.active, base.active),
        lost: minus(base.active, result.active),
        traits: db.o[unit.n][1],
        active: result.active.length,
      });
    }
  }
  for (const unit of v.bench) if (!unit.standInFor) consider(unit, false);
  for (const unit of v.shop.slice().sort((a, b) => a.p - b.p)) if (!unit.standInFor) consider(unit, true);
  candidates.sort((a, b) => b.gain - a.gain || a.cost - b.cost);
  const plans = candidates.slice(0, 2);
  return {
    plans,
    reason: plans.length
      ? ''
      : partial
        ? '保留原阵。未发现能新增盟约且不降档的单次换人。'
        : '保留原阵。当前预算和锁定条件下，未找到评分更高的单次换人方案。',
  };
}
