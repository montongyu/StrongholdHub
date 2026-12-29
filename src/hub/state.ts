import type { ViewState } from '../engine/engine';
import type { Analysis } from './analysis';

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
export type Recording = { steps: Moment[]; name: string; analysis: Analysis; revision?: number };
