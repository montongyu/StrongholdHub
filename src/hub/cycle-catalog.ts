import type { Market } from './market-catalog';

interface Piece {
  identifier: number;
  isGolden: boolean;
  sellPrice: number;
  garrisonIds: string[];
  bonds: string[];
}
interface Effect {
  eventType: string;
  effectKey: string;
  bb: { count?: number; multi?: number; price?: number };
  bbStr: { bond?: string; chess?: string; add_method?: string };
}
interface Item {
  identifier: number;
  name: string;
  tier: number;
  isGolden: boolean;
  hideInShop: boolean;
  shopExcluded: boolean;
}
export type Gain = { name: string; count: number; perLevel: boolean };
export type Rule = {
  sell: number | null;
  layers: Gain[];
  gear?: string;
  refresh?: string;
  unknown?: boolean;
};

// Convert only ordinary on-gain effects. Never infer a trigger from localized tooltips.
export function cycleCatalog(m: Market) {
  if (m.version !== 'V3_1' && m.version !== 'V3_1_1') return null;
  const root = '../../vendor/stronghold-sim/data/versions/act3autochess-' + m.version.toLowerCase();
  const pieces: Record<string, Piece> = require(root + '/chess.json');
  const items: Record<string, Item> = require(root + '/items.json');
  const effects: Record<string, Effect> = require(root + '/garrisons.json');
  const bonds: Record<string, { name: string; noStack: boolean }> = require(root + '/bonds.json');
  const mode = require(root + '/config.json').modes[m.modeId];
  const rules: Record<number, Rule> = {};
  for (const op of Object.values(pieces)) {
    const card = m.cards.find((c) => c.id === op.identifier);
    if (!card || op.isGolden || card.personal || card.substitute) continue;
    const sell = mode?.economy?.chessSell?.[card.tier]?.normal ?? op.sellPrice;
    const rule: Rule = { sell: Number.isInteger(sell) && sell >= 0 ? sell : null, layers: [] };
    for (const id of op.garrisonIds) {
      const effect = effects[id];
      if (effect?.eventType !== 'SERVER_GAIN') continue;
      const { effectKey: k, bb, bbStr: s } = effect;
      const all = k === 'SERVER_ADD_BOND_CHESS_ALL';
      const perLevel = k === 'SERVER_ADD_BOND_METHOD' && s.add_method === 'shoplv';
      if (k === 'SERVER_ADD_BOND' || all || perLevel) {
        const count = perLevel ? bb.multi : bb.count;
        for (const b of all ? op.bonds : (s.bond ?? '').split(',')) {
          if (!bonds[b] || !count) {
            rule.unknown = true;
            continue;
          }
          if (!bonds[b].noStack) rule.layers.push({ name: bonds[b].name, count, perLevel });
        }
      } else if (k === 'SERVER_SELF_SELL_PRICE_FIXED') rule.sell = bb.price ?? null;
      else if (k === 'SERVER_GAIN_EQUIP' && s.chess && items[s.chess]) rule.gear = items[s.chess].name;
      else if (k === 'SERVER_POOL_EQUIP') rule.gear = '随机装备';
      else if (k === 'SERVER_GAIN_FREE_REFRESH_COUNT' || k === 'SERVER_GAIN_FREE_REFRESH_UPGRADE_COUNT')
        rule.refresh = '免费刷新';
      else if (k === 'SERVER_GAIN_SPECIAL_REFRESH_BOND_CHAR') rule.refresh = '特殊刷新';
      else rule.unknown = true;
    }
    rules[card.id] = rule;
  }
  const gear = Object.values(items)
    .filter((i) => !i.isGolden && !i.hideInShop && !i.shopExcluded)
    .map((i) => ({ id: i.identifier, name: i.name, tier: i.tier }))
    .sort((a, b) => a.tier - b.tier);
  return { rules, gear, version: m.version, mode: m.modeId };
}
export type CycleCatalog = NonNullable<ReturnType<typeof cycleCatalog>>;
