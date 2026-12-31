import { suggestModel, type Bans } from './bans';
import type { TradeSource } from './trade';

// Only live monitor facts. No replay, usernames, entity IDs or input coordinates.
export function aiSession(trade: TradeSource, bans?: Bans) {
  const ready = trade.ready?.();
  const packet = trade.read();
  const shop = packet && !('waiting' in packet) ? packet : undefined;
  const match = ready?.match ?? shop?.match;
  if (bans && match != null && bans.match !== match) bans = undefined;
  const valid = ready && shop && ready.match === shop.match &&
    ready.round === shop.round && ready.seat === shop.seat && ready.phase === 'prep';
  const suggestion = bans && suggestModel(bans, bans.playMode === 'coop'
    ? ['p2','v8'] : ['damaztic','pojun','p2','v8']);
  return {
    bans, suggestion, play: ready?.play ?? bans?.playMode,
    round: ready?.round, phase: ready?.phase, ready: ready?.state,
    waiting: packet && 'waiting' in packet ? packet.reason : undefined,
    gold: valid ? shop.gold : undefined, free: valid ? shop.freeRefreshes : undefined,
    last: valid ? shop.action?.op : undefined,
  };
}

export function startConflict(view: ReturnType<typeof aiSession>, mode: unknown, play: unknown) {
  if (mode !== 'single' && mode !== 'auto') return '';
  if (view.play && (play === 'coop' || play === 'solo') && play !== view.play)
    return view.play === 'coop' ? '当前是联机对局，请切换至联机模式。' : '当前是单人对局，请切换至单人模式。';
  if (view.waiting) return '上一笔交易或装备补位尚未确认，请稍后再接管。';
  if (mode === 'single' && (view.ready === 'sent' || view.ready === 'confirmed' || view.phase === 'battle'))
    return '本轮已就绪或正在战斗，请在下轮休整时接管。';
  return '';
}
