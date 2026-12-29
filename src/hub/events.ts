import { changes, names, own } from './bookmarks';
import type { Moment } from './state';
import { productKey } from './shelf';

export type Filter = '阵容' | '商店' | '盟约';
export type Entry = { at: number; kind: Filter | '回合'; text: string };

// Compare consecutive, settled frames only. A change in a slot is observable,
// but it does not identify what the player clicked or how much they spent.
export function replayEvents(steps: Moment[]) {
  const rows: Entry[] = [];
  const seat = steps.find(own)?.state.mySeat;
  let previous: Moment | undefined;
  const started = new Set<number>();
  for (const [at, s] of steps.entries()) {
    const v = s.state;
    if (!own(s) || v.mySeat !== seat || v.phase !== 'prep' || v.round < 1) {
      previous = undefined;
      continue;
    }
    if (v.layoutPending) continue;
    const add = (kind: Entry['kind'], text: string) => rows.push({ at, kind, text });
    if (!started.has(v.round)) {
      started.add(v.round);
      add('回合', '第 ' + v.round + ' 回合');
    }
    const last = previous;
    previous = s;
    if (!last) continue;
    const prior = last.state;
    const delta = changes(last, s);
    if (!delta) continue;
    const replaced = new Set<number>();
    const elite = delta.incoming.filter(
      (u) => u.star && delta.outgoing.some((p) => p.id === u.id && p.n === u.n && !p.star),
    );
    if (elite.length) {
      for (const u of elite) replaced.add(u.id);
      add('阵容', '精锐 · ' + elite.map((u) => u.n).join('、'));
    }
    for (const [label, group] of [
      ['上场', delta.incoming],
      ['离场', delta.outgoing],
      ['换位', delta.moved],
    ] as const) {
      const units = group.filter((u) => !replaced.has(u.id));
      if (units.length) add('阵容', label + ' · ' + names(units));
    }
    for (const u of v.board) {
      const before = prior.board.find((p) => p.id === u.id && p.n === u.n);
      if (!before) continue;
      if (before.dn >= 0 && u.dn >= 0 && before.dn !== u.dn)
        add('阵容', '转向 · ' + u.n + ' ' + before.d + ' → ' + u.d);
      if (JSON.stringify(before.eqn) !== JSON.stringify(u.eqn))
        add('阵容', '装备 · ' + u.n + ' · ' + (u.eqn.join('、') || '已卸下'));
    }
    if (delta.term && delta.term > 0) add('商店', '升本 · ' + prior.term + ' → ' + v.term + ' 本');
    if (v.round === prior.round) {
      const fresh = v.shop.filter(
        (c) => c.n && !prior.shop.some((p) => p.i === c.i && productKey(p) === productKey(c)),
      );
      if (fresh.length) add('商店', '货架 · ' + fresh.map((c) => c.n).join('、'));
    }
    if (delta.activated.length) add('盟约', '激活 · ' + delta.activated.join('、'));
    if (delta.lost.length) add('盟约', '失效 · ' + delta.lost.join('、'));
  }
  return rows;
}
