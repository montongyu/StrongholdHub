import { chessTier, type ChessData } from '../engine/chess';
import type { BanPoolView, ViewState } from '../engine/engine';

// One archive per replay. Never duplicate the full operator pool in each shop snapshot.
export function analysis(v: ViewState, data: ChessData, prematch?: BanPoolView | null) {
  const chess = data.versions.get(v.gameVersion ?? '') ?? data;
  const pool = v.banPool;
  const previews = (prematch ?? (pool?.source === 'prematch' ? pool : null))?.options ?? [];
  const sets = pool?.source === 'battle' ? [{ ...pool, label: '本局', index: -1 }, ...previews] : previews;
  const groups = sets.map((set) => ({
    label: set.label,
    confirmed: set.index === -1,
    phone: set.phoneCombos,
    pager: set.pagerCombos,
    bonds: set.bonds.map((b) => {
      const active = new Set(b.survivors.map((c) => c.name));
      const banned = chess.regularChars
        .filter((c) => c.bonds.includes(b.id) && !active.has(c.name))
        .map(({ name, av, tier }) => ({ name, av, tier }))
        .sort((a, b) => a.tier - b.tier);
      return { ...b, banned };
    }),
  }));
  const assists = v.assistances.map(
    ({ round, total, caught, leaked, timeout, pending, status, players, defenders }) => ({
      round,
      total,
      caught,
      leaked,
      timeout,
      pending,
      status,
      players: players.map(({ seat, leaks, caught, finalLeaks, timeoutLeaks }) => ({
        seat,
        leaks,
        caught,
        finalLeaks,
        timeoutLeaks,
      })),
      defenders: defenders.map(({ seat, caught }) => ({ seat, caught })),
    }),
  );
  const damage = v.damage.map(({ round, partial, players, operators, defeated, dpsSeconds }) => ({
    round,
    partial,
    players,
    defeated,
    dpsSeconds,
    operators: operators
      .map(({ seat, name, avatar, damage, hits, chess: id }) => ({
        seat,
        name,
        avatar,
        damage,
        hits,
        tier: id == null ? 0 : chessTier(chess, id),
      }))
      .sort((a, b) => b.damage - a.damage),
  }));
  return { groups, assists, damage, waves: v.wavePlan };
}
export type Analysis = ReturnType<typeof analysis>;
