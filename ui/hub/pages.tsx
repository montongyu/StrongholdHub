import { useState, useContext } from 'preact/hooks';
import { browseRow } from './motion';
import { createContext } from 'preact';
import { KeepAction } from './quick-keep';
import { keepKey } from '../../src/hub/cycle';
import type { Market } from '../../src/hub/market-catalog';
import {
  Briefcase, FlaskConical, Orbit, Grid3x3,
  Ban,
  PhoneCall,
  BookOpen,
  Route,
  Layers3,
  Scan,
  ShieldCheck,
  ChartNoAxesColumn,
  Calculator,
  Wallet,
  ContactRound,
  Repeat2,
  RefreshCw,
  Cpu,
  LayoutGrid,
  ArrowRight,
  Search,
  X,
  CircleHelp,
  Check,
  Crown,
  ChevronRight,
} from 'lucide-preact';
import type { Analysis } from '../../src/hub/analysis';
import type { Position } from '../../src/hub/state';
import { checkSkillfulAura } from '../overlay/skillful-aura';
import './pages.css';
import { Tier } from './tier';
import { Dps, type DpsTarget } from './dps';

export const pages = [
  ['阵容建议', LayoutGrid],
  ['Ban 位检测', Ban],
  ['招募组合', PhoneCall],
  ['波次敌情', Route],
  ['盟约叠层', Layers3],
  ['灵巧覆盖', Scan],
  ['协防记录', ShieldCheck],
  ['Boss 伤害', ChartNoAxesColumn],
  ['DPS 计算器', Calculator],
  ['商店规划', Wallet],
  ['助战档案', ContactRound],
  ['倒转预览', Repeat2],
  ['AI 代打', Cpu],
  ['自动倒转', RefreshCw],
  ['卫戍百科', BookOpen],
  ['全部工具', Briefcase],
  ['装备实验室', FlaskConical],
  ['转职球规划', Orbit],
  ['阵容编辑器', Grid3x3],
] as const;
type Group = Analysis['groups'][number];
type Unit = { name: string; av: string; tier: number; keepBonds?: string[] };
type Links = {
  market?: Market | null;
  version?: string;
  plan: (id: number) => void;
  calculate: (op: DpsTarget) => void;
};
const PoolLinks = createContext<Links | null>(null);
function RecruitActions({ op, confirmed }: { op: Unit; confirmed: boolean }) {
  const links = useContext(PoolLinks);
  if (!links) return null;
  const card =
    confirmed &&
    links.market?.cards.find(
      (c) => !c.personal && !c.substitute && c.av === op.av && c.name === op.name && c.tier === op.tier,
    );
  return (
    <div class="recruit-actions">
      {card && links.version && (
        <KeepAction
          key={links.version + ':' + card.id}
          version={links.version}
          product={keepKey('char', card.id)}
          name={op.name}
        />
      )}
      {card && (
        <button class="plan-recruit" onClick={() => links.plan(card.id)}>
          <Wallet />
          商店规划
        </button>
      )}
      <button class="calc-recruit" onClick={() => links.calculate({ av: op.av, name: op.name })}>
        <Calculator />
        DPS
      </button>
    </div>
  );
}
const format = (n: number) => n.toLocaleString('zh-CN', { maximumFractionDigits: 0 });
function Icon({
  name,
  id,
  kind = 'operator',
  tier,
}: {
  name: string;
  id: string;
  kind?: 'operator' | 'covenant' | 'enemy';
  tier?: number;
}) {
  const [broken, fail] = useState('');
  const src =
    '../../../assets/' +
    (kind === 'operator' ? 'operator-avatars' : kind + '-icons') +
    '/' +
    encodeURIComponent(id) +
    '.png';
  return (
    <span class={'portrait ' + kind}>
      {!id || broken === src ? name.slice(0, 1) : <img alt="" src={src} onError={() => fail(src)} />}
      <Tier value={tier} />
    </span>
  );
}
function Blank({ text }: { text: string }) {
  return (
    <div class="no-data" role="status">
      <CircleHelp />
      {text}
    </div>
  );
}
function Segments({
  names,
  value,
  pick,
  label,
}: {
  names: string[];
  value: number;
  pick: (index: number) => void;
  label: string;
}) {
  return (
    <div
      class="segments"
      role="group"
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const next = (value + (e.key === 'ArrowLeft' ? -1 : 1) + names.length) % names.length;
        e.currentTarget.querySelectorAll('button')[next].focus();
        pick(next);
      }}
    >
      {names.map((n, i) => (
        <button key={i} aria-pressed={i === value} onClick={() => pick(i)}>
          {n}
        </button>
      ))}
    </div>
  );
}
function Roster({
  list,
  available,
  query,
  confirmed = false,
}: {
  list: Unit[];
  available?: boolean;
  query: string;
  confirmed?: boolean;
}) {
  const [selected, pick] = useState('');
  const tiers = [...new Set(list.map((u) => u.tier))].sort((a, b) => a - b);
  return (
    <section class={'roster' + (available ? ' retained' : '')}>
      <h2>{available ? '仍可招募' : '已移出卡池'}<span>{list.length}</span></h2>
      {tiers.length ? (
        tiers.map((tier) => {
          const people = list.filter((u) => u.tier === tier);
          const current = people.find((u) => u.name === selected);
          return (
            <div class="tier-line" key={tier}>
              <Tier value={tier} />
              <div class="people">
                {people.map((u) => {
                  const face = (
                    <>
                      <Icon name={u.name} id={u.av} />
                      {query && u.name.toLowerCase().includes(query) ? (
                        <mark>{u.name}</mark>
                      ) : (
                        <span>{u.name}</span>
                      )}
                    </>
                  );
                  return available ? (
                    <button
                      key={u.name}
                      class="person"
                      aria-expanded={u === current}
                      onClick={() => pick(u === current ? '' : u.name)}
                    >
                      {face}
                      <ChevronRight />
                    </button>
                  ) : (
                    <div class="person" key={u.name}>
                      {face}
                    </div>
                  );
                })}
              </div>
              {current && (
                <div class="retention change-view">
                  <div role="status">
                    {current.keepBonds?.length
                      ? current.name + ' · ' + current.keepBonds.join(' / ')
                      : (confirmed ? '本局保留 · ' : '预选保留 · ') + current.name}
                  </div>
                  <RecruitActions op={current} confirmed={confirmed} />
                </div>
              )}
            </div>
          );
        })
      ) : (
        <p>{available ? '没有剩余干员。' : '全部保留。'}</p>
      )}
    </section>
  );
}
function PoolSearch({ value, change, label }: { value: string; change: (s: string) => void; label: string }) {
  return (
    <div class="filter">
      <Search />
      <input type="search" placeholder={label} aria-label={label} value={value}
        onInput={(e) => change(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (value && e.key === 'Escape' && !e.isComposing) {
            e.preventDefault();
            e.stopPropagation();
            change('');
          }
        }} />
      {value && <button aria-label="清空搜索" onClick={(e) => {
        e.currentTarget.parentElement?.querySelector('input')?.focus();
        change('');
      }}><X /></button>}
    </div>
  );
}
function Bans({ group, initial }: { group: Group; initial?: string }) {
  const [chosen, select] = useState(initial ?? ''),
    [query, setQuery] = useState('');
  const filtered = group.bonds.filter((b) =>
    [b.name, ...b.survivors.map((x) => x.name), ...b.banned.map((x) => x.name)].some((n) =>
      n.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  const b = filtered.find((x) => x.id === chosen) ?? filtered[0];
  return (
    <div class="ban-layout">
      <div class="ban-list">
        <PoolSearch value={query} change={setQuery} label="搜索盟约或干员" />
        {[true, false].map(
          (core) =>
            filtered.some((x) => x.isCore === core) && (
              <div key={String(core)}>
                <h3>
                  {core ? '核心盟约' : '特质盟约'}
                  <span>剩余 / 总数</span>
                </h3>
                <div class="choices" data-scroll-pane onKeyDown={(e) => {
                  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return browseRow(e);
                  const buttons = Array.from(e.currentTarget.querySelectorAll('button'));
                  const i = buttons.indexOf(e.target as HTMLButtonElement);
                  if (i < 0) return;
                  e.preventDefault();
                  const next = buttons[(i + (e.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length];
                  next.focus();
                  next.click();
                }}>
                  {filtered
                    .filter((x) => x.isCore === core)
                    .map((x) => (
                      <button
                        key={x.id}
                        title={x.name + ' · 剩余 ' + x.survivors.length + ' / ' + x.total}
                        aria-pressed={b === x}
                        onClick={() => select(x.id)}
                      >
                        <Icon kind="covenant" id={x.id} name={x.name} />
                        <b>{x.name}</b>
                        <span>
                          {x.survivors.length} / {x.total}
                        </span>
                      </button>
                    ))}
                </div>
              </div>
            ),
        )}
      </div>
      {b ? (
        <div class="ban-detail change-view" key={group.label + b.id}>
          <div class="bond-heading">
            <Icon kind="covenant" id={b.id} name={b.name} />
            <div>
              <h2>{b.name}</h2>
            </div>
            <span>{b.isCore ? '核心盟约' : '特质盟约'} · {b.total} 人</span>
          </div>
          <div class="pool-rosters">
            <Roster
              list={b.survivors}
              available
              confirmed={group.confirmed}
              query={query.trim().toLowerCase()}
            />
            <Roster list={b.banned} query={query.trim().toLowerCase()} />
          </div>
        </div>
      ) : (
        <Blank text="没有匹配的盟约或干员。" />
      )}
    </div>
  );
}
function Combos({ group, term }: { group: Group; term?: number | null }) {
  const [mode, set] = useState(0),
    [levelChoice, filter] = useState(0),
    [query, search] = useState(''),
    [expanded, show] = useState<Group['phone'][number]>();
  const q = query.trim().toLowerCase();
  const all = mode ? group.pager : group.phone;
  const level = levelChoice === -1 ? term ?? 0 : levelChoice;
  const candidates = all.filter(x => [x.carrier, x.target, x.firstBondName].some(s => s.toLowerCase().includes(q)));
  const matches = candidates.filter(x => !level || x.shops.includes(level));
  const alternatives = [...new Set(candidates.flatMap(x => x.shops))].sort((a,b) => a-b);
  return (
    <>
      <div class="page-controls combo-controls">
        <Segments label="招募道具" names={['电话机', '寻呼模块']} value={mode} pick={set} />
        <PoolSearch label="搜索携带者、目标或盟约" value={query} change={search} />
        <select aria-label="商店等级" value={level} onChange={(e) => filter(+e.currentTarget.value)}>
          <option value={0}>全部等级</option>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <option value={n}>
              {n} 本{n === term ? ' · 当前' : ''}
            </option>
          ))}
        </select>
      </div>
      <div class="combo-caption">
        <h2>确定组合 <span>{matches.length}</span></h2>
        {term != null && term >= 1 && term <= 6 &&
          <button aria-pressed={term === level} onClick={() => filter(level === term ? 0 : -1)}>
            {term === level && <Check />}当前 {term} 本
          </button>}
      </div>
      <div key={mode + '-' + level} class="combo-grid change-view">
        {matches.length ? (
          matches.map((c) => (
            <div class="recruit-pair" key={[c.carrierAv, c.firstBondId, c.targetAv, c.shops].join('/')}>
              <button class="combo record-row" aria-expanded={expanded === c}
                onClick={() => show(expanded === c ? undefined : c)}>
                <span class="person">
                  <Icon name={c.carrier} id={c.carrierAv} tier={c.carrierTier} />
                  <span><b>{c.carrier}</b><span class="pair-bond">{c.firstBondName}</span></span>
                </span>
                <ArrowRight aria-label="招募" />
                <span class="person">
                  <Icon name={c.target} id={c.targetAv} tier={c.targetTier} />
                  <span><b>{c.target}</b>{c.isSelf && <span class="pair-bond">自印</span>}</span>
                </span>
                <strong>{c.shops.join('、')} 本</strong>
                <ChevronRight class="pair-more" />
              </button>
              {expanded === c && (
                <div class="retention change-view">
                  <b>{c.target}</b>
                  <RecruitActions confirmed={group.confirmed}
                    op={{name:c.target, av:c.targetAv, tier:c.targetTier}} />
                </div>
              )}
            </div>
          ))
        ) : (
          <>
            <Blank text={alternatives.length ? level + ' 本没有确定组合，可切换到以下等级' : '当前筛选下没有确定组合。'} />
            {!!alternatives.length &&
              <div class="combo-levels" role="group" aria-label="有确定组合的商店等级" onKeyDown={browseRow}>
                {alternatives.map(n => <button key={n} onClick={() => filter(n)}>{n} 本</button>)}
              </div>}
          </>
        )}
      </div>
    </>
  );
}
function Pool({
  data,
  term,
  combos,
  initial,
}: {
  data: Analysis;
  term?: number | null;
  combos: boolean;
  initial?: string;
}) {
  const [choice, set] = useState(0);
  const g = data.groups[choice] ?? data.groups[0];
  if (!g) return <Blank text="没有收到赛前或开局的 Ban 位数据。请在匹配前开启监听，或选择包含开局的回放。" />;
  return (
    <>
      <div class="page-controls">
        <p class={g.confirmed ? 'confirmed' : ''}>
          {g.confirmed ? (
            <>
              <Check />
              开局已确认
            </>
          ) : (
            '赛前候选 · 以开局结果为准'
          )}{' '}
          · {g.bonds.length} 个盟约
        </p>
        {data.groups.length > 1 && (
          <Segments
            label="Ban 位分组"
            names={data.groups.map((x) => (x.confirmed ? '本局' : x.label + '预选'))}
            value={data.groups.indexOf(g)}
            pick={set}
          />
        )}
      </div>
      {combos ? <Combos group={g} term={term} /> : <Bans group={g} initial={initial} />}
    </>
  );
}
function Waves({ v, data }: { v: Position; data: Analysis }) {
  const [pick, select] = useState(0);
  const r = pick || v.round,
    plan = data.waves.find((w) => w.round === r);
  const wave = v.wave?.round === r ? v.wave : plan;
  const peak = Math.max(1, ...data.waves.map((w) => w.total));
  const preview = (n: number) => select(n === v.round ? 0 : n);
  return (
    <>
      {!!data.waves.length && (
        <section class="tactic-panel wave-chart">
          <div class="planning-heading">
            <h2>计划出怪数</h2>
            <button class="text" disabled={r === v.round} onClick={() => select(0)}>
              {r === v.round ? '当前' : '回到'}第 {v.round} 回合
            </button>
          </div>
          <div class="rounds" role="group" aria-label="预览各回合敌情" onKeyDown={browseRow}>
            {data.waves.map((w) => {
              const kind = w.boss?.name || w.enemyTypeName || '敌情';
              const desc = '第 ' + w.round + ' 回合 · ' + kind + ' · ' + w.total + ' 只';
              return (
                <button
                  key={w.round}
                  aria-pressed={r === w.round}
                  aria-current={w.round === v.round ? 'step' : undefined}
                  title={desc}
                  aria-label={desc}
                  onClick={() => preview(w.round)}
                >
                  <span class="wave-count">
                    {w.boss && <Crown />}
                    {w.total}
                  </span>
                  <span class="wave-bar">
                    <i style={{ height: (w.total * 100) / peak + '%' }} />
                  </span>
                  <b>R{w.round}</b>
                </button>
              );
            })}
          </div>
        </section>
      )}
      <div class="wave-columns">
        {wave ? (
          <div class="wave-list change-view" key={r} aria-live="polite">
            <h2>
              第 {r} 回合 ·{' '}
              {wave.boss?.name || plan?.boss?.name || wave.enemyTypeName || plan?.enemyTypeName || '本波敌人'}
              <span class="figure">
                {wave.scope === 'team' ? '全队 ' : ''}共 {wave.total} 只
              </span>
            </h2>
            {wave.enemies.map((e) => (
              <div class="record-row">
                <Icon name={e.name} id={e.id} kind="enemy" />
                <div class="enemy-share">
                  <b>{e.name}</b>
                  <div class="bar" aria-hidden="true">
                    <i style={{ width: (100 * e.count) / Math.max(wave.total, 1) + '%' }} />
                  </div>
                </div>
                <strong>× {e.count}</strong>
              </div>
            ))}
            {r === v.round &&
              v.extras.map((e) => (
                <div class="record-row">
                  <Icon name={e.name} id={e.id} kind="enemy" />
                  <b>{e.name}</b>
                  <span class="figure">{e.kind === 'duck' ? '神秘顾客' : '悬赏'}</span>
                  <strong>× {e.count}</strong>
                </div>
              ))}
          </div>
        ) : (
          <Blank text="尚未同步本波敌情。" />
        )}
        {!!v.quota?.types.length && (
          <section class="wave-quota">
            <h2>
              出怪额度
              <span class="figure">
                截至第 {v.round} 回合{!v.quota.fromStart ? ' · 部分记录' : ''}
              </span>
            </h2>
            {v.quota.types.map((t) => (
              <div class="quota-row" key={t.name}>
                <div class="planning-heading">
                  <b>{t.name}</b>
                  <strong>
                    {t.used}
                    {t.max != null ? ' / ' + t.max : ' 次'}
                  </strong>
                </div>
                {t.max != null && t.max > 0 && (
                  <progress aria-label={t.name + '已用额度'} value={t.used} max={t.max} />
                )}
                <div class="quota-rounds" onKeyDown={browseRow}>
                  {t.rounds.length ? (
                    t.rounds.map((n) => (
                      <button
                        key={n}
                        aria-label={'预览第 ' + n + ' 回合' + t.name}
                        aria-pressed={n === r}
                        disabled={n !== v.round && !data.waves.some((w) => w.round === n)}
                        onClick={() => preview(n)}
                      >
                        R{n}
                      </button>
                    ))
                  ) : (
                    <span>尚未出现</span>
                  )}
                </div>
              </div>
            ))}
          </section>
        )}
      </div>
    </>
  );
}
function Layers({ v }: { v: Position }) {
  const [filter, select] = useState(0);
  const prediction = v.phase === 'prep' ? v.predicted : null;
  const ids = new Map(v.covenants.map((b) => [b.id, b.name]));
  for (const x of [...(prediction?.prepEnd ?? []), ...(prediction?.prepStart ?? [])])
    ids.set(x.bondId, x.name);
  const all = Array.from(ids, ([id, name]) => {
    const b = v.covenants.find((c) => c.id === id);
    const gain = v.gains.find((g) => g.bondId === id);
    const end = prediction?.prepEnd.find((x) => x.bondId === id);
    const start = prediction?.prepStart.find((x) => x.bondId === id);
    const growing = !!(end || start || (gain && gain.roundDelta > 0));
    return { id, name, b, gain, end, start, growing };
  }).filter(({ b, growing }) => b?.active || b?.count || b?.stackCount || growing);
  const active = all.filter((row) => row.b?.active);
  const gains = all.filter((row) => row.growing);
  const rows = [all, active, gains][filter].sort(
    (a, b) =>
      Number(b.growing) - Number(a.growing) ||
      Number(!!b.b?.active) - Number(!!a.b?.active) ||
      Number(!!b.b?.stack) - Number(!!a.b?.stack),
  );
  const avatar = (name: string) =>
    v.board.find((u) => u.n === name)?.av ?? v.bench.find((u) => u.n === name)?.av;
  return (
    <>
      <div class="layer-filter">
        <Segments
          names={['全部 ' + all.length, '已激活 ' + active.length, '有增量 ' + gains.length]}
          value={filter}
          pick={select}
          label="筛选盟约"
        />
      </div>
      <div class="layer-grid" key={filter}>
        {rows.map(({ id, name, b, gain, end, start }) => {
          const next = b?.tiers.find((t) => t > b.count);
          const total = next ?? b?.tiers.at(-1) ?? 0;
          const sources = [
            ...new Set(
              [...(end?.sources ?? []), ...(start?.sources ?? []), ...(gain?.sources ?? [])].map(
                (s) => s.name,
              ),
            ),
          ];
          const people = sources.length ? sources : (b?.members ?? []);
          return (
            <details class="layer-record" key={id} data-active={!!b?.active}>
              <summary>
                <span class="layer-title">
                  <Icon kind="covenant" name={name} id={id} />
                  <b>{name}</b>
                  <strong>
                    {b?.stackCount != null ? (
                      <>
                        {b.stackCount} <span>层</span>
                      </>
                    ) : b?.stack ? (
                      '待同步'
                    ) : null}
                  </strong>
                  <ChevronRight />
                </span>
                {b && (
                  <span class="layer-level">
                    <span>{b.count} 人</span>
                    <span class="layer-meter" aria-hidden="true">
                      {Array.from({ length: total }, (_, i) => (
                        <i class={i < b.count ? 'filled' : ''} />
                      ))}
                    </span>
                    <span>{b.tier ? b.tier + ' 档' : '未激活'}</span>
                  </span>
                )}
                <span class="layer-people">
                  {people.slice(0, 5).map((n) => (
                    <span title={n} key={n}>
                      <Icon name={n} id={avatar(n) ?? ''} />
                      <span class="sr">{n}</span>
                    </span>
                  ))}
                  {people.length > 5 && <span>+{people.length - 5}</span>}
                  {b && next && <span class="layer-next">还差 {next - b.count} 人</span>}
                </span>
                {(end || start) && (
                  <span class="layer-forecast">
                    <span>预计</span>
                    <span>
                      休整结束 <b>{end ? '+' + end.layers : '—'}</b>
                    </span>
                    <span>
                      下轮开始 <b>{start ? '+' + start.layers : '—'}</b>
                    </span>
                  </span>
                )}
                {!!gain?.roundDelta && (
                  <span class="layer-change">
                    本轮 {gain.roundDelta > 0 ? '+' : ''}
                    {gain.roundDelta} 层
                  </span>
                )}
              </summary>
              <div class="layer-more change-view">
                {b && (
                  <div>
                    <b>成员</b>
                    {b.members.join('、') || '待同步'}
                  </div>
                )}
                {gain && (
                  <div>
                    <b>
                      {gain.roundDelta < 0 ? '本轮减少' : '本轮增加'} {Math.abs(gain.roundDelta)} 层
                    </b>
                    {gain.sources.map((s) => s.name + ' +' + s.stacks).join('、')}
                  </div>
                )}
                {[end, start].map(
                  (x, i) =>
                    x && (
                      <div>
                        <b>{i ? '下轮开始' : '休整结束'}</b>
                        {[...x.sources.map((s) => s.name + ' +' + s.layers), ...(x.randomSources ?? [])].join(
                          '、',
                        ) || '随机来源'}
                      </div>
                    ),
                )}
                {b && (
                  <div>
                    <b>激活人数</b>
                    {b.tiers.join(' / ')}
                  </div>
                )}
              </div>
            </details>
          );
        })}
      </div>
      {!rows.length && <Blank text={filter ? '没有符合条件的盟约' : '当前没有可显示的盟约'} />}
    </>
  );
}
function Coverage({ v }: { v: Position }) {
  const a = v.mySeat && v.modeId && v.phase === 'prep' ? checkSkillfulAura(v) : null;
  const missed = a?.missed ?? [];
  return (
    <div class="tactic-split coverage-view">
      <section class="tactic-panel">
        <h2>
          灵巧光环
          <span class="figure">
            {a?.active
              ? (a.stacks ?? '未知') +
                ' 层 · ' +
                (a.wide ? '含对角格' : a.stacks == null ? '仅标出确定覆盖' : '十字覆盖')
              : '未确认激活'}
          </span>
        </h2>
        <div class="aura">
          {Array.from({ length: 36 }, (_, i) => {
            const x = 5 - Math.floor(i / 9),
              y = 2 + (i % 9),
              u = v.board.find((u) => u.x === x && u.y === y);
            const hit = a?.covered.some((p) => p.row === x && p.col === y),
              miss = missed.some((p) => p.row === x && p.col === y);
            const desc =
              6 - x + ' 行 ' + (y - 1) + ' 列 ' + (u?.n ?? '') + (hit ? ' 已覆盖' : miss ? ' 未覆盖' : '');
            return (
              <div class={hit ? 'hit' : miss ? 'miss' : ''} role="img" title={desc} aria-label={desc}>
                {u && <Icon name={u.n} id={u.av || ''} tier={u.lv} />}
                {hit && <Check />}
                {miss && <b>!</b>}
              </div>
            );
          })}
        </div>
      </section>
      <section class="tactic-panel">
        {a?.active ? (
          <>
            <h2>
              未覆盖的干员<span class="figure">{missed.length} 人</span>
            </h2>
            {!missed.length && <p>{a.stacks == null ? '暂无确认漏覆盖的干员' : '已全部覆盖'}</p>}
            {missed.map((m) => (
              <div class="record-row">
                {m.name}
                <strong>
                  第 {6 - m.row} 行 · 第 {m.col - 1} 列
                </strong>
              </div>
            ))}
            <details class="explanation">
              <summary>覆盖规则</summary>勾号表示确定覆盖。层数未同步时，对角格暂不计入漏覆盖。
            </details>
          </>
        ) : (
          <>
            <h2>光环状态</h2>
            <p>
              {a
                ? '当前灵巧已有 ' + a.stacks + ' 层，但未激活。'
                : '仅在本机休整期且模式支持、灵巧生效时显示覆盖。'}
            </p>
          </>
        )}
      </section>
    </div>
  );
}
function Reports({ data, boss }: { data: Analysis; boss: boolean }) {
  const [pick, set] = useState(0);
  const [seat, setSeat] = useState(0);
  const rows = boss ? data.damage : data.assists;
  const round = rows.find((x) => x.round === pick)?.round ?? rows.at(-1)?.round;
  const a = data.assists.find((x) => x.round === round),
    d = data.damage.find((x) => x.round === round);
  const seats = [...new Set(d?.operators.map((u) => u.seat).filter((n): n is number => !!n))].sort();
  const focused = seats.length > 1 && seats.includes(seat) ? seat : 0;
  const contributions = d?.operators.filter((u) => !focused || u.seat === focused) ?? [];
  if (!rows.length)
    return <Blank text={boss ? '尚未收到 Boss 战伤害记录。' : '本局暂无协防记录，可选择联合对局查看。'} />;
  return (
    <>
      <div class="rounds" onKeyDown={browseRow} role="group" aria-label="记录回合">
        {rows.map((x) => (
          <button
            aria-pressed={x.round === round}
            onClick={() => {
              set(x.round);
              setSeat(0);
            }}
          >
            R{x.round}
          </button>
        ))}
      </div>
      {boss && d ? (
        <div key={round} class="change-view tactic-split damage-view">
          <section class="tactic-panel">
            <h2>
              第 {round} 回合
              <span class="figure">
                {d.partial
                  ? '部分记录'
                  : d.defeated == null
                    ? '结算未确认'
                    : d.defeated
                      ? '已击败'
                      : '未击败'}
              </span>
            </h2>
            <details class="explanation">
              <summary>统计口径</summary>按已记录的 Boss 伤害排序，可能含溢出伤害。里程碑仅表示伤害下限。
            </details>
            {d.players
              .filter((p) => p.damage != null)
              .map((p) => (
                <div class="record-row">
                  {p.seat}P 合计
                  <strong>
                    {p.source === 'milestone' ? '≥ ' : ''}
                    {p.damage != null ? format(p.damage) : '待同步'}
                  </strong>
                </div>
              ))}
          </section>
          <section class="tactic-panel">
            <h2>
              干员贡献
              {seats.length > 1 && (
                <select
                  aria-label="按座位查看干员贡献"
                  value={focused}
                  onChange={(e) => setSeat(+e.currentTarget.value)}
                >
                  <option value={0}>全部座位</option>
                  {seats.map((n) => (
                    <option key={n} value={n}>
                      {n}P
                    </option>
                  ))}
                </select>
              )}
            </h2>
            {!contributions.length && <p>暂无干员伤害明细</p>}
            {contributions.map((u) => (
              <div class="record-row">
                <Icon name={u.name} id={u.avatar} tier={u.tier} />
                <div class="damage-name">
                  <b>{u.name}</b> <span class="figure">{u.seat ? u.seat + 'P' : ''}</span>
                  <div class="bar">
                    <i style={{ width: (100 * u.damage) / Math.max(1, contributions[0].damage) + '%' }} />
                  </div>
                </div>
                <strong>{format(u.damage)}</strong>
              </div>
            ))}
          </section>
        </div>
      ) : (
        a && (
          <div class="change-view tactic-split" key={round}>
            <section class="tactic-panel">
              <h2>
                第 {round} 回合
                <span class="figure">
                  {{ live: '进行中', settled: '已结算', timeout: '超时推算', partial: '部分记录' }[a.status]}
                </span>
              </h2>
              <div class="assist-score">
                <b>漏出 {a.total}</b>
                <b>拦截 {a.caught}</b>
                <b>进门 {a.leaked}</b>
                {a.timeout > 0 && <b>超时 {a.timeout}</b>}
                {a.pending > 0 && <b>待确认 {a.pending}</b>}
              </div>
              <table>
                <thead>
                  <tr>
                    {['座位', '漏出', '被拦截', '超时', '进门'].map((n) => (
                      <th>{n}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {a.players.map((p) => (
                    <tr>
                      <th>{p.seat}P</th>
                      <td>{p.leaks}</td>
                      <td>{p.caught}</td>
                      <td>{p.timeoutLeaks}</td>
                      <td>{p.finalLeaks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section class="tactic-panel">
              <h2>协防顺序</h2>
              {a.defenders.map((p, i) => (
                <div class="record-row">
                  {i + 1}
                  <ChevronRight />
                  {p.seat}P<strong>拦截 {p.caught} 只</strong>
                </div>
              ))}
            </section>
          </div>
        )
      )}
    </>
  );
}
export function ToolPage({
  links,
  banTarget,
  dpsTarget,
  page,
  data,
  v,
  realtime,
  rounds,
  go,
}: {
  page: number;
  links: Links;
  banTarget?: string;
  dpsTarget?: DpsTarget;
  data?: Analysis | null;
  v?: Position | null;
  realtime: boolean;
  rounds: number[];
  go: (round: number) => void;
}) {
  const pool = page === 1 || page === 2;
  if (page === 8) return <Dps v={v} target={dpsTarget} />;
  return (
    <section class={'tool-page change-view' + (pool ? ' pool-page' : ' tactics')}>
      <div class="tool-title">
        <h1>{pages[page][0]}</h1>
        {!realtime && page >= 3 && page <= 5 && v ? (
          <select aria-label="查看回合" value={v.round} onChange={(e) => go(+e.currentTarget.value)}>
            {rounds.map((r) => (
              <option value={r}>第 {r} 回合</option>
            ))}
          </select>
        ) : !realtime && page > 5 ? (
          <span>整局回顾</span>
        ) : null}
      </div>
      {data && pool ? (
        <PoolLinks.Provider value={links}>
          <Pool
            initial={banTarget}
            data={data}
            term={v?.term}
            combos={page === 2}
            key={String(data.groups[0]?.confirmed)}
          />
        </PoolLinks.Provider>
      ) : !data || !v ? (
        <Blank text={realtime ? '等待对局数据同步。' : '请选择回放。'} />
      ) : page >= 6 ? (
        <Reports data={data} boss={page === 7} />
      ) : page === 3 ? (
        <Waves data={data} v={v} key={v.round} />
      ) : v.viewingSeat != null && v.mySeat !== v.viewingSeat ? (
        <Blank text="观战中，已暂停本机阵容分析。" />
      ) : page === 4 ? (
        <Layers v={v} />
      ) : (
        <Coverage v={v} />
      )}
    </section>
  );
}
