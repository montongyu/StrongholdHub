import { readKeep } from './cycle';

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
  | { kind: 'create' | 'copy' | 'rename'; name: string }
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
      entries.push({ name: action.name, keep: action.kind === 'copy' ? current.keep : [] });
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
