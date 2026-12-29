import type { Wave } from '../../src/hub/benchmark';
import { pairedLeaks } from '../../src/hub/ai-leaks';
import { ChevronRight } from 'lucide-preact';
import './ai-leaks.css';

type Props = { left: Wave[]; right: Wave[]; at: number; visit: (at: number) => void };
export function LeakChart({ left, right, at, visit }: Props) {
  const { rows, max, common, ai, rule, gap, peak } = pairedLeaks(left, right);
  const value = (n: number | null) => (n == null ? '无记录' : '漏 ' + n + ' 只');
  return (
    <section class="paired-leaks" aria-label="每回合漏怪对照">
      <div class="leak-summary">
        <span>
          模型 <b>{ai}</b>
        </span>
        <strong>前 {common} 轮</strong>
        <span>
          规则 <b>{rule}</b>
        </span>
      </div>
      {peak >= 0 && (
        <button class="text leak-peak" onClick={() => visit(peak)}>
          R{peak + 1} 差距最大 · 相差 {gap} 只<ChevronRight />
        </button>
      )}
      <div class="leak-rows">
        {rows.map(({ a, b }, i) => (
          <button
            key={i}
            class="leak-row"
            aria-current={at === i ? 'true' : undefined}
            aria-label={'第 ' + (i + 1) + ' 回合，模型' + value(a) + '，规则' + value(b) + '，查看站位'}
            title="查看该回合站位"
            onClick={() => visit(i)}
          >
            <span>{a ?? '—'}</span>
            <i>
              <em style={{ width: ((a ?? 0) * 100) / max + '%' }} />
            </i>
            <b>R{i + 1}</b>
            <i>
              <em style={{ width: ((b ?? 0) * 100) / max + '%' }} />
            </i>
            <span>{b ?? '—'}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
