import { useMemo, useState, useRef, useEffect } from 'preact/hooks';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Coins,
  Heart,
  Store,
  Download,
  Users,
  Bookmark,
  ShieldAlert,
} from 'lucide-preact';
import type { Recording } from '../../src/hub/state';
import { stamp, type Bookmark as Mark } from '../../src/hub/bookmarks';
import { roundSummary, type RoundSummary } from '../../src/hub/report';
import { useRail } from './motion';
import './report.css';

const messages = {
  cancel: '',
  saved: '已保存战报',
  failed: '写入失败，请换一个目录重试',
  invalid: '请选择 .txt 文件',
  exists: '文件已存在，请换一个名称',
  stale: '回放已变化，请重新打开战报',
};
export type ReportStatus = keyof typeof messages;
const metrics = [
  ['gold', '初始金币', Coins],
  ['hp', '初始生命', Heart],
  ['term', '末次商店', Store],
  ['leaks', '本机漏怪', ShieldAlert],
] as const;
function Review({
  row,
  rec,
  jump,
}: {
  row: RoundSummary[number];
  rec: Recording;
  jump: (index: number) => void;
}) {
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  const [result, set] = useState<{ leaks: number; seeds: number }>();
  const active = useRef<symbol | undefined>(undefined);
  function cancel() {
    if (active.current) {
      active.current = undefined;
      window.hub.cancel();
    }
  }
  useEffect(() => cancel, []);
  const at = row.at,
    revision = rec.revision;
  async function run() {
    if (busy || at == null || revision == null) return;
    const id = (active.current = Symbol());
    warn('');
    wait(true);
    try {
      const answer = await window.hub.simulate({ step: at, revision });
      if (id !== active.current) return;
      if ('error' in answer) warn(answer.error);
      else set({ leaks: answer.before.meanLeaks, seeds: answer.seeds });
    } catch {
      if (id === active.current) warn('推演未完成，请重试');
    } finally {
      if (id === active.current) {
        active.current = undefined;
        wait(false);
      }
    }
  }
  if (row.leaks == null) return <div class="trend-detail">本回合缺少完整结算</div>;
  const delta = result ? Number((result.leaks - row.leaks).toFixed(2)) : 0;
  return (
    <div class="battle-review">
      <div class="trend-detail">
        <span>
          击杀 <b>{row.kills ?? '—'}</b>
        </span>
        <span>
          漏怪 <b>{row.leaks}</b>
        </span>
        <span>
          扣血 <b>{row.loss ?? '—'}</b>
        </span>
      </div>
      {at != null && revision != null && (
        <>
          <div class="battle-check">
            <button class="text" onClick={() => jump(at)}>
              开战阵容
              <ArrowRight />
            </button>
            {result ? (
              <strong role="status">
                {result.seeds} 次均值 {result.leaks} ·{' '}
                {delta === 0 ? '与记录相同' : (delta > 0 ? '多漏 ' : '少漏 ') + Math.abs(delta)}
              </strong>
            ) : (
              <button
                class="check-run"
                onClick={
                  busy
                    ? () => {
                        cancel();
                        wait(false);
                      }
                    : run
                }
              >
                {busy ? '取消推演' : '复核漏怪'}
              </button>
            )}
          </div>
          {error && <div role="alert">{error}</div>}
        </>
      )}
    </div>
  );
}
type Props = { rec: Recording; index: number; marks: Mark[]; jump: (index: number) => void };
export function Report({ rec, index, marks, jump }: Props) {
  const rows = useMemo(() => roundSummary(rec.steps, rec.outcomes), [rec]);
  const [at, select] = useState(
    Math.max(
      0,
      rows.findIndex((r) => r.round === rec.steps[index].state.round),
    ),
  );
  const [metric, pick] = useState(0);
  const rail = useRail<HTMLDivElement>(metric);
  const [status, setStatus] = useState<ReportStatus | 'busy'>('cancel');
  const marked = useMemo(() => new Set(marks.map((m) => m.frame)), [marks]);
  if (!rows.length) return <div class="mark-blank">没有可统计的本机休整快照</div>;
  const row = rows[at];
  const [field, label] = metrics[metric];
  const max = Math.max(1, ...rows.map((r) => r[field] ?? 0));
  const last = rows.length - 1;
  const x = (i: number) => (last ? (i / last) * 100 : 50);
  const y = (v: number) => 91 - (82 * v) / max;
  const values = rows.map((r) => r[field]);
  const curve = values
    .map((v, i) =>
      v == null
        ? ''
        : (i && values[i - 1] != null && rows[i - 1].round + 1 === rows[i].round ? 'L' : 'M') +
          x(i) +
          ' ' +
          y(v),
    )
    .join(' ');
  const aria = '第 ' + row.round + ' 回合，' + label + ' ' + (row[field] ?? '未知');
  const pins = row.frames.filter((f) => marked.has(f)).length;
  async function save() {
    if (status === 'busy' || rec.revision == null) return;
    setStatus('busy');
    try {
      setStatus(await window.hub.report(rec.revision, [...marked]));
    } catch {
      setStatus('failed');
    }
  }
  return (
    <div class="round-report">
      <div ref={rail} class="trend-metrics" role="group" aria-label="趋势指标">
        {metrics.map(([key, name, Icon], i) => (
          <button key={key} aria-pressed={i === metric} onClick={() => pick(i)}>
            <Icon />
            {name}
            <b>{row[key] ?? '—'}</b>
          </button>
        ))}
      </div>
      <div class={'trend trend-' + field}>
        <div class="trend-position">
          <button aria-label="查看上一回合" disabled={at === 0} onClick={() => select(at - 1)}>
            <ChevronLeft />
          </button>
          <b>第 {row.round} 回合</b>
          <time>{stamp(row.time)}</time>
          {!!pins && (
            <span aria-label={pins + ' 个标记'}>
              <Bookmark />
              {pins}
            </span>
          )}
          <button aria-label="查看下一回合" disabled={at === last} onClick={() => select(at + 1)}>
            <ChevronRight />
          </button>
        </div>
        <div class="trend-plot">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path
              d="M0 9H100 M0 50H100 M0 91H100"
              stroke="var(--line)"
              strokeDasharray="3 4"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={curve}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
          </svg>
          <i class="trend-cursor" style={{ left: x(at) + '%' }} />
          {values.map(
            (v, i) =>
              v != null && (
                <i
                  key={i}
                  class="trend-dot"
                  data-active={at === i}
                  style={{ left: x(i) + '%', top: y(v) + '%' }}
                />
              ),
          )}
          <input
            class="trend-control"
            type="range"
            aria-label="选择回合"
            min={0}
            max={last}
            value={at}
            aria-valuetext={aria}
            onInput={(e) => select(+e.currentTarget.value)}
          />
        </div>
        <div class="trend-labels" aria-hidden="true">
          {rows.map((r, i) => (
            <span
              key={i}
              data-active={at === i}
              class={i === 0 || i === last ? 'edge' : ''}
              style={{ left: x(i) + '%' }}
            >
              {r.round}
            </span>
          ))}
        </div>
      </div>
      {field === 'leaks' ? (
        <Review key={row.round} row={row} rec={rec} jump={jump} />
      ) : (
        <div class="trend-detail">
          <span>
            <Coins />
            金币 <b>{row.gold ?? '—'}</b>
            <ArrowRight />
            <b>{row.balance ?? '—'}</b>
          </span>
          <span>
            <Users />
            末次上场 <b>{row.count}</b>
          </span>
        </div>
      )}
      <div class="trend-actions">
        <button onClick={() => jump(row.start)}>回合初</button>
        <button class="primary" onClick={() => jump(row.end)}>
          回合末
          <ArrowRight />
        </button>
      </div>
      <div class="trend-save">
        <button class="text" disabled={status === 'busy' || rec.revision == null} onClick={save}>
          <Download />
          导出战报
        </button>
        <span role="status">
          {status === 'busy' ? '正在保存…' : messages[status] || '仅含回合统计，不含备注'}
        </span>
      </div>
    </div>
  );
}
