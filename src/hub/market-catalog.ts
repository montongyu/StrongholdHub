import type { LiveEngine } from '../engine/engine';
import { resolveChessIdentity, type ChessData } from '../engine/chess';

interface Piece {
  rarity: number;
  identifier: number;
  goldenId: string;
  tier: number;
  price: number;
  upgradeNum: number;
  isDiy: boolean;
}
interface Mode {
  maxShopLevel: number;
  shopSlots: Record<number, { chess: number }>;
}
interface Source {
  config: {
    modes: Record<string, Mode>;
    economy: {
      borrowCount: number;
      poolCopiesOverrides: Record<string, number>;
      poolCopies: Record<number, number>;
      coopPoolMultiplier: number;
      goldenCopies: number;
      refreshPrice: number;
      benchSize: number;
    };
  };
  pieces: Record<string, Piece>;
}
function source(version: string): Source | null {
  if (version !== 'V3_1' && version !== 'V3_1_1') return null;
  const root = '../../vendor/stronghold-sim/data/versions/act3autochess-' + version.toLowerCase();
  return { config: require(root + '/config.json'), pieces: require(root + '/chess.json') };
}
const mergeTables = new Map<string, Map<number,number>>();
export function mergeCount(version: string | null | undefined, id: number) {
  if (!version) return;
  if (!mergeTables.has(version)) {
    const db = source(version);
    if (!db) return;
    const counts = new Map<number,number>();
    for (const piece of Object.values(db.pieces))
      if (piece.upgradeNum >= 2) counts.set(piece.identifier,piece.upgradeNum);
    mergeTables.set(version,counts);
  }
  return mergeTables.get(version)?.get(id);
}
export type Card = {
  id: number;
  elite: number;
  tier: number;
  price: number;
  merge: number;
  cap: number;
  name: string;
  av: string;
  personal: boolean;
  substitute: boolean;
  originalAv?: string;
  traits: string[];
};
export function marketCatalog(engine: LiveEngine, data: ChessData) {
  const v = engine.current;
  const { mySeat: seat, modeId, gameVersion: version } = v;
  if (!seat || !modeId || !version || !v.mapId || v.banPool?.source !== 'battle') return null;
  const db = source(version),
    chess = data.versions.get(version);
  if (!db || !chess) return null;
  const mode = db.config.modes[modeId],
    e = db.config.economy;
  const multi = modeId.startsWith('mode_multi_');
  if (!mode || (!multi && !modeId.startsWith('mode_single_'))) return null;
  const loadouts = engine.getPlayerLoadouts(seat);
  const ids = new Map(loadouts.map((l) => [l.chessId, l]));
  // Cross-check opening seat data against the confirmed exclusions, never a prematch candidate.
  const available = chess.regularChars.filter(
    (c) => !v.banPool!.bonds.some((b) => c.bonds.includes(b.id) && !b.survivors.some((s) => s.av === c.av)),
  );
  if (!available.length || chess.regularChars.some((c) => ids.has(c.chessKey) !== available.includes(c)))
    return null;
  const cards: Card[] = [];
  for (const [id, ld] of ids) {
    const op = db.pieces[id];
    const regular = available.find((c) => c.chessKey === id);
    if (!regular && !op?.isDiy) continue;
    if (!op || !db.pieces[op.goldenId] || (regular && regular.identifier !== op.identifier)) return null;
    const cap = (e.poolCopiesOverrides[id] ?? e.poolCopies[op.tier]) * (multi ? e.coopPoolMultiplier : 1);
    const { name, av } = resolveChessIdentity(chess, op.identifier, ld);
    if (!name || !av || !Number.isInteger(cap) || !op.upgradeNum) return null;
    cards.push({
      id: op.identifier,
      elite: db.pieces[op.goldenId].identifier,
      tier: op.tier,
      price: op.price,
      merge: op.upgradeNum,
      cap,
      name,
      av,
      personal: !!op.isDiy,
      substitute: ld.charType === 1,
      ...(ld.charType === 1 && regular ? { originalAv: regular.av } : {}),
      traits: (regular?.bonds ?? ld.bondList).map((b) => chess.bonds.get(b)?.name ?? b),
    });
  }
  cards.sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name, 'zh'));
  return {
    cards,
    // A saved list can include names excluded by this match's Ban pool.
    season: chess.regularChars.map(({ name, identifier }) => ({ name, id: identifier })),
    seat,
    version,
    modeId,
    multi,
    eliteCopies: e.goldenCopies,
    refresh: e.refreshPrice,
    benchSize: e.benchSize,
    slots: mode.shopSlots,
    maxLevel: mode.maxShopLevel,
  };
}
export type Market = NonNullable<ReturnType<typeof marketCatalog>>;

// The personal roster is a fixed season catalog, independent of any recorded match.
export function supportCatalog(data: ChessData) {
  const version = 'V3_1_1';
  const db = source(version)!;
  const chess = data.versions.get(version)!;
  const roster = chess.regularChars
    .map(({ av, name, tier, bonds, chessKey, identifier }) => {
      const rarity = db.pieces[chessKey].rarity;
      return {
        av,
        name,
        tier,
        rarity,
        id: identifier,
        eligible: rarity === 6 && tier >= 3 && tier <= 6,
        traits: bonds.map((b) => chess.bonds.get(b)?.name ?? b),
      };
    })
    .sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name, 'zh'));
  // Simulated deployments may include temporary and support-only operators.
  // A portrait lookup must not expand the selectable personal roster.
  const portraits = new Map(roster.map((o) => [o.name, o.av]));
  for (const [av, name] of chess.charNames) if (!portraits.has(name)) portraits.set(name, av);
  portraits.set('Pith（优等生）', 'char_616_pithst');
  const items: Record<
    string,
    { name: string; identifier: number; isGolden: boolean; hideInShop: boolean; shopExcluded: boolean }
  > = require('../../vendor/stronghold-sim/data/versions/act3autochess-v3_1_1/items.json');
  const gear = Object.values(items)
    .filter((i) => !i.isGolden && !i.hideInShop && !i.shopExcluded)
    .map((i) => ({ name: i.name, id: i.identifier }));
  return { version, roster, gear, limit: db.config.economy.borrowCount, portraits: [...portraits] };
}
export type SupportCatalog = ReturnType<typeof supportCatalog>;
