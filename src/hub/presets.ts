import { readKeep, keepKey } from './cycle';
import type { Position } from './state';
import type { Market } from './market-catalog';
import type { CycleCatalog } from './cycle-catalog';
import { blocked } from './market';

export type Preset = { name: string; keep: string[] };
export type Book = { active: number; entries: Preset[] };
export const limit = 12;
export const presetKey = (version: string) => 'hub.cycle.v2.' + version;
export function readBook(raw: string | null, legacy: string | null): Book {
  if (raw === null) return { active: 0, entries: [{ name: '默认方案', keep: readKeep(legacy) }] };
  const { active, entries } = JSON.parse(raw);
  if (
    !Array.isArray(entries) ||
    !entries.length ||
    entries.length > limit ||
    !Number.isInteger(active) ||
    active < 0 ||
    active >= entries.length
  )
    throw Error('方案索引无效');
  const seen = new Set<string>();
  const normalized = entries.map(({ name, keep }) => {
    if (typeof name !== 'string' || !name.trim() || name.length > 24 || /[\u0000-\u001f\u007f]/.test(name))
      throw Error('名称应为 1 至 24 个字符');
    const id = name.trim().normalize('NFKC').toLowerCase();
    if (seen.has(id)) throw Error('已有同名方案');
    seen.add(id);
    if (!Array.isArray(keep)) throw Error('名单格式错误');
    return { name: name.trim(), keep: readKeep(JSON.stringify(keep)) };
  });
  return { active, entries: normalized };
}

export type Action =
  | { kind: 'switch'; index: number }
  | { kind: 'toggle'; key: string }
  | { kind: 'create'; name: string; keep?: string[] }
  | { kind: 'copy'; name: string }
  | { kind: 'rename'; name: string }
  | { kind: 'remove' };
export function editBook(book: Book, action: Action): Book {
  const entries = book.entries.slice();
  let active = book.active;
  const current = entries[active];
  switch (action.kind) {
    case 'switch':
      active = action.index;
      break;
    case 'toggle': {
      const key = action.key;
      const keep = current.keep.includes(key)
        ? current.keep.filter((k) => k !== key)
        : [...current.keep, key];
      entries[active] = { ...current, keep };
      break;
    }
    case 'create':
    case 'copy':
      if (entries.length >= limit) throw Error('最多保存 ' + limit + ' 套方案');
      active = entries.length;
      entries.push({ name: action.name, keep: action.kind === 'copy' ? current.keep : (action.keep ?? []) });
      break;
    case 'rename':
      entries[active] = { ...current, name: action.name };
      break;
    case 'remove':
      if (entries.length === 1) throw Error('至少保留一套方案');
      entries.splice(active, 1);
      active = Math.min(active, entries.length - 1);
      break;
  }
  return readBook(JSON.stringify({ entries, active }), null);
}

export type SeedItem = {
  key: string;
  name: string;
  tier: number;
  id: number;
  av?: string;
  group: '场上' | '备战' | '道具';
};
// Offer only cards available in this version's shop. One listing per base card.
export function lineupSeed(v: Position, m: Market, c: CycleCatalog) {
  const items = new Map<string, SeedItem>();
  if (blocked(v, m) || v.pendingCommand || v.gameVersion !== c.version || v.modeId !== c.mode) return [];
  for (const u of [...v.board, ...v.bench]) {
    if (u.standInFor) continue;
    const cards = m.cards.filter(
      (card) =>
        !card.substitute && !card.personal && card.name === u.n && (u.star ? card.elite : card.id) === u.c,
    );
    if (cards.length !== 1) continue;
    const { id, name, tier, av } = cards[0],
      key = keepKey('char', id);
    if (!items.has(key)) items.set(key, { id, name, tier, av, key, group: 'slot' in u ? '备战' : '场上' });
  }
  const add = (name: string, code?: number) => {
    const matches = c.gear.filter((g) => g.name === name && (code == null || g.id === code));
    if (matches.length !== 1) return;
    const gear = matches[0],
      key = keepKey('item', gear.id);
    items.set(key, { ...gear, key, group: '道具' });
  };
  for (const u of [...v.board, ...v.bench]) for (const name of u.eqn) add(name);
  for (const item of v.gear) if (!item.gold) add(item.full, item.c);
  return [...items.values()];
}
