import { useMemo, useState, useRef, useLayoutEffect } from 'preact/hooks';
import { ArrowRight, ChevronRight, Undo2, Check } from 'lucide-preact';
import { offerWindows } from '../../src/hub/hunt';
import { stamp } from '../../src/hub/bookmarks';
import type { Market, Card } from '../../src/hub/market-catalog';
import type { Moment } from '../../src/hub/state';
import type { ProductHistory } from '../../src/hub/shelf';
import './hunt.css';

export type Browse = {
  steps: Moment[];
  catalog: ProductHistory[];
  index: number;
  jump: (at: number) => void;
};
type Props = {
  browse: Browse;
  target: Card;
  market: Market;
  reserve: number;
  picks: number[];
  visit: (at: number, picks: number[]) => void;
};
export function Hunt({ browse: { catalog, steps, index }, target, market, reserve, picks, visit }: Props) {
  const offers = useMemo(
    () => offerWindows(catalog, steps, market, target, reserve),
    [catalog, steps, market, target.id, reserve],
  );
  const count = offers.filter((hit) => hit.ok).length;
  const [origin, remember] = useState<{ at: number; reserve: number; picks: number[] }>();
  const [open, reveal] = useState(false);
  const [only, toggle] = useState(false);
  const pane = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = pane.current;
    if (!box) return;
    const current = box.querySelector<HTMLElement>('[aria-current=true]');
    box.scrollTop = current ? current.offsetTop - (box.clientHeight - current.offsetHeight) / 2 : 0;
  }, [open, index, only, offers]);
  if (target.substitute || !offers.length) return null;
  return (
    <div class="hunt-history">
      <div class="hunt-summary">
        <button
          aria-expanded={open}
          onClick={() => {
            toggle(false);
            reveal(!open || only);
          }}
        >
          <ChevronRight />
          本局出现 {offers.length} 次
        </button>
        {origin ? (
          <button
            class="hunt-back"
            onClick={() => {
              visit(origin.at, origin.reserve === reserve ? origin.picks : []);
              remember(undefined);
            }}
          >
            <Undo2 />
            回到 {stamp(steps[origin.at].time)}
          </button>
        ) : (
          <button
            class="hunt-filter"
            aria-pressed={open && only}
            onClick={() => {
              toggle(!open || !only);
              reveal(true);
            }}
          >
            {open && only && <Check />}可预选 {count} 次
          </button>
        )}
      </div>
      {open && (
        <>
          <div
            ref={pane}
            data-scroll-pane
            class="hunt-rows"
            role="group"
            aria-label={target.name + '的货架记录'}
          >
            {offers.map((hit) => {
              if (!hit.ok && only) return null;
              const s = steps[hit.ok ? hit.at : hit.start];
              const current = index >= hit.start && index <= hit.end;
              return (
                <button
                  key={hit.start + '-' + hit.slot}
                  disabled={!hit.ok}
                  aria-current={current ? 'true' : undefined}
                  title={
                    hit.ok ? '跳转并单独预选 ' + target.name + '，标价 ' + hit.price + ' 金' : hit.reason
                  }
                  onClick={() => {
                    if (!hit.ok) return;
                    remember(origin ?? { at: index, reserve, picks });
                    visit(hit.at, [hit.slot]);
                  }}
                >
                  <span>
                    <b>R{s.state.round}</b> {stamp(s.time)}
                  </span>
                  <span>{hit.slot + 1} 格</span>
                  {hit.ok ? (
                    <strong>
                      余 {hit.balance} 金 <ArrowRight />
                    </strong>
                  ) : (
                    <span class="hunt-reason">
                      {hit.short != null
                        ? '还差 ' + hit.short + ' 金'
                        : hit.reason.split('、')[0].replace('，暂不纳入预算', '')}
                    </span>
                  )}
                </button>
              );
            })}
            {!count && only && (
              <button class="text" onClick={() => toggle(false)}>
                查看未能预选的原因
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
