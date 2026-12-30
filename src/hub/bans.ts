import type { ViewState } from '../engine/engine';
import type { LiveStatus } from '../live/session';
import type { AiModel } from './control';

export type Bans = {
  source: 'room' | 'battle' | 'ocr';
  playMode: 'solo' | 'coop';
  core: string[];
  extra: string[];
  match: number;
  strategy?: string;
};

export function liveBans(
  active: boolean,
  status: LiveStatus | null,
  v: ViewState,
  received: number,
  now: number,
  match: number,
): Bans | undefined {
  const pool = v.banPool;
  const playMode = v.modeId?.startsWith('mode_multi_')
    ? 'coop'
    : v.modeId?.startsWith('mode_single_')
      ? 'solo'
      : null;
  if (!active || !status || status.captureWarning || !pool || !playMode || v.phase === 'result') return;
  if (pool.source === 'prematch') {
    // A solo briefing can contain two mutually exclusive choices.
    if (
      status.phase !== 'waiting' ||
      v.phase !== 'prematch' ||
      pool.options.length !== 1 ||
      playMode !== 'coop'
    )
      return;
  } else if (status.phase !== 'playing' || !match || !received || now - received >= 15000) return;
  const core = pool.bonds.filter((b) => b.isCore).map((b) => b.name);
  const extra = pool.bonds.filter((b) => !b.isCore).map((b) => b.name);
  if (core.length !== 5 || extra.length !== 5 || new Set([...core, ...extra]).size !== 10) return;
  return {
    source: pool.source === 'battle' ? 'battle' : 'room',
    playMode,
    core,
    extra,
    match: pool.source === 'battle' ? match : -Math.max(1, match),
    strategy: v.command?.name,
  };
}

// Supported openings of the pinned Bloodwolf legacy build (BLOODWOLF_BANDS).
const legacy = new Set([
  '人才盲盒',
  '变形同构',
  '众志合一',
  '坚不可摧',
  '统御号令',
  '集结指示',
  '以己之长',
  '团伙行动',
  '雪域礼赠',
  '业务指标',
  '全力熔铸',
  '得闲饮茶',
  '博学多通',
  '利滚利',
]);

// A transparent preference, never an automatic model change or a win-rate prediction.
export function suggestModel(bans: Bans, installed: AiModel[]) {
  if (bans.core.length !== 5 || bans.extra.length !== 5 || new Set([...bans.core, ...bans.extra]).size !== 10)
    return;
  const choices: [AiModel, string][] = [];
  if (bans.strategy === '变形同构' && !bans.core.includes('维多利亚'))
    choices.push(['damaztic', '已选变形同构，维多利亚可用']);
  if (!bans.extra.includes('远见')) choices.push(['p2', '远见可用，叠层可补充资金']);
  if (bans.extra.includes('远见') && bans.strategy && legacy.has(bans.strategy))
    choices.push(['pojun', '远见禁用，破军支持当前策略']);
  choices.push(['v8', '优先通用策略'], ['p2', '可用的通用开局']);
  const pick = choices.find(([key]) => installed.includes(key));
  if (pick) return { model: pick[0], reason: pick[1] };
}
