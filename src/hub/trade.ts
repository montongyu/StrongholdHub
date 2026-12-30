import type { Writable } from 'node:stream';
import type { Frame, LiveEngine } from '../engine/engine';
import type { LiveStatus } from '../live/session';
import { parseLayout, type UnitPos } from '../engine/parsers';
import { parseLayoutReceipt } from '../engine/bonds';

export type TradeMode = 'auto' | 'fast' | 'ocr';
export const isTradeMode = (x: unknown): x is TradeMode => x === 'auto' || x === 'fast' || x === 'ocr';
type Action = { op: 'buy' | 'refresh' | 'sell' | 'gear'; target?: number; item?: number; choice?: boolean; seq?: number };
type Receipt = Omit<NonNullable<LiveEngine['confirmedShop']>, 'frame' | 'positions'> & {
  match: number;
  seat: number;
  round: number;
  version: number;
  epoch: number;
  action?: Action;
};

function request(f: Frame): Action | undefined {
  const p = f.data;
  if (f.msg === 323 && p.length >= 8)
    return { op: 'gear', target: p.readUInt32BE(0), item: p.readUInt32BE(4) };
  if (f.msg === 315) return { op: 'refresh' };
  if (f.msg === 325 && p.length >= 4) return { op: 'sell', target: p.readUInt32BE(0) };
  if (f.msg === 317 && p.length >= 6 && p[4] <= 5 && p[5] <= 1)
    return { op: 'buy', target: 5 - p[4], choice: !!p[5], seq: p.readUInt32BE(0) };
}

function needsRefill(r?: Receipt) {
  return r?.gear?.includes('') && r.items?.some(it => it.queued);
}

// A queued item moves onto the bar in a separate 327/328 pair after
// consumption. Reject manual swaps, roster movement and incomplete layouts.
function refill(r: Receipt, previous: UnitPos[], next: UnitPos[]): Receipt | undefined {
  if (!r.gear || !r.items || previous.length !== next.length) return;
  const gear = [...r.gear];
  const items = r.items.map(it => ({ ...it }));
  // Summons can share an entity ID with their owner or another summon.
  const positions = previous.slice();
  let moved = false;
  for (const p of next) {
    const same = positions.findIndex(q => q.e === p.e && q.f === p.f && q.x === p.x && q.y === p.y);
    if (same >= 0) {
      positions.splice(same, 1);
      continue;
    }
    const prior = positions.findIndex(q => q.e === p.e && q.f === 1 && q.y <= -5);
    const item = items.find(it => it.id === p.e);
    const i = 4 + p.y;
    if (!item?.queued || p.f !== 1 || prior < 0 || i < 0 || i > 4 || gear[i]) return;
    positions.splice(prior, 1);
    gear[i] = item.name;
    item.slot = i + 1;
    delete item.queued;
    moved = true;
  }
  return moved ? { ...r, gear, items } : undefined;
}

// One monitor per live stream. Neither the replay player nor the renderer can publish receipts.
export class TradeMonitor {
  private receipt?: Receipt;
  private pending?: Action;
  private version = 0;
  private epoch = 0;
  private updated = 0;
  private requested = 0;
  private positions: UnitPos[] = [];
  private refillRequest?: UnitPos[];

  private invalidate() {
    this.pending = this.receipt = undefined;
    this.refillRequest = undefined;
    this.positions = [];
    this.epoch++;
  }

  push(f: Frame, engine: LiveEngine, match: number, now = Date.now()) {
    if (Math.abs(now - f.t) > 4500) return this.invalidate();
    const v = engine.current;
    const r = this.receipt;
    if (r && (match !== r.match || v.mySeat !== r.seat || v.round !== r.round)) this.invalidate();
    if (
      !match ||
      v.phase !== 'prep' ||
      v.prepReady ||
      v.mySeat == null ||
      v.viewingSeat != null ||
      (v.decision && !v.decision.picked && v.decision.round === v.round)
    )
      return this.invalidate();
    if (f.dir === 'c2s') {
      if (f.msg === 327 && this.receipt && !this.pending && !this.refillRequest && needsRefill(this.receipt)) {
        const layout = parseLayout(f.data);
        if (!layout || !refill(this.receipt, this.positions, layout)) return this.invalidate();
        this.refillRequest = layout;
        return;
      }
      const action = request(f);
      if (action && this.receipt && !this.pending && !this.refillRequest) {
        this.pending = action;
        this.requested = now;
      } else if ([307, 315, 317, 319, 321, 323, 325, 327, 355, 376].includes(f.msg)) this.invalidate();
      return;
    }
    if (f.msg === 328) {
      // Only pure equipment refill has no changed bonds.
      const layout = parseLayoutReceipt(f.data, new Set<number>());
      const req = this.refillRequest;
      if (!this.receipt || !req || !layout || layout.seat !== v.mySeat ||
          !req.every(p => layout.units.some(q => p.e === q.e && p.f === q.f && p.x === q.x && p.y === q.y)))
        return this.invalidate();
      const result = refill(this.receipt, this.positions, layout.units);
      if (!result) return this.invalidate();
      this.receipt = result;
      this.positions = layout.units;
      this.refillRequest = undefined;
      this.updated = now;
      return;
    }
    if (![302, 306, 354].includes(f.msg)) return;
    if (f.msg === 306 && f.data.length && f.data[0] !== v.mySeat) return;
    const snapshot = engine.confirmedShop;
    if (!snapshot || snapshot.frame !== f) return this.invalidate();
    const { gold, freeRefreshes, units, offers, gear, items, blocked } = snapshot;
    const action = this.pending;
    if (
      action &&
      (action.op === 'buy' ? f.msg !== 354 || f.data.readUInt32BE(0) !== action.seq : f.msg !== 306)
    )
      return this.invalidate();
    this.pending = undefined;
    this.refillRequest = undefined;
    this.positions = snapshot.positions;
    this.updated = now;
    this.receipt = {
      version: ++this.version,
      epoch: this.epoch,
      action,
      match,
      round: v.round,
      seat: v.mySeat,
      gold,
      freeRefreshes,
      gear,
      items,
      blocked,
      units,
      offers,
    };
  }

  read(status: LiveStatus | null, received: number, match: number, now = Date.now()) {
    if (
      !status ||
      status.phase !== 'playing' ||
      status.captureWarning ||
      !received ||
      now - received > 4500 ||
      now - this.updated > 60000 ||
      (this.pending && now - this.requested > 2500) ||
      match !== this.receipt?.match
    ) {
      if (this.receipt) this.invalidate();
      return null;
    }
    return this.pending || needsRefill(this.receipt) ? { waiting: true } : this.receipt;
  }
}

export type TradeSource = {
  read: () => ReturnType<TradeMonitor['read']>;
  polling: (enabled: boolean) => void;
};

export function streamTrade(input: Writable, source?: TradeSource) {
  if (!source) return () => {};
  source.polling(true);
  let last: ReturnType<TradeMonitor['read']> = null;
  let sent = 0;
  const send = () => {
    if (!input.writable || input.writableNeedDrain) return;
    const now = Date.now();
    const trade = source.read();
    if (now - sent < 350 && (trade === last || (trade && 'waiting' in trade && last && 'waiting' in last)))
      return;
    last = trade;
    sent = now;
    input.write(JSON.stringify({ trade, sent }) + '\n');
  };
  send();
  const timer = setInterval(send, 25);
  return () => {
    clearInterval(timer);
    source.polling(false);
  };
}
