import { parentPort, workerData } from 'node:worker_threads';
import { basename } from 'node:path';
import { statSync } from 'node:fs';
import { readRecord } from '../engine/record';
import { LiveEngine, detectSeat } from '../engine/engine';
import { loadChessData } from '../engine/chess';
import { analysis } from './analysis';
import type { BanPoolView } from '../engine/engine';
import { project, type Moment, type Recording } from './state';

export function analyze(root: string, file: string): Recording {
  if (statSync(file).size > 32 * 1024 * 1024) throw Error('文件超过 32 MB');
  const { frames } = readRecord(file);
  if (!frames.length || frames.length > 120000) throw Error('无法读取回放帧');
  const seat = detectSeat(frames);
  const chess = loadChessData(root);
  const engine = new LiveEngine(chess, seat ?? undefined, seat !== null);
  let prematch: BanPoolView | null = null;
  const steps: Moment[] = [];
  let last = '';
  for (const f of frames) {
    engine.push(f);
    const v = engine.current;
    if (v.banPool?.source === 'prematch') prematch = v.banPool;
    if (!v.round || v.phase !== 'prep' || (!v.shop.length && !v.board.length)) continue;
    const state = project(v);
    const key = JSON.stringify(state);
    if (last === key) continue;
    last = key;
    // Engine mutates arrays in place; freeze historical views before advancing.
    steps.push({ time: Math.max(0, f.t - frames[0].t), state: structuredClone(state) });
    if (steps.length > 4000) throw Error('回放过长');
  }
  if (!steps.length) throw Error('没有休整期记录');
  return { name: basename(file), steps, analysis: analysis(engine.current, chess, prematch) };
}
if (parentPort && workerData?.hubReplay) parentPort.postMessage(analyze(workerData.root, workerData.file));
