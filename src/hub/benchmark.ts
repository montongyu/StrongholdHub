import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

export type Placement = {
  name: string;
  elite: boolean;
  tier: number;
  cell: number;
  facing: 'left' | 'right' | 'up' | 'down';
};
export type Decision = { code: number; gold: number; level: number; name: string };
export type Wave = { hp: number; lost: number; placed: Placement[]; actions: Decision[] };
type Outcome = { seed: number; policy: 'ai' | 'rule'; steps: number; p95: number; waves: Wave[] } & (
  | { invalid: 0; leaks: number; last: number; cleared: boolean; trace: string }
  | { invalid: 1 }
);
type Profile = { model: string; simulator: string; runtime: string };
export type Benchmark = {
  status: 'idle' | 'running' | 'complete' | 'cancelled' | 'missing' | 'failed' | 'timeout';
  count: number;
  profile?: Profile;
  games: Outcome[];
  pending?: Wave[];
};
const digest = (x: unknown) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const integer = (x: number, max: number) => Number.isInteger(x) && x >= 0 && x <= max;

// Only return validated, ordered statistics from the worker. Never relay logs or paths.
export function consume(state: Benchmark, line: string) {
  const data = JSON.parse(line);
  if (!state.profile) {
    const { model, simulator, runtime } = data;
    if (
      !digest(model) ||
      !digest(simulator) ||
      typeof runtime !== 'string' ||
      !/^\d+(\.\d+){1,3}$/.test(runtime)
    )
      throw Error();
    state.profile = { model, simulator, runtime };
    return;
  }
  const i = state.games.length;
  const { seed, policy, steps, p95, invalid, leaks, last, cleared, trace } = data;
  if (i >= 2 * state.count || seed !== 90000 + Math.floor(i / 2) || policy !== (i % 2 ? 'rule' : 'ai'))
    throw Error();
  const waves = state.pending ?? [];
  if ('wave' in data) {
    const { wave, hp, lost, placed, actions } = data;
    if (
      wave !== waves.length + 1 ||
      wave > 15 ||
      !integer(hp, 1000) ||
      !integer(lost, 100000) ||
      !Array.isArray(actions) ||
      !actions.length ||
      actions.length + waves.reduce((n, w) => n + w.actions.length, 0) > 3000 ||
      !Array.isArray(placed) ||
      placed.length > 28
    )
      throw Error();
    const cells = new Set<number>();
    const units = placed.map(({ name, elite, tier, cell, facing }: Placement) => {
      if (
        typeof name !== 'string' ||
        name.length < 1 ||
        name.length > 40 ||
        typeof elite !== 'boolean' ||
        !integer(tier, 6) ||
        !integer(cell, 27) ||
        cells.has(cell) ||
        !['left', 'right', 'up', 'down'].includes(facing)
      )
        throw Error();
      cells.add(cell);
      return { name, elite, tier, cell, facing };
    });
    const decisions = actions.map(({ code, gold, level, name }: Decision) => {
      const named = code < 6 || (code >= 9 && code < 19) || code >= 25;
      if (
        !integer(code, 55) ||
        !integer(gold, 100000) ||
        !integer(level, 6) ||
        !level ||
        typeof name !== 'string' ||
        name.length > 64 ||
        !!name.trim() !== named ||
        /[\u0000-\u001f\\/]/.test(name)
      )
        throw Error();
      return { code, gold, level, name };
    });
    waves.push({ hp, lost, placed: units, actions: decisions });
    state.pending = waves;
    return;
  }
  if (!integer(steps, 3000) || !steps || !Number.isFinite(p95) || p95 < 0 || p95 > 600000) throw Error();
  if (invalid === 1) state.games.push({ seed, policy, steps, p95, invalid, waves });
  else if (
    invalid === 0 &&
    integer(leaks, 100000) &&
    integer(last, 15) &&
    last > 0 &&
    last === waves.length &&
    leaks === waves.reduce((sum, w) => sum + w.lost, 0) &&
    typeof cleared === 'boolean' &&
    digest(trace) &&
    steps === waves.reduce((n, w) => n + w.actions.length, 0) &&
    createHash('sha256')
      .update(Buffer.from(waves.flatMap((w) => w.actions.map((a) => a.code))))
      .digest('hex') === trace
  )
    state.games.push({ seed, policy, steps, p95, invalid, leaks, last, cleared, trace, waves });
  else throw Error();
  delete state.pending;
}

export function benchmark(root: string) {
  const base = resolve(root, '../Stronghold/AI/arknights-stronghold-ai');
  const embedded = join(root, 'runtime/python.exe');
  const python = existsSync(embedded) ? embedded : join(base, 'stronghold_maa/.venv/Scripts/python.exe');
  const script = join(root, 'scripts/hub-ai.py');
  const ready = () =>
    [
      python,
      script,
      join(base, 'stronghold_maa/models/local_solo2801.onnx'),
      join(base, 'stronghold_rl_ai/env.py'),
      join(base, 'stronghold_rl_ai/rule_policy.py'),
    ].every((x) => existsSync(x));
  let state: Benchmark = { status: ready() ? 'idle' : 'missing', count: 3, games: [] };
  let stop: ((reason: 'cancelled' | 'failed' | 'timeout') => void) | undefined;
  const start = (count: number) => {
    if (stop || ![1, 3, 10].includes(count)) return;
    if (!ready()) {
      state = { status: 'missing', count, games: [] };
      return;
    }
    const job: Benchmark = (state = { status: 'running', count, games: [] });
    const child = spawn(python, ['-B', '-s', '-X', 'utf8', script, String(count), '--watch'], {
      cwd: root,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
      env: {
        ...process.env,
        PYTHONPATH: '',
        PYTHONHOME: '',
        PYTHONHASHSEED: '0',
        OMP_NUM_THREADS: '1',
        OPENBLAS_NUM_THREADS: '1',
      },
    });
    let buffer = '';
    const timer = setTimeout(() => abort('timeout'), 600000);
    const abort = (stop = (reason: 'cancelled' | 'failed' | 'timeout') => {
      if (job.status !== 'running') return;
      job.status = reason;
      child.stdin.end();
    });
    child.on('error', () => abort('failed'));
    child.stdin.on('error', () => abort('failed'));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      if (job.status !== 'running') return;
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop()!;
      if (buffer.length > 262144 || lines.some((line) => line.length > 262144)) return abort('failed');
      try {
        for (const line of lines) consume(job, line);
      } catch {
        abort('failed');
      }
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (job.status === 'running')
        job.status = code === 0 && !buffer && job.games.length === 2 * count ? 'complete' : 'failed';
      stop = undefined;
    });
  };
  return (command: unknown = 'read', count?: number): Benchmark => {
    if (command === 'cancel') stop?.('cancelled');
    if (command === 'start' && typeof count === 'number') start(count);
    if (state.status === 'missing' && ready()) state.status = 'idle';
    return structuredClone(state);
  };
}
