import type { Market, SupportCatalog } from './market-catalog';
export type Operator = SupportCatalog['roster'][number];
export type Profile = { missing: string[]; borrow: string[]; pinned: string[] };
export type Action = 'missing' | 'borrow' | 'pin' | 'fill' | 'clear';

export function readProfile(raw: string | null, catalog: SupportCatalog): Profile {
  if (raw == null) return { missing: [], borrow: [], pinned: [] };
  const p = JSON.parse(raw);
  const roster = new Map(catalog.roster.map((o) => [o.av, o]));
  for (const key of ['missing', 'borrow', 'pinned']) {
    const ids = p?.[key];
    if (!Array.isArray(ids) || new Set(ids).size !== ids.length || ids.some((id) => !roster.has(id)))
      throw Error('档案内容无法识别');
  }
  const { missing, borrow, pinned } = p as Profile;
  if (
    borrow.length > catalog.limit ||
    borrow.some((id) => !missing.includes(id) || !roster.get(id)?.eligible) ||
    pinned.some((id) => !borrow.includes(id))
  )
    throw Error('助战名单无效');
  return { missing, borrow, pinned };
}
const flip = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

export function editProfile(
  p: Profile,
  catalog: SupportCatalog,
  action: Action,
  ids: string[],
): Profile | string {
  const { borrow, pinned, missing } = p;
  const id = ids[0];
  const isCandidate = (key: string) =>
    missing.includes(key) && catalog.roster.some((o) => o.av === key && o.eligible);
  if (action === 'clear') return { ...p, borrow: borrow.filter((key) => pinned.includes(key)) };
  if (action === 'fill') {
    const additions = ids.filter(isCandidate);
    const next = [...new Set([...borrow, ...additions])];
    if (next.length > catalog.limit) return '超出 ' + (next.length - catalog.limit) + ' 位，请缩小筛选范围';
    return { ...p, borrow: next };
  }
  if (!catalog.roster.some((o) => o.av === id)) return '未找到干员';
  if (action === 'pin') return borrow.includes(id) ? { ...p, pinned: flip(pinned, id) } : '请先加入助战池';
  if (pinned.includes(id)) return '请先在助战池取消固定';
  if (action === 'missing')
    return { ...p, missing: flip(missing, id), borrow: borrow.filter((key) => key !== id) };
  if (!isCandidate(id)) return '限缺少的六星 III 至 VI 阶干员';
  if (!borrow.includes(id) && borrow.length >= catalog.limit) return '助战池已满';
  return { ...p, borrow: flip(borrow, id) };
}

export function matchIds(market?: Market | null) {
  return market ? new Set(market.cards.filter((c) => !c.personal).map((c) => c.originalAv ?? c.av)) : null;
}
export function shortages(roster: Operator[], profile: Profile) {
  const groups = new Map<string, { name: string; missing: number; unfilled: number; total: number }>();
  for (const op of roster) {
    for (const name of op.traits) {
      const row = groups.get(name) ?? { name, missing: 0, unfilled: 0, total: 0 };
      row.total++;
      if (profile.missing.includes(op.av)) {
        row.missing++;
        if (op.eligible && !profile.borrow.includes(op.av)) row.unfilled++;
      }
      groups.set(name, row);
    }
  }
  return [...groups.values()].sort(
    (a, b) =>
      b.unfilled - a.unfilled ||
      b.missing - a.missing ||
      b.total - a.total ||
      a.name.localeCompare(b.name, 'zh'),
  );
}
