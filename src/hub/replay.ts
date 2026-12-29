import { parentPort, workerData } from 'node:worker_threads';
import { basename } from 'node:path';
import { statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { prepare, type Swap } from './simulation';
import { readRecord } from '../engine/record';
import { LiveEngine, detectSeat } from '../engine/engine';
import { loadChessData } from '../engine/chess';
import { analysis } from './analysis';
import { marketCatalog } from './market-catalog';
import { cycleCatalog } from './cycle-catalog';
import type { BanPoolView } from '../engine/engine';
import { project, type Moment, type Recording } from './state';
import { settlements } from './settlements';

function open(root: string, file: string) {
  if (statSync(file).size > 32 * 1024 * 1024) throw Error('文件超过 32 MB');
  const { frames } = readRecord(file);
  if (!frames.length || frames.length > 120000) throw Error('无法读取回放帧');
  const seat = detectSeat(frames);
  const chess = loadChessData(root);
  const engine = new LiveEngine(chess, seat ?? undefined, seat !== null);
  return { engine, chess, frames };
}
export function restore(root: string, file: string, frame: number, swap?: Swap) {
  const { engine, chess, frames } = open(root, file);
  if (!Number.isInteger(frame) || !frames[frame]) throw Error('无效的时间点');
  for (let i = 0; i <= frame; i++) engine.push(frames[i]);
  return prepare(engine, chess, swap);
}
export function analyze(root: string, file: string): Recording {
  const { engine, chess, frames } = open(root, file);
  let prematch: BanPoolView | null = null;
  const steps: Moment[] = [];
  const results = settlements(steps);
  let market: Recording['market'] = null;
  let last = '';
  // Identify the replay independently of its filename or its temporary revision.
  const digest = createHash('sha256');
  for (const [frame, f] of frames.entries()) {
    digest.update(JSON.stringify([f.t, f.dir, f.msg, f.data.length])).update(f.data);
    for (const event of engine.push(f)) results.accept(event);
    const v = engine.current;
    if (v.banPool?.source === 'prematch') prematch = v.banPool;
    if (!v.round || v.phase !== 'prep' || (!v.shop.length && !v.board.length)) continue;
    const state = project(v);
    if (!market && state.confirmedPool) market = marketCatalog(engine, chess);
    // A catalog confirmed later in the recording must not enable earlier steps.
    if (!market) state.confirmedPool = false;
    const key = JSON.stringify(state);
    if (last === key) continue;
    last = key;
    // Engine mutates arrays in place; freeze historical views before advancing.
    steps.push({ frame, time: Math.max(0, f.t - frames[0].t), state: structuredClone(state) });
    if (steps.length > 4000) throw Error('回放过长');
  }
  if (!steps.length) throw Error('没有休整期记录');
  return {
    fingerprint: digest.digest('hex'),
    name: basename(file),
    steps,
    outcomes: results.finish(),
    market,
    cycle: market ? cycleCatalog(market) : null,
    analysis: analysis(engine.current, chess, prematch),
  };
}
if (parentPort && workerData?.hubReplay) parentPort.postMessage(analyze(workerData.root, workerData.file));
if (parentPort && workerData?.hubRestore)
  parentPort.postMessage(restore(workerData.root, workerData.file, workerData.frame, workerData.swap));
