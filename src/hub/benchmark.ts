import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

type Outcome = { seed: number; policy: 'ai' | 'rule'; steps: number; p95: number } & (
  | { invalid: 0; leaks: number; last: number; cleared: boolean; trace: string }
  | { invalid: 1 }
);
type Profile = { model: string; simulator: string; runtime: string };
export type Benchmark = {
  status: 'idle' | 'running' | 'complete' | 'cancelled' | 'missing' | 'failed' | 'timeout';
  count: number;
  profile?: Profile;
  games: Outcome[];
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
  if (
    i >= 2 * state.count ||
    seed !== 90000 + Math.floor(i / 2) ||
    policy !== (i % 2 ? 'rule' : 'ai') ||
    !integer(steps, 3000) ||
    !steps ||
    !Number.isFinite(p95) ||
    p95 < 0 ||
    p95 > 600000
  )
    throw Error();
  if (invalid === 1) state.games.push({ seed, policy, steps, p95, invalid });
  else if (
    invalid === 0 &&
    integer(leaks, 100000) &&
    integer(last, 15) &&
    last > 0 &&
    typeof cleared === 'boolean' &&
    digest(trace)
  )
    state.games.push({ seed, policy, steps, p95, invalid, leaks, last, cleared, trace });
  else throw Error();
}

export function benchmark(root: string) {
  const base = resolve(root, '../Stronghold/AI/arknights-stronghold-ai');
  const python = join(base, 'stronghold_maa/.venv/Scripts/python.exe');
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
      if (buffer.length > 16384) return abort('failed');
      const lines = buffer.split('\n');
      buffer = lines.pop()!;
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
