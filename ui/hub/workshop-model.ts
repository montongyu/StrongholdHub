import type { Catalog, RecordItem } from './atlas';
import type { Position } from '../../src/hub/state';

export type Piece = { pos: number; id: string; elite: boolean; dir: number; items: string[] };
export type Sketch = { map: string; units: Piece[] };
export const blank = (): Sketch => ({ map: '', units: [] });
export function resources(db: Catalog) {
  const gear = new Map<string, RecordItem>();
  for (const a of db.rows)
    if (a.type === '装备' && !a.tag.startsWith('消耗品')) {
      gear.set(a.id, a);
      if (a.upgradeId) gear.set(a.upgradeId, a);
    }
  const ball = db.rows.find((a) => a.pairs?.length)!;
  const pairs = new Map(ball.pairs);
  const ops = db.rows.filter((a) => a.type === '干员');
  const bonds = db.rows.filter((a) => a.type === '盟约');
  const maps = db.rows.filter((a) => a.type === '地图');
  const slots = (p: Piece) => db.byId.get(p.id)?.slots?.[Number(p.elite)] ?? 2;
  const title = (id: string) => {
    const g = gear.get(id);
    return g ? g.name + (g.id === id ? '' : ' · 进阶') : '未知装备';
  };
  return { db, gear, ball, pairs, ops, bonds, maps, slots, title };
}
export type Resources = ReturnType<typeof resources>;
export function snapshot(r: Resources, v?: Position | null) {
  const draft = blank(),
    bag: string[] = [];
  let skipped = 0;
  if (v) {
    draft.map = r.maps.find((m) => 'act3autochess_' + m.id === v.mapId)?.id ?? '';
    for (const u of [...v.board, ...v.bench]) {
      const pos = 'slot' in u ? 45 + u.slot : (6 - u.x) * 9 + u.y - 2;
      const op = r.ops.find((a) => a.id === u.av && a.name === u.n);
      if (
        !op ||
        u.standInFor ||
        ('slot' in u ? u.slot < 0 || u.slot >= 10 : u.x < 2 || u.x > 6 || u.y < 2 || u.y > 10) ||
        draft.units.some((p) => p.pos === pos)
      ) {
        skipped++;
        continue;
      }
      const items = u.eqn.map((name, i) => {
        const a = [...r.gear.values()].find((g) => g.name === name);
        return u.eq[i]?.endsWith('★') ? a?.upgradeId : a?.id;
      });
      const p = {
        pos,
        id: op.id,
        elite: !!u.star,
        dir: u.dn >= 0 && u.dn < 4 ? u.dn : 1,
        items: items as string[],
      };
      // Missing gear must not masquerade as free space for a conversion.
      if (items.length !== u.eq.length || items.some((x) => !x) || items.length > r.slots(p)) {
        skipped++;
        continue;
      }
      draft.units.push(p);
    }
    for (const g of v.gear) {
      const a = [...r.gear.values()].find((i) => i.name === g.full && (i.number === g.c || i.elite === g.c));
      const id = g.gold ? a?.upgradeId : a?.id;
      if (id) bag.push(id);
    }
  }
  return { draft, bag, skipped };
}
// A draft can already contain simulated gear. Only cancel matching copies
// on the same carrier before reserving items from the currently visible bag.
export function unreserved(draft: Sketch, snap: ReturnType<typeof snapshot>) {
  const stock = snap.bag.slice();
  const worn = snap.draft.units.flatMap((p) => p.items.map((id) => p.id + ':' + id));
  for (const p of draft.units)
    for (const id of p.items) {
      const k = worn.indexOf(p.id + ':' + id);
      if (k >= 0) worn.splice(k, 1);
      else {
        const i = stock.indexOf(id);
        if (i >= 0) stock.splice(i, 1);
      }
    }
  return stock;
}
export function validate(r: Resources, x: Sketch): Sketch {
  const invalid = () => {
    throw Error('方案有误或与当前版本不兼容');
  };
  if (
    !x ||
    !Array.isArray(x.units) ||
    x.units.length > 55 ||
    (x.map !== '' && !r.maps.some((m) => m.id === x.map))
  )
    invalid();
  const seen = new Set<number>();
  const units = x.units.map((p) => {
    if (
      !p ||
      !Number.isInteger(p.pos) ||
      p.pos < 0 ||
      p.pos >= 55 ||
      seen.has(p.pos) ||
      !r.ops.some((a) => a.id === p.id) ||
      typeof p.elite !== 'boolean' ||
      ![0, 1, 2, 3].includes(p.dir) ||
      !Array.isArray(p.items) ||
      p.items.length > r.slots(p) ||
      p.items.some((id) => !r.gear.has(id))
    )
      invalid();
    seen.add(p.pos);
    return { pos: p.pos, id: p.id, elite: p.elite, dir: p.dir, items: p.items };
  });
  return { map: x.map, units };
}
export function encode(version: string, draft: Sketch) {
  return 'SH1.' + version + '.' + btoa(JSON.stringify(draft));
}
export function decode(r: Resources, version: string, value: string) {
  const prefix = 'SH1.' + version + '.';
  if (!value.startsWith(prefix) || value.length > 32000) throw Error('分享码无效，请核对游戏版本');
  return validate(r, JSON.parse(atob(value.slice(prefix.length))));
}
export function move(draft: Sketch, from: number, to: number): Sketch {
  if (from === to || !draft.units.some((p) => p.pos === from) || !Number.isInteger(to) || to < 0 || to >= 55)
    return draft;
  return {
    ...draft,
    units: draft.units.map((p) =>
      p.pos === from ? { ...p, pos: to } : p.pos === to ? { ...p, pos: from } : p,
    ),
  };
}
export function members(r: Resources, p: Piece) {
  const set = new Set(r.db.byId.get(p.id)?.bonds);
  if (p.items.includes(r.ball.id))
    for (const id of p.items) {
      const bond = r.pairs.get(r.gear.get(id)?.id ?? '');
      if (bond) set.add(bond);
    }
  return set;
}
export function countBond(r: Resources, draft: Sketch, bond: RecordItem) {
  const field = draft.units.filter((p) => p.pos < 45);
  if (bond.id === 'suntShip') return field.filter((p) => p.elite).length;
  const carriers = (bond.hand ? draft.units : field).filter((p) => members(r, p).has(bond.id));
  const count = new Set(carriers.map((p) => p.id)).size;
  if (bond.id === 'deputShip' && count >= 2) return new Set(carriers.map((p) => p.id + p.elite)).size;
  return count + Number(!!bond.core && count > 0 && field.some((p) => members(r, p).has('maniShip')));
}

// One target at a time. A conversion never unequips or moves an existing item.
// Each distinct operator contributes at most once. Prefer a ball already worn,
// then an existing companion item. No pairable bond uses variant counting.
export function convert(
  r: Resources,
  draft: Sketch,
  bond: RecordItem,
  level: number,
  preferred: string,
  bag: string[],
) {
  const choices = [...r.pairs].filter(([, b]) => b === bond.id).map(([id]) => id);
  const base = (id: string) => r.gear.get(id)?.id ?? '';
  if (!choices.includes(preferred) || !bond.thresholds?.includes(level)) throw Error('无效搭配');
  const have = countBond(r, draft, bond);
  const existing = new Set(
    draft.units.filter((p) => (bond.hand || p.pos < 45) && members(r, p).has(bond.id)).map((p) => p.id),
  );
  const options = draft.units
    .filter((p) => p.pos < 45 && !existing.has(p.id))
    .map((p) => {
      const ball = Number(!p.items.includes(r.ball.id));
      const pair = Number(!p.items.some((i) => choices.includes(base(i))));
      return { p, ball, pair };
    })
    .filter((x) => x.p.items.length + x.ball + x.pair <= r.slots(x.p))
    .sort((a, b) => a.ball - b.ball || a.pair - b.pair || a.p.pos - b.p.pos);
  let next = draft,
    balls = 0;
  const stock = bag.slice(),
    missing: string[] = [];
  const steps: { p: Piece; add: string[] }[] = [];
  for (const { p, ball, pair } of options) {
    if (countBond(r, next, bond) >= level) break;
    if (existing.has(p.id)) continue;
    existing.add(p.id);
    const add: string[] = [];
    function take(id: string) {
      const i = stock.findIndex((x) => base(x) === id);
      if (i < 0) missing.push(id);
      add.push(i < 0 ? id : stock.splice(i, 1)[0]);
    }
    if (ball) {
      take(r.ball.id);
      balls++;
    }
    if (pair) take(preferred);
    steps.push({ p, add });
    next = { ...next, units: next.units.map((u) => (u === p ? { ...u, items: [...u.items, ...add] } : u)) };
  }
  return { have, after: countBond(r, next, bond), next, steps, missing, balls };
}

// Enumerate distinct multisets of actual copies, including partial loadouts.
export function outfits(locked: string[], pool: string[], slots: number) {
  const list = pool.slice().sort();
  const out: string[][] = [];
  function visit(i: number, items: string[]) {
    out.push(items);
    if (items.length >= slots) return;
    for (let j = i; j < list.length; j++)
      if (j === i || list[j] !== list[j - 1]) visit(j + 1, [...items, list[j]]);
  }
  if (locked.length <= slots && pool.length <= 10) visit(0, locked);
  return out;
}
