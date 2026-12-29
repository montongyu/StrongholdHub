import type { Position } from './state';
export type Options = { mode: string; target: string; reserve: number; locks: number[] };
export type Plan = {
  unit: Position['shop'][number] | Position['bench'][number];
  out: Position['board'][number];
  shop: boolean;
  cost: number;
  balance: number;
  up: string[];
  down: string[];
  activated: string[];
  lost: string[];
  traits: string[];
  gain: number;
  active: number;
};
export const modes: string[], targets: string[];
export function advise(v: Position, s?: Partial<Options>): { plans: Plan[]; reason: string };
