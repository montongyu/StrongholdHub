import { useEffect, useState, useRef } from 'preact/hooks';
import { Check, Search, Plus, Pin, PinOff, Undo2, Minus, X, ChevronRight, Bookmark } from 'lucide-preact';
import type { Market, SupportCatalog } from '../../src/hub/market-catalog';
import {
  editProfile,
  matchIds,
  readProfile,
  shortages,
  type Action,
  type Profile,
} from '../../src/hub/support';
import { Tier } from './tier';
import { Roll, browseRow, useRail } from './motion';
import './support.css';

const key = 'hub.support.V3_1_1.v1';
type RecordState = { catalog: SupportCatalog; saved: Profile; draft: Profile };
function load(catalog: SupportCatalog): RecordState {
  const saved = readProfile(localStorage.getItem(key), catalog);
  const pending = sessionStorage.getItem(key);
  return { catalog, saved, draft: pending ? readProfile(pending, catalog) : saved };
}
export function SupportPage({ market }: { market?: Market | null }) {
  const [data, set] = useState<RecordState>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    let active = true;
    window.hub
      .support()
      .then((c) => {
        if (active) set(load(c));
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, []);
  if (!data)
    return (
      <div class="empty" role="status">
        {failed ? '无法读取助战资料，原档案已保留' : '正在读取助战档案…'}
      </div>
    );
  return <Editor initial={data} market={market} />;
}
const tabs = ['干员库', '缺卡', '助战池'];
function Editor({ initial, market }: { initial: RecordState; market?: Market | null }) {
  const { catalog } = initial;
  const [saved, commit] = useState(initial.saved);
  const [draft, update] = useState(initial.draft);
  const [phase, feedback] = useState('');
  const [error, warn] = useState('');
  const [tab, change] = useState(0);
  const [query, search] = useState('');
  const [bond, group] = useState('');
  const [tier, setTier] = useState(0);
  const [scope, restrict] = useState(false);
  const [onlyGaps, gaps] = useState(false);
  const [eligible, limit] = useState(false);
  const rail = useRail<HTMLDivElement>(tier);
  const grid = useRef<HTMLDivElement>(null);
  const dirty = JSON.stringify(saved) !== JSON.stringify(draft);
  const ids = matchIds(market?.version === catalog.version ? market : null);
  const local = scope;
  const roster = catalog.roster.filter((o) => !local || ids?.has(o.av));
  const groups = shortages(roster, draft);
  const selected = groups.some((b) => b.name === bond) ? bond : '';
  const visible = roster.filter(
    (o) =>
      (tab === 0 || (tab === 1 ? draft.missing : draft.borrow).includes(o.av)) &&
      (!eligible || o.eligible) &&
      (!selected || o.traits.includes(selected)) &&
      (!tier || tier === o.tier) &&
      [o.name, ...o.traits].some((s) => s.toLowerCase().includes(query.trim().toLowerCase())),
  );
  const additions = visible.filter(
    (o) => o.eligible && draft.missing.includes(o.av) && !draft.borrow.includes(o.av),
  );
  const pending = roster.filter(
    (o) => o.eligible && draft.missing.includes(o.av) && !draft.borrow.includes(o.av),
  );
  const displayed = onlyGaps ? groups.filter((row) => row.unfilled > 0 || row.name === selected) : groups;
  const counts = [catalog.roster.length, draft.missing.length, draft.borrow.length];
  function reveal(item?: HTMLElement | null) {
    item?.focus({ preventScroll: true });
    item?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function moveFocus(e: KeyboardEvent & { currentTarget: HTMLDivElement }, selector: string) {
    if (
      !(e.target instanceof HTMLButtonElement) ||
      !e.target.matches(selector) ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.shiftKey ||
      !e.key.startsWith('Arrow')
    )
      return;
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(selector));
    const columns = getComputedStyle(e.currentTarget).gridTemplateColumns.split(' ').length;
    const step =
      e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' ? -columns : columns;
    let i = items.indexOf(e.target) + step;
    while (items[i]?.disabled) i += step;
    e.preventDefault();
    if (items[i]) reveal(items[i]);
    else if (e.key === 'ArrowUp' && selector === '.support-person')
      reveal(grid.current?.querySelector('input'));
  }
  function resetFilters() {
    search('');
    group('');
    setTier(0);
    limit(false);
  }
  function pickTab(index: number) {
    if (tab === index) return;
    change(index);
    warn('');
    resetFilters();
  }
  function edit(action: Action, targets: string[]) {
    const result = editProfile(draft, catalog, action, targets);
    if (typeof result === 'string') {
      warn(result);
      return;
    }
    try {
      sessionStorage.setItem(key, JSON.stringify(result));
      update(result);
      feedback('');
      warn('');
    } catch {
      warn('草稿写入失败，本次操作未生效');
    }
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(draft));
      commit(draft);
      feedback('已保存');
      warn('');
      sessionStorage.removeItem(key);
    } catch {
      warn('无法写入本地存储，请检查后重试');
    }
  }
  function revert() {
    try {
      sessionStorage.removeItem(key);
      update(saved);
      warn('');
      feedback('已还原');
    } catch {
      warn('无法清除草稿');
    }
  }
  function selectBond(name: string) {
    group(selected === name ? '' : name);
    search('');
    setTier(0);
    limit(false);
    warn('');
    grid.current?.scrollIntoView({
      block: 'nearest',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
  return (
    <section class="tool-page change-view support">
      <div class="tool-title">
        <h1>助战档案</h1>
        <div class="support-actions">
          {dirty && <span class="draft-status">未保存</span>}
          <button
            class={'text support-revert' + (phase === '已还原' ? ' finished' : '')}
            onClick={revert}
            disabled={!dirty}
            aria-live="polite"
          >
            {phase === '已还原' ? (
              <>
                <Check />
                已还原
              </>
            ) : (
              <>
                <Undo2 />
                还原
              </>
            )}
          </button>
          <button
            class={'support-save ' + (phase === '已保存' ? 'finished' : 'primary')}
            onClick={save}
            disabled={!dirty}
            aria-live="polite"
          >
            {phase === '已保存' ? (
              <>
                <Check />
                已保存
              </>
            ) : (
              <>
                <Bookmark />
                保存
              </>
            )}
          </button>
        </div>
      </div>
      <div
        class="support-tabs segments"
        role="group"
        aria-label="档案分区"
        onKeyDown={(e) => {
          if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
          e.preventDefault();
          const next = (tab + (e.key === 'ArrowRight' ? 1 : 2)) % 3;
          e.currentTarget.querySelectorAll('button')[next].focus();
          pickTab(next);
        }}
      >
        {tabs.map((label, i) => (
          <button aria-pressed={i === tab} onClick={() => pickTab(i)}>
            {label}
            <b>
              <Roll value={counts[i]} />
              {i === 2 && '/' + catalog.limit}
            </b>
          </button>
        ))}
      </div>
      <div class="support-body">
        <section class="support-library" ref={grid}>
          <div class="support-search">
            <label>
              <Search />
              <input
                type="search"
                placeholder="找干员或盟约"
                aria-label="搜索档案"
                value={query}
                onInput={(e) => search(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowDown' || e.isComposing) return;
                  const first = grid.current?.querySelector<HTMLButtonElement>('.support-person:enabled');
                  if (first) {
                    e.preventDefault();
                    reveal(first);
                  }
                }}
              />
            </label>
            <button
              aria-pressed={local}
              disabled={!ids && !local}
              title={ids ? '仅显示本局的常规干员' : '需要同版本的完整开局记录'}
              onClick={() => {
                restrict(!local);
                group('');
              }}
            >
              本局
            </button>
            {tab !== 2 && (
              <button aria-pressed={eligible} onClick={() => limit(!eligible)}>
                可助战
              </button>
            )}
          </div>
          <div class="market-tiers" onKeyDown={browseRow} role="group" aria-label="筛选阶数" ref={rail}>
            {[0, 1, 2, 3, 4, 5, 6].map((n) => (
              <button
                aria-pressed={tier === n}
                aria-label={n ? n + ' 阶' : '全部'}
                onClick={() => setTier(n)}
              >
                {n ? <Tier value={n} /> : '全部'}
              </button>
            ))}
          </div>
          <div class="support-heading">
            {selected ? (
              <button class="text" onClick={() => group('')}>
                {selected}
                <X />
              </button>
            ) : (
              <h2>{['点头像标记缺卡', '点头像加入助战', '点头像固定助战'][tab]}</h2>
            )}
            {tab === 1 && additions.length ? (
              <button
                class="text"
                onClick={() =>
                  edit(
                    'fill',
                    additions.map((o) => o.av),
                  )
                }
              >
                <Plus />
                补齐 {additions.length} 位
              </button>
            ) : tab === 2 &&
              draft.borrow.length > draft.pinned.length &&
              !query &&
              !tier &&
              !local &&
              !selected ? (
              <button class="text" onClick={() => edit('clear', [])}>
                移出未固定
              </button>
            ) : (
              <b>{visible.length} 名</b>
            )}
          </div>
          {error && (
            <div role="alert" class="support-alert">
              {error}
              <button aria-label="关闭提示" onClick={() => warn('')}>
                <X />
              </button>
            </div>
          )}
          <div
            class={'support-grid view-' + tab}
            onKeyDown={(e) => moveFocus(e, '.support-person')}
            data-scroll-pane
            key={[tab, tier, selected, local, eligible, query].join('|')}
          >
            {visible.map((o) => {
              const missing = draft.missing.includes(o.av),
                borrowed = draft.borrow.includes(o.av),
                pinned = draft.pinned.includes(o.av);
              const on = [missing, borrowed, pinned][tab];
              const action: Action = tab === 0 ? 'missing' : tab === 1 ? 'borrow' : 'pin';
              const label =
                tab === 0
                  ? missing
                    ? '恢复持有'
                    : '标记缺卡'
                  : tab === 1
                    ? borrowed
                      ? '移出助战'
                      : '加入助战'
                    : pinned
                      ? '取消固定'
                      : '固定助战';
              return (
                <div class="support-cell" key={o.av}>
                  <button
                    class="support-person"
                    aria-pressed={on}
                    aria-label={o.name + ' · ' + (tab === 1 && !o.eligible ? '不可助战' : label)}
                    disabled={tab === 1 && !o.eligible}
                    title={o.name + ' · ' + o.rarity + ' 星 · ' + o.traits.join(' / ')}
                    onClick={() => edit(action, [o.av])}
                  >
                    <span class="face">
                      <img
                        src={'../../../assets/operator-avatars/' + encodeURIComponent(o.av) + '.png'}
                        alt=""
                      />
                      <Tier value={o.tier} />
                      {(on || tab > 0) && (
                        <span class="support-mark">
                          {tab === 0 ? (
                            <Minus />
                          ) : tab === 1 ? (
                            on ? (
                              <Check />
                            ) : o.eligible ? (
                              <Plus />
                            ) : (
                              <X />
                            )
                          ) : on ? (
                            <Pin />
                          ) : (
                            <PinOff />
                          )}
                        </span>
                      )}
                    </span>
                    <span>{o.name}</span>
                  </button>
                  {tab === 2 && (
                    <button
                      class="remove-support"
                      aria-label={'移出' + o.name}
                      disabled={pinned}
                      onClick={() => edit('borrow', [o.av])}
                    >
                      移出
                    </button>
                  )}
                </div>
              );
            })}
            {!visible.length && (
              <div class="support-blank" role="status">
                {query || tier || selected || local || eligible ? (
                  <button
                    class="text"
                    onClick={() => {
                      resetFilters();
                      restrict(false);
                    }}
                  >
                    {local && !ids ? '等待本局资料，查看全部' : '没有匹配项，清除筛选'}
                  </button>
                ) : (
                  <button class="text" onClick={() => pickTab(tab === 2 && draft.missing.length ? 1 : 0)}>
                    {tab === 2 && draft.missing.length ? '从缺卡中添加助战' : '去干员库标记缺卡'}
                    <ChevronRight />
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
        <section class="support-bonds">
          <div class="support-queue">
            <div class="planning-heading">
              <h2>
                {local ? '本局待补' : '待补助战'}
                <span class="figure">{pending.length} 名</span>
              </h2>
              <button
                class="text"
                title="查看助战池"
                aria-label={'查看助战池，已固定 ' + draft.pinned.length + ' 名'}
                onClick={() => {
                  pickTab(2);
                  resetFilters();
                }}
              >
                已固定 {draft.pinned.length} <ChevronRight />
              </button>
            </div>
            {pending.length > 0 ? (
              <div
                class="pending-ops"
                data-scroll-pane
                role="group"
                aria-label="待补助战"
                onKeyDown={(e) => moveFocus(e, 'button')}
              >
                {pending.map((o) => (
                  <button
                    key={o.av}
                    title={'加入助战 · ' + o.name}
                    aria-label={'加入助战 · ' + o.name}
                    disabled={draft.borrow.length >= catalog.limit}
                    onClick={() => edit('borrow', [o.av])}
                  >
                    <span class="face">
                      <img
                        src={'../../../assets/operator-avatars/' + encodeURIComponent(o.av) + '.png'}
                        alt=""
                      />
                      <Plus />
                    </span>
                    {o.name}
                  </button>
                ))}
              </div>
            ) : (
              <p>{draft.missing.length ? '当前范围没有待补助战' : '标记缺卡后，可在这里直接加入助战。'}</p>
            )}
            {pending.length > 0 && draft.borrow.length >= catalog.limit && <p>助战池已满</p>}
          </div>
          <div class="support-heading">
            <h2>盟约缺口</h2>
            <button class="gap-filter" aria-pressed={onlyGaps} onClick={() => gaps(!onlyGaps)}>
              只看待补
            </button>
          </div>
          <div class="support-bond-list" data-scroll-pane>
            {!displayed.length && <p>没有待补的盟约</p>}
            {displayed.map((row) => (
              <button
                key={row.name}
                title={row.name + ' · 缺卡 ' + row.missing + ' 名 · 可补 ' + row.unfilled + ' 名'}
                aria-pressed={selected === row.name}
                onClick={() => selectBond(row.name)}
              >
                <span>{row.name}</span>
                <span class="support-meter" aria-hidden="true">
                  <i style={{ width: (100 * row.unfilled) / row.total + '%' }} />
                  <i style={{ width: (100 * (row.missing - row.unfilled)) / row.total + '%' }} />
                </span>
                <b class={row.unfilled ? 'outstanding' : ''}>
                  {row.unfilled ? '待补 ' + row.unfilled : row.missing ? '缺 ' + row.missing : '齐全'}
                </b>
              </button>
            ))}
          </div>
        </section>
      </div>
      <details>
        <summary>档案规则</summary>
        <p>
          默认全部持有，按实际情况标记缺卡。六星 III 至 VI
          阶干员可加入助战。固定后须先取消固定才能移出。待补只计可助战且尚未入池的缺卡。
        </p>
        <p>
          本局筛选仅使用 V3_1_1
          开局常规名单。草稿可在窗口内切换页面，点保存后才写入本机档案。不会同步游戏账号。
        </p>
      </details>
    </section>
  );
}
