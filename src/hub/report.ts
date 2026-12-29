import { own, stamp } from './bookmarks';
import type { Moment } from './state';
import type { Settlement } from './settlements';

const number = (v: unknown) => (typeof v === 'number' && Number.isSafeInteger(v) ? v : null);

// Keep the export projection numeric. No source filenames, identities, free text or packet fields.
export function roundSummary(steps: Moment[], outcomes: Settlement[] = []) {
  const seat = steps.find(own)?.state.mySeat;
  const rounds = new Map<
    number,
    {
      round: number;
      start: number;
      end: number;
      hp: number | null;
      gold: number | null;
      balance: number | null;
      term: number | null;
      count: number;
      time: number;
      frames: number[];
    }
  >();
  steps.forEach((s, index) => {
    const v = s.state;
    const round = number(v.round);
    if (!own(s) || v.mySeat !== seat || !round || round < 1) return;
    const row = rounds.get(round) ?? {
      round,
      start: index,
      end: index,
      hp: number(v.hp),
      gold: number(v.gold),
      balance: null,
      term: null,
      count: 0,
      time: Math.max(0, number(s.time) ?? 0),
      frames: [] as number[],
    };
    row.end = index;
    row.balance = number(v.gold);
    row.term = number(v.term);
    row.count = v.board.length;
    row.frames.push(s.frame);
    rounds.set(round, row);
  });
  return [...rounds.values()].map((r) => {
    const b = outcomes.find((o) => o.seat === seat && o.round === r.round);
    return {
      ...r,
      kills: number(b?.kills),
      leaks: number(b?.leaks),
      loss: number(b?.loss),
      at: b?.at ?? null,
    };
  });
}
export type RoundSummary = ReturnType<typeof roundSummary>;

export function formatReport(rows: RoundSummary, frames: unknown) {
  if (!rows.length || !Array.isArray(frames) || frames.length > 4000 || !frames.every(Number.isSafeInteger))
    return null;
  const marked = new Set(frames);
  const lines = [
    '卫戍协议 · 个人回放战报',
    '每回合取已记录的首次与末次本机休整快照，可能缺少部分操作。— 表示未知。',
    '回合\t起始时间\t初始生命\t初始金币\t剩余金币\t末次商店等级\t末次上场人数\t标记数\t本机击杀\t本机漏怪\t结算扣血',
  ];
  for (const r of rows) {
    lines.push(
      [
        r.round,
        stamp(r.time),
        r.hp,
        r.gold,
        r.balance,
        r.term,
        r.count,
        r.frames.filter((f) => marked.has(f)).length,
        r.kills,
        r.leaks,
        r.loss,
      ]
        .map((v) => v ?? '—')
        .join('\t'),
    );
  }
  return lines.join('\r\n') + '\r\n';
}
