import { useEffect, useRef, useState } from 'preact/hooks';
import { ChevronLeft, ChevronRight, ChevronsUp, Heart, ArrowRight, Coins } from 'lucide-preact';
import type { Placement, Wave, Decision } from '../../src/hub/benchmark';
import { changedRounds, tileChanges } from '../../src/hub/ai-placements';
import { Tier } from './tier';
import { LeakChart } from './ai-leaks';
import './ai-rounds.css';

const facings = { up: '上', down: '下', left: '左', right: '右' };
const sides = ['强化学习', '规则策略'];
function caption({ code, name, level }: Decision) {
  if (code <= 5) return '买入 ' + name;
  if (code === 6) return '升至 ' + (level + 1) + ' 本';
  if (code === 7) return '刷新商店';
  if (code === 8) return '切换冻结';
  if (code <= 18) return '卖出 ' + name;
  if (code === 19) return '装备输出位';
  if (code === 20) return '装备前排';
  if (code === 21) return '卖出装备';
  if (code <= 24) return '结束休整';
  if (code <= 27) return '开局 · ' + name;
  return name;
}
const position = (n: number) => Math.floor(n / 7) + 1 + ' 行 ' + ((n % 7) + 1) + ' 列';
function Decisions({
  wave,
  side,
  cells,
  locate,
}: {
  wave: Wave;
  side: number;
  cells: boolean;
  locate: (p: Picked) => void;
}) {
  const actions = wave.actions;
  const changes = cells ? tileChanges(wave) : null;
  const rows = actions.map((a, i) => ({ a, i })).filter(({ a }) => (cells ? a.code >= 28 : a.code < 28));
  if (!rows.length) return <div class="ai-empty">无选格记录</div>;
  return (
    <ol aria-label={sides[side] + (cells ? '选格' : '经营')} tabIndex={0} class="ai-log" data-scroll-pane>
      {rows.map(({ a, i }, order) => {
        const target = changes?.[order];
        const next = actions[i + 1];
        const n = a.code - 28;
        const diff = next ? next.gold - a.gold : 0;
        return (
          <li key={i} value={i + 1} data-shifted={target?.moved}>
            <span class="ai-step">{i + 1}</span>
            <span>{caption(a)}</span>
            {cells ? (
              target ? (
                <button
                  class="tile-go"
                  onClick={() => locate({ side, unit: target.unit })}
                  aria-label={
                    a.name + '，选择 ' + position(n) + '，部署 ' + position(target.unit.cell) + '，查看站位'
                  }
                >
                  <span>{position(n)}</span>
                  {target.moved ? (
                    <>
                      <ArrowRight />
                      <strong>{position(target.unit.cell)}</strong>
                    </>
                  ) : (
                    <ChevronRight />
                  )}
                </button>
              ) : (
                <span>{position(n)}</span>
              )
            ) : (
              <span class="ai-cash" title={'操作前 ' + a.gold + ' 金 · ' + a.level + ' 本'}>
                <Coins />
                {a.gold}
                {diff !== 0 && (
                  <>
                    <ArrowRight />
                    <b data-gain={diff > 0}>{next.gold}</b>
                  </>
                )}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
function describe(p: Placement) {
  return (
    (p.elite ? '精锐·' : '') +
    p.name +
    ' · ' +
    (Math.floor(p.cell / 7) + 1) +
    ' 行 ' +
    ((p.cell % 7) + 1) +
    ' 列 · 朝' +
    facings[p.facing]
  );
}
type Picked = { side: number; unit: Placement };
function Piece({
  unit,
  av,
  current,
  inspect,
  side,
}: {
  unit: Placement;
  av?: string;
  current?: Picked;
  inspect: (p: Picked) => void;
  side: number;
}) {
  const [broken, fail] = useState(false);
  const here = current?.unit.cell === unit.cell && current.side === side;
  const label = describe(unit);
  return (
    <button
      aria-label={label}
      title={label}
      aria-pressed={here}
      data-match={unit.name === current?.unit.name}
      onClick={() => inspect({ side, unit })}
    >
      {av && !broken ? (
        <img
          src={'../../../assets/operator-avatars/' + encodeURIComponent(av) + '.png'}
          alt=""
          draggable={false}
          onError={() => fail(true)}
        />
      ) : (
        unit.name[0]
      )}
      <Tier value={unit.tier} />
      {unit.elite && <ChevronsUp class="ai-elite" />}
      <ArrowRight class={'ai-facing ' + unit.facing} />
    </button>
  );
}
export function AiRounds({ left, right }: { left: Wave[]; right?: Wave[] }) {
  const count = Math.max(left.length, right?.length ?? 0);
  const first = left.findIndex((w, i) => right?.[i] && w.lost !== right[i].lost);
  const [at, set] = useState(first < 0 ? Math.max(0, count - 1) : first);
  const [current, choose] = useState<Picked>();
  const [tab, switchTo] = useState(0);
  const [faces, load] = useState(new Map<string, string>());
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    let open = true;
    window.hub
      .support()
      .then((c) => {
        if (open) load(new Map(c.portraits));
      })
      .catch(() => {});
    ref.current?.parentElement?.scrollIntoView({
      block: 'nearest',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
    return () => {
      open = false;
    };
  }, []);
  if (!count) return null;
  function go(n: number) {
    set(n);
    choose(undefined);
  }
  const rounds = [left[at], right?.[at]];
  const changes = changedRounds(left, right);
  const next = changes.find((i) => i > at) ?? changes[0];
  const selected = current && rounds[current.side];
  const shifted =
    selected && tileChanges(selected)?.find((p) => p.moved && p.unit.cell === current?.unit.cell);
  function locate(p: Picked) {
    choose(p);
    switchTo(0);
    requestAnimationFrame(() =>
      ref.current?.querySelector<HTMLButtonElement>('.ai-grid button[aria-pressed=true]')?.focus(),
    );
  }
  const read = (w?: Wave) => (w ? '漏怪 ' + w.lost : '无记录');
  const tabs = ['站位', '经营', '选格'];
  if (left.length && right?.length) tabs.push('漏怪');
  const inspect = (p: Picked) =>
    choose(p.side === current?.side && p.unit.cell === current.unit.cell ? undefined : p);
  return (
    <section ref={ref} class="ai-rounds" aria-label="模拟站位对比">
      <div
        class="segments ai-mode"
        role="group"
        aria-label="模拟对比内容"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          const next = (tab + (e.key === 'ArrowLeft' ? tabs.length - 1 : 1)) % tabs.length;
          const btn = e.currentTarget.querySelectorAll('button')[next];
          btn.focus();
          btn.click();
        }}
      >
        {tabs.map((label, i) => (
          <button aria-pressed={tab === i} onClick={() => switchTo(i)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 3 && right ? (
        <LeakChart
          left={left}
          right={right}
          at={at}
          visit={(i) => {
            go(i);
            switchTo(0);
            requestAnimationFrame(() => {
              const control = ref.current?.querySelector<HTMLInputElement>('.ai-scrub input');
              control?.focus({ preventScroll: true });
              ref.current?.scrollIntoView({
                block: 'start',
                behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
              });
            });
          }}
        />
      ) : (
        <>
          <div class="ai-scrub">
            <button aria-label="上一个模拟回合" disabled={!at} onClick={() => go(at - 1)}>
              <ChevronLeft />
            </button>
            <b>第 {at + 1} 回合</b>
            <input
              type="range"
              aria-label="模拟回合"
              value={at}
              min={0}
              max={count - 1}
              style={{ '--progress': (at / Math.max(1, count - 1)) * 100 + '%' }}
              aria-valuetext={'第 ' + (at + 1) + ' 回合，模型' + read(rounds[0]) + '，规则' + read(rounds[1])}
              onInput={(e) => go(+e.currentTarget.value)}
            />
            <button aria-label="下一个模拟回合" disabled={at === count - 1} onClick={() => go(at + 1)}>
              <ChevronRight />
            </button>
          </div>
          <div class="ai-maps">
            {rounds.map((wave, side) => (
              <div key={side}>
                <div class="ai-outcome">
                  <b>{sides[side]}</b>
                  {wave && (
                    <>
                      <span>
                        <Heart />
                        {wave.hp}
                      </span>
                      <span>{read(wave)}</span>
                    </>
                  )}
                </div>
                {!wave ? (
                  <div class="ai-empty">{!right && side === 1 ? '尚未结算' : '该回合无记录'}</div>
                ) : tab !== 0 ? (
                  <Decisions key={at + '/' + tab} wave={wave} side={side} cells={tab === 2} locate={locate} />
                ) : (
                  <div class="ai-grid" role="group" aria-label={sides[side] + '站位'}>
                    {shifted && current?.side === side && (
                      <div
                        class="tile-origin"
                        aria-hidden="true"
                        style={{
                          gridArea:
                            Math.floor(shifted.requested / 7) +
                            1 +
                            ' / ' +
                            ((shifted.requested % 7) + 1) +
                            ' / span 1 / span 1',
                        }}
                      />
                    )}
                    {Array.from({ length: 28 }, (_, cell) => {
                      const unit = wave.placed.find((p) => p.cell === cell);
                      return unit ? (
                        <Piece
                          key={unit.name + cell}
                          av={faces.get(unit.name)}
                          side={side}
                          unit={unit}
                          current={current}
                          inspect={inspect}
                        />
                      ) : (
                        <span key={cell} />
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
          <div class="ai-caption" role="status">
            {tab === 2 ? (
              next == null ? (
                '选格与最终部署对照'
              ) : (
                <button class="text tile-next" onClick={() => go(next)}>
                  查看部署调整 · 第 {next + 1} 回合
                  <ChevronRight />
                </button>
              )
            ) : tab === 1 ? (
              '金币按操作前后显示，包含同时触发的奖励'
            ) : current ? (
              sides[current.side] +
              ' · ' +
              describe(current.unit) +
              (shifted ? ' · 原选格 ' + position(shifted.requested) : '')
            ) : first >= 0 ? (
              <button class="text" onClick={() => go(first)}>
                第 {first + 1} 回合首次出现漏怪差异 <ChevronRight />
              </button>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
