import type { ViewState } from '../engine/engine';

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
    bonds: v.covenants
      .filter((b) => b.active)
      .map(({ id, name, count, stackCount, tier }) => ({ id, name, count, stackCount, tier })),
  };
}
export type Position = ReturnType<typeof project>;
export type Moment = { state: Position; time: number };
export type Recording = { steps: Moment[]; name: string };
