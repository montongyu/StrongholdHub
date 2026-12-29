import { useEffect, useRef, useState } from 'preact/hooks';
import { Play, Square, Cpu, Split, ChevronDown, Check, RefreshCw } from 'lucide-preact';
import type { Benchmark } from '../../src/hub/benchmark';
import { useRail } from './motion';
import { AiRounds } from './ai-rounds';
import './ai.css';

type Game = Benchmark['games'][number];
const choices = [1, 3, 10];
const phase = {
  idle: '准备就绪',
  running: '评测中',
  complete: '评测完成',
  cancelled: '已取消',
  failed: '评测失败，请检查本地模型和模拟器版本',
  missing: '本机缺少模型、模拟器或 Python 环境',
  timeout: '评测超时，试试更少的种子',
};
function stats(games: Game[]) {
  const complete = games.filter((g) => g.invalid === 0);
  const n = complete.length;
  const steps = games.reduce((s, g) => s + g.steps, 0);
  const rejected = games.reduce((s, g) => s + g.invalid, 0);
  const wins = complete.filter((g) => g.cleared).length;
  return {
    rate: n ? Math.round((100 * wins) / n) + '%' : '—',
    score: n ? wins + ' / ' + n : '—',
    leaks: n ? (complete.reduce((s, g) => s + g.leaks, 0) / n).toFixed(1) : '—',
    latency: games.length ? (games.reduce((s, g) => s + g.p95, 0) / games.length).toFixed(2) + ' ms' : '—',
    invalid: steps ? ((100 * rejected) / steps).toFixed(2) + '%' : '—',
    steps: steps || '—',
  };
}
const fields = [
  ['score', '通关局数'],
  ['leaks', '场均漏怪'],
  ['latency', '决策 P95 均值'],
  ['invalid', '非法动作率'],
  ['steps', '决策次数'],
] as const;
function gameLabel(g?: Game) {
  if (!g) return '—';
  return g.invalid ? '非法动作' : g.cleared ? '通关' : '止于 R' + g.last;
}

export function AiPage() {
  const [view, set] = useState<Benchmark>();
  const [count, choose] = useState(3);
  const [focus, select] = useState<number>();
  const [error, fail] = useState(false);
  const nav = useRail<HTMLDivElement>(count);
  const version = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  async function sync(command: 'start' | 'read' | 'cancel' = 'read', initial = false) {
    const ticket = ++version.current;
    window.clearTimeout(timer.current);
    try {
      const state = await window.hub.benchmark(command, count);
      if (ticket !== version.current) return;
      if (!state) throw Error();
      if (initial || command !== 'read') choose(state.count);
      set(state);
      fail(false);
      if (state.status === 'running') timer.current = window.setTimeout(() => void sync(), 450);
    } catch {
      if (ticket === version.current) fail(true);
    }
  }
  useEffect(() => {
    void sync('read', true);
    return () => {
      version.current++;
      window.clearTimeout(timer.current);
    };
  }, []);
  const active = view?.status === 'running';
  const wave = view?.pending?.length ?? 0;
  const games = view?.games ?? [];
  const pairs = Math.floor(games.length / 2);
  const ai = stats(games.filter((g, i) => i < pairs * 2 && g.policy === 'ai'));
  const rule = stats(games.filter((g, i) => i < pairs * 2 && g.policy === 'rule'));
  const status = view?.status ?? 'idle';
  const retry = error || status === 'missing';
  const total = view?.count ?? count;
  const rows = Array.from({ length: Math.ceil(games.length / 2) }, (_, i) => i);
  const selected = focus == null ? [] : games.slice(focus * 2, focus * 2 + 2);
  const profile = view?.profile;
  return (
    <section class="tool-page change-view ai-page">
      <div class="tool-title">
        <h1>AI 评测</h1>
        <div class="ai-controls">
          <div class="ai-count" role="group" aria-label="种子数" ref={nav}>
            {choices.map((n) => (
              <button key={n} aria-pressed={count === n} disabled={active} onClick={() => choose(n)}>
                {n} 组
              </button>
            ))}
          </div>
          <button
            class={active ? 'ai-stop' : 'primary ai-start'}
            disabled={!view && !error}
            onClick={() => {
              if (retry) void sync('read', true);
              else if (active) void sync('cancel');
              else {
                select(undefined);
                void sync('start');
              }
            }}
          >
            {retry ? (
              <>
                <RefreshCw />
                重新检测
              </>
            ) : active ? (
              <>
                <Square />
                取消评测
              </>
            ) : (
              <>
                <Play />
                {games.length ? '重新评测' : '开始评测'}
              </>
            )}
          </button>
        </div>
      </div>
      <div class="ai-state" role="status">
        <strong>{error ? '评测服务未连接' : view ? phase[status] : '检测环境中'}</strong>
        {!retry && (
          <span>
            {active
              ? games.length === total * 2
                ? '整理中'
                : (games.length % 2 ? '规则' : '模型') +
                  ' · 种子 ' +
                  (90000 + pairs) +
                  (wave ? ' · R' + wave : '')
              : status === 'idle'
                ? '每组各跑一局'
                : pairs + ' / ' + total + ' 组'}
          </span>
        )}
      </div>
      {active && (
        <progress
          class="ai-progress"
          aria-label="评测进度"
          value={games.length + wave / 15}
          max={total * 2}
        />
      )}
      <div class="ai-board" role="table" aria-label="相同种子评测结果">
        <div class="ai-versus" role="row">
          <div role="columnheader">
            <Cpu />
            强化学习<b>{ai.rate}</b>
          </div>
          <div role="columnheader">通关率</div>
          <div role="columnheader">
            <Split />
            规则策略<b>{rule.rate}</b>
          </div>
        </div>
        {fields.map(([k, name]) => (
          <div role="row" class="ai-stat" key={k}>
            <b role="cell">{ai[k]}</b>
            <span role="rowheader">{name}</span>
            <b role="cell">{rule[k]}</b>
          </div>
        ))}
      </div>
      {rows.length > 0 && (
        <>
          <h2>逐局对照</h2>
          <div class="ai-seeds">
            {rows.map((i) => {
              const left = games[2 * i],
                right = games[2 * i + 1];
              return (
                <div key={i}>
                  <button
                    class="ai-pair"
                    aria-expanded={focus === i}
                    onClick={() => select(focus === i ? undefined : i)}
                  >
                    <span>
                      {!left.invalid && left.cleared && <Check />}
                      {gameLabel(left)}
                    </span>
                    <b>
                      {left.seed}
                      <ChevronDown />
                    </b>
                    <span>
                      {right && !right.invalid && right.cleared && <Check />}
                      {gameLabel(right)}
                    </span>
                  </button>
                  {focus === i && (
                    <>
                      <div class="ai-inspect">
                        {(['漏怪', '决策次数', 'P95 · ms'] as const).map((key, n) => {
                          const cell = (g?: Game) =>
                            !g
                              ? '—'
                              : n === 2
                                ? g.p95.toFixed(2)
                                : n === 1
                                  ? g.steps
                                  : g.invalid
                                    ? '—'
                                    : g.leaks;
                          return (
                            <div key={key}>
                              <b>{cell(selected[0])}</b>
                              <span>{key}</span>
                              <b>{cell(selected[1])}</b>
                            </div>
                          );
                        })}
                      </div>
                      <AiRounds left={left.waves} right={right?.waves} />
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      <details class="ai-config" open={status === 'idle' || retry}>
        <summary>单人规程 20 · 离线模拟</summary>
        <div>
          双方使用相同种子，从 90000 开始。仅统计配对完成的模拟局，按第 14
          回合结算通关。非法动作会终止该局，计入动作统计。耗时取各局决策的第 95 百分位再平均。
        </div>
        <div>本地 V8 模型 · 2119 维输入 · 56 个动作。模拟结果仅用于比较策略，不操作游戏。</div>
        {status === 'missing' && (
          <div>请检查 Stronghold 目录下的 arknights-stronghold-ai 和 local_solo2801.onnx。</div>
        )}
        {profile && (
          <div class="ai-build">
            ONNX Runtime {profile.runtime} · CPU
            <code>模型 {profile.model}</code>
            <code>环境 {profile.simulator}</code>
          </div>
        )}
      </details>
    </section>
  );
}
