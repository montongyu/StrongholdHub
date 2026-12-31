import type { ViewState } from '../engine/engine';
import type { Analysis } from './analysis';
import type { Market } from './market-catalog';
import type { CycleCatalog } from './cycle-catalog';

// Keep account profiles, raw packets and telemetry out of the decision engine.
export function project(v: ViewState) {
  const {
    gameVersion,
    modeId,
    mapId,
    round,
    phase,
    gold,
    term,
    hp,
    maxHp,
    shop,
    board,
    bench,
    mySeat,
    viewingSeat,
    layoutPending,
    prepReady,
    decision,
  } = v;
  return {
    encounter: {
      normal: v.plannedBosses?.normal?.id ?? null,
      hidden: v.plannedBosses?.hidden?.id ?? null,
      current: v.boss?.round === round
        ? { id: v.boss.id, hidden: v.boss.hidden, groups: v.boss.groups.map(g => [...g.seats]) }
        : null,
    },
    upgrade: v.price,
    selecting: !!v.options,
    gear: v.beq.map(({ slot, id, c, full, gold, lv }) => ({ slot, id, c, full, gold, lv })),
    pendingCommand: !!v.commandChoices,
    confirmedPool: v.banPool?.source === 'battle',
    team: v.players
      .filter((p) => p.seat !== mySeat)
      .map((p) => ({
        seat: p.seat,
        eliminated: p.hp === 0,
        complete: p.hp != null && p.holdings?.round === round,
        pieces: p.holdings?.round === round ? [...p.holdings.pieces] : [],
      })),
    gameVersion,
    modeId,
    mapId,
    round,
    phase,
    gold,
    term,
    hp,
    maxHp,
    shop,
    board,
    bench,
    mySeat,
    viewingSeat,
    layoutPending,
    prepReady,
    choosing: !!decision && !decision.picked,
    wave: v.wave,
    extras: v.extraEnemies,
    quota: v.enemyPool,
    covenants: v.covenants,
    predicted: v.predictedLayers,
    gains:
      v.covenantAttribution?.bonds.map(
        ({ bondId, name, total, roundDelta, prevRoundDelta, roundSources }) => ({
          bondId,
          name,
          total,
          roundDelta,
          prevRoundDelta,
          sources: roundSources.map(({ name, stacks }) => ({ name, stacks })),
        }),
      ) ?? [],
    bonds: v.covenants
      .filter((b) => b.active)
      .map(({ id, name, count, stackCount, tier }) => ({ id, name, count, stackCount, tier })),
  };
}
export type Position = ReturnType<typeof project>;
export type Moment = { state: Position; time: number; frame: number };
export type Recording = {
  outcomes: import('./settlements').Settlement[];
  fingerprint: string;
  libraryKey?: string;
  steps: Moment[];
  name: string;
  analysis: Analysis;
  revision?: number;
  market: Market | null;
  cycle: CycleCatalog | null;
};
