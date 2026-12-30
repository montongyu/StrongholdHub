import type { LiveStatus } from '../live/session';
import type { ViewState, LiveEngine } from '../engine/engine';
import { project } from './state';
import { analysis } from './analysis';
import type { ChessData } from '../engine/chess';
import { marketCatalog } from './market-catalog';
import { cycleCatalog } from './cycle-catalog';
import { blocked } from './market';

export type Probe = {
  game: string | null;
  npcap: boolean;
  etw: boolean;
  helper: boolean;
};

export function buildLiveView(
  active: boolean,
  status: LiveStatus | null,
  raw: ViewState,
  lastReceived: number,
  now: number,
  chess?: ChessData,
  engine?: LiveEngine,
) {
  const phase = active ? (status?.phase ?? 'starting') : (status?.phase ?? 'idle');
  const age = lastReceived ? Math.max(0, Math.floor((now - lastReceived) / 1000)) : null;
  const stale = phase === 'playing' && (age === null || age >= 15);
  const suspect = Boolean(status?.captureWarning);
  const ready = active && phase === 'playing' && !stale && !suspect;
  const prematch =
    active && phase === 'waiting' && raw.phase === 'prematch' && raw.banPool?.source === 'prematch';
  const message = prematch
    ? '已识别赛前 Ban 位'
    : !active
      ? status?.error
        ? '监听中断，请检查权限或网络连接'
        : '监听已结束'
      : phase === 'starting'
        ? status?.message.includes('授权') || status?.message.includes('请求管理员')
          ? '正在启动监听，请确认 Windows 权限提示'
          : '正在启动监听'
        : phase === 'waiting'
          ? '等待进入卫戍协议对局'
          : phase === 'finishing' || phase === 'saved'
            ? '正在结束本局'
            : suspect
              ? '未收到完整下行数据，建议已暂停'
              : stale
                ? '等待新的对局数据，建议已暂停'
                : ready && raw.round
                  ? !raw.mapId || !raw.modeId
                    ? '已同步 · 缺少开局信息'
                    : '已同步'
                  : '正在等待棋盘数据';
  const state = ready && raw.round ? project(raw) : null;
  const market = ready && raw.phase === 'prep' && chess && engine ? marketCatalog(engine, chess) : null;
  return {
    listening: active,
    phase,
    age,
    message,
    stale,
    warning: suspect,
    error: Boolean(status?.error),
    frames: status?.frames ?? 0,
    midJoin: !!status?.match?.midJoin,
    analysis: chess && (ready || prematch) ? analysis(raw, chess) : null,
    state,
    market,
    cycle: state && market && !state.pendingCommand && !blocked(state, market) ? cycleCatalog(market) : null,
  };
}
export type Live = ReturnType<typeof buildLiveView> & { revision?: number };
