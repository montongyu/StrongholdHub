import { useState, useEffect } from 'preact/hooks';
import { LoaderCircle } from 'lucide-preact';
import type { Comparison, Request } from '../../src/hub/simulation';
import type { Position } from '../../src/hub/state';
import './forecast.css';

const signed = (value: number) => (value > 0 ? '+' + value : value < 0 ? '−' + Math.abs(value) : '0');
const metrics = { summary: '总览', avgDmg: '伤害', avgHeal: '治疗', avgTaken: '承伤' } as const;
type Metric = keyof typeof metrics;
export function Forecast({
  request,
  multi,
  close,
  board,
  refine,
}: {
  request: Request;
  multi: boolean;
  close: () => void;
  board: Position['board'];
  refine?: (a: number, b: number) => void;
}) {
  const [original, toggle] = useState(false);
  const [metric, select] = useState<Metric>('summary');
  const [result, setResult] = useState<Comparison>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    setResult(undefined);
    window.hub
      .simulate(request)
      .then((r) => {
        if (active) setResult(r);
      })
      .catch(() => {
        if (active) setResult({ error: '无法连接本地推演引擎' });
      });
    return () => {
      active = false;
      window.hub.cancel();
    };
  }, [request, attempt]);
  if (!result)
    return (
      <div class="forecast-wait" role="status">
        <LoaderCircle />
        {request.optimize ? '正在比较可用站位' : '正在推演本轮战斗'}
        <button class="text" onClick={close}>
          取消
        </button>
      </div>
    );
  if ('error' in result)
    return (
      <div class="forecast-wait" role="alert">
        {result.error}
        <button class="text" onClick={() => retry(attempt + 1)}>
          重试
        </button>
      </div>
    );
  const { before, after, seeds, reason, layout } = result;
  const label = layout || request.manual ? '换位后' : '换人后';
  const pair = layout?.moved.map((id) => board.find((u) => u.id === id)!);
  const rows = new Map([...before.layerGains, ...(after?.layerGains ?? [])].map((b) => [b.id, b.name]));
  const notes = [...new Set([...before.assumptions, ...(after?.assumptions ?? [])])];
  const row = (title: string, a: number, b = 0, higher = false) => {
    const delta = Number((b - a).toFixed(2));
    return (
      <tr>
        <th scope="row">{title}</th>
        <td>{a}</td>
        {after && (
          <>
            <td>{b}</td>
            <td class={delta === 0 ? '' : delta > 0 === higher ? 'better' : 'worse'}>{signed(delta)}</td>
          </>
        )}
      </tr>
    );
  };
  const measure = multi ? 'meanLeaks' : 'meanLpr';
  const loss = Number(((after?.[measure] ?? before[measure]) - before[measure]).toFixed(2));
  const units = new Map([...before.unitStats, ...(after?.unitStats ?? [])].map((u) => [u.uid, u.name]));
  const stats =
    metric === 'summary'
      ? []
      : [...units]
          .map(([id, name]) => ({
            id,
            name,
            position:
              [...units.values()].filter((n) => n === name).length > 1
                ? (before.positions[id] ?? after?.positions[id])
                : undefined,
            a: before.unitStats.find((u) => u.uid === id)?.[metric],
            b: after?.unitStats.find((u) => u.uid === id)?.[metric],
          }))
          .sort((x, y) => Math.max(y.a ?? 0, y.b ?? 0) - Math.max(x.a ?? 0, x.b ?? 0));
  const max = Math.max(1, ...stats.flatMap((u) => [u.a ?? 0, u.b ?? 0]));
  const bar = (n?: number) => (
    <td style={{ '--share': ((n ?? 0) * 100) / max + '%' }}>{n?.toLocaleString('zh-CN') ?? '—'}</td>
  );
  return (
    <div class="forecast-results" aria-live="polite">
      {pair?.length === 2 && (
        <div class="swap-map">
          <div class="line move-title">
            <strong>
              {pair[0].n} ⇄ {pair[1].n}
            </strong>
            <button class="text original" onClick={() => toggle(!original)}>
              {original ? '看推荐' : '看原阵'}
            </button>
          </div>
          <div class="board mini" aria-label={original ? '原阵站位' : '推荐站位'}>
            {board.map((u) => {
              const index = pair.indexOf(u),
                dest = index >= 0 && !original ? pair[1 - index] : u;
              const info = u.n + ' · ' + (7 - dest.x) + '行' + (dest.y - 1) + '列';
              return (
                <img
                  key={u.id}
                  class={index >= 0 ? 'moved' : ''}
                  title={info}
                  alt={info}
                  src={'../../../assets/operator-avatars/' + encodeURIComponent(u.av) + '.png'}
                  style={{ left: ((dest.y - 1.5) * 100) / 9 + '%', top: (6.5 - dest.x) * 20 + '%' }}
                />
              );
            })}
          </div>
          <div class="destinations">
            {pair.map((u) => (
              <span>
                {u.n} · {(original ? before : after)?.positions[u.id]}
              </span>
            ))}
          </div>
          {refine && (
            <button class="text refine" onClick={() => refine(pair[0].id, pair[1].id)}>
              微调推荐站位
            </button>
          )}
        </div>
      )}
      <div class="forecast-stats">
        <div class={'forecast-lead ' + (loss === 0 ? '' : loss > 0 ? 'worse' : 'better')}>
          {layout && !after ? (
            '建议保留原阵'
          ) : layout?.layersOnly ? (
            '守线持平，叠层提升'
          ) : after ? (
            loss === 0 ? (
              multi ? (
                '预计漏怪相同'
              ) : (
                '预计扣血相同'
              )
            ) : (
              <>
                {label}平均{loss > 0 ? '多' : '少'}
                {multi ? '漏' : '扣'} <b>{Math.abs(loss)}</b> {multi ? '只' : '血'}
              </>
            )
          ) : (
            <>
              原阵平均{multi ? '漏' : '扣'} <b>{before[measure]}</b> {multi ? '只' : '血'}
            </>
          )}
        </div>
        {reason && <p>{reason}，仅显示原阵。</p>}
        <div class="segments" role="group" aria-label="推演指标">
          {(Object.keys(metrics) as Metric[]).map((k) => (
            <button aria-pressed={metric === k} onClick={() => select(k)}>
              {metrics[k]}
            </button>
          ))}
        </div>
        {metric === 'summary' ? (
          <table aria-label="战前推演结果">
            <thead>
              <tr>
                <th scope="col">{multi ? '协防前' : '本轮预测'}</th>
                <th scope="col">原阵</th>
                {after && (
                  <>
                    <th scope="col">{label}</th>
                    <th scope="col">变化</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {row('平均漏怪', before.meanLeaks, after?.meanLeaks)}
              {row('平均扣血', before.meanLpr, after?.meanLpr)}
              {row(
                '无漏次数',
                Math.round(before.clearProb * seeds),
                Math.round((after?.clearProb ?? 0) * seeds),
                true,
              )}
            </tbody>
            {rows.size > 0 && (
              <tbody>
                <tr>
                  <th colSpan={after ? 4 : 2} scope="rowgroup">
                    平均新增层数
                  </th>
                </tr>
                {[...rows].map(([id, name]) =>
                  row(
                    name,
                    before.layerGains.find((b) => b.id === id)?.avgLayers ?? 0,
                    after?.layerGains.find((b) => b.id === id)?.avgLayers ?? 0,
                    true,
                  ),
                )}
              </tbody>
            )}
          </table>
        ) : (
          <table class="unit-metrics" key={metric} aria-label={'干员平均' + metrics[metric]}>
            <thead>
              <tr>
                <th scope="col">平均{metrics[metric]}</th>
                <th scope="col">原阵</th>
                {after && <th scope="col">{label}</th>}
              </tr>
            </thead>
            <tbody>
              {stats.map((u) => (
                <tr key={u.id}>
                  <th scope="row">
                    {u.name}
                    {u.position && <span>{u.position}</span>}
                  </th>
                  {bar(u.a)}
                  {after && bar(u.b)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <details>
          <summary>
            {layout
              ? '已比较 ' + layout.checked + ' 组换位 · 每组 ' + seeds + ' 次'
              : (after ? '各推演 ' + seeds + ' 次' : '共推演 ' + seeds + ' 次') + ' · 计算条件'}
          </summary>
          <p>
            漏怪范围为原阵 {before.minLeaks}～{before.maxLeaks} 只
            {after && (
              <>
                ，{label} {after.minLeaks}～{after.maxLeaks} 只
              </>
            )}
            。扣血按每次最多 10 点估算，未计协防。
            {layout || request.manual
              ? '只比较已占用格，保持各自朝向。锁定、精锐、带装备、替补及带召唤物的干员不移动。'
              : after && '两组使用相同的随机种子，换入干员沿用原格与朝向。'}
          </p>
          {notes.map((n) => (
            <p>{n}</p>
          ))}
        </details>
      </div>
    </div>
  );
}
