import { useEffect, useRef, useState } from 'preact/hooks';
import { ChevronLeft, ChevronRight, ChevronsUp, Heart, ArrowRight } from 'lucide-preact';
import type { Placement, Wave } from '../../src/hub/benchmark';
import { Tier } from './tier';
import './ai-rounds.css';

const facings = { up: '上', down: '下', left: '左', right: '右' };
const sides = ['强化学习', '规则策略'];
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
  const read = (w?: Wave) => (w ? '漏怪 ' + w.lost : '无记录');
  const inspect = (p: Picked) =>
    choose(p.side === current?.side && p.unit.cell === current.unit.cell ? undefined : p);
  return (
    <section ref={ref} class="ai-rounds" aria-label="模拟站位对比">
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
            ) : (
              <div class="ai-grid" role="group" aria-label={sides[side] + '站位'}>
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
        {current ? (
          sides[current.side] + ' · ' + describe(current.unit)
        ) : first >= 0 ? (
          <button class="text" onClick={() => go(first)}>
            第 {first + 1} 回合首次出现漏怪差异 <ChevronRight />
          </button>
        ) : null}
      </div>
    </section>
  );
}
