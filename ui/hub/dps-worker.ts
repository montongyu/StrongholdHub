import { equipCoverage } from '../../vendor/stronghold-dps/engine/effects/equips';
import type { EquipData } from '../../vendor/stronghold-dps/engine/types';
import { calculate, traceSkill } from '../../vendor/stronghold-dps/engine/calc';
import type { CalcInput, OperatorData, SkillData } from '../../vendor/stronghold-dps/engine/types';
import operators from '../../vendor/stronghold-dps/data/generated/operators.json';
import skills from '../../vendor/stronghold-dps/data/generated/skills.json';
import modes from '../../vendor/stronghold-dps/data/generated/modes.json';
import bosses from '../../vendor/stronghold-dps/data/generated/bosses.json';
import items from '../../vendor/stronghold-dps/data/generated/equips.json';
import bonds from '../../vendor/stronghold-dps/data/generated/bonds.json';

const catalog = {
  operators: (operators as unknown as OperatorData[]).map((o) => ({
    id: o.charId,
    name: o.name,
    tier: o.shopLevel,
    defaultSkill: o.defaultSkillIndex,
    skills: o.skillIds.map((id) => ({ id, name: (skills as unknown as Record<string, SkillData>)[id].name })),
    slots: { a: o.tiers.a.equipSlotNum, b: o.tiers.b.equipSlotNum },
    modules: o.uniEquips ?? [],
    diy: !!o.diyVariants?.[5],
    defaultModule: o.tiers.b.uniEquipId,
  })),
  modes,
  bosses: bosses.map((b) => ({
    id: b.bossId,
    name: b.name + (b.hidden ? ' · 隐秘' : ''),
    def: b.attributes?.def,
    res: b.attributes?.magicResistance,
    hp: b.hpByMode as Record<string, number>,
    mechanics: b.mechanics.filter((m) => Object.keys(m.effect ?? {}).length > 0),
  })),
  items: items.map((i) => ({
    id: i.chessId,
    coverage: equipCoverage(i as unknown as EquipData),
    name: i.name + (i.tier === 'b' ? ' · 强化' : ''),
  })),
  bonds: bonds.map((b) => ({ id: b.bondId, name: b.name, count: b.activeCount, high: b.powerCount })),
};
export type Catalog = typeof catalog;
postMessage({ catalog });
self.onmessage = ({ data }: { data: { input: CalcInput; seq: number; builds?: string[][]; timeline?: boolean } }) => {
  const { input, seq } = data;
  try {
    if (data.timeline) {
      postMessage({ seq, trace: traceSkill(input) });
      return;
    }
    if (data.builds) {
      const rows = data.builds.flatMap((equips) => {
        try {
          const result = calculate({ ...input, equips });
          const dps = result.totalDamage.value / result.totalDamage.durationSec;
          const { atk, attackSpeed } = result.normal.stats;
          const notes = [...result.notes, ...(result.assumptions ?? []), ...result.caveats];
          return Number.isFinite(dps)
            ? [
                {
                  equips,
                  dps,
                  atk,
                  attackSpeed,
                  cycle: result.cycle,
                  skill: result.skill?.dps,
                  approx: result.accuracy === 'approx',
                  notes,
                },
              ]
            : [];
        } catch {
          return [];
        }
      });
      postMessage({ seq, rows });
      return;
    }
    const result = calculate(input);
    if (!Number.isFinite(result.totalDamage.value)) throw Error();
    const op = catalog.operators.find((o) => o.id === input.charId);
    const ranking = (op?.skills ?? [])
      .flatMap((skill) => {
        try {
          const calc = skill.id === input.skillId ? result : calculate({ ...input, skillId: skill.id });
          const dps = calc.totalDamage.value / calc.totalDamage.durationSec;
          return Number.isFinite(dps) ? [{ ...skill, dps, approx: calc.accuracy === 'approx' }] : [];
        } catch {
          return [];
        }
      })
      .sort((a, b) => b.dps - a.dps);
    postMessage({ seq, result, ranking });
  } catch {
    postMessage({ seq, error: '该配置无法计算，请更换技能或装备' });
  }
};
