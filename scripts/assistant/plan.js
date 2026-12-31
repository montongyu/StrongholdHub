// Keep the assistant's controls and their validation. Add a layout and shortcuts
// around them, including after the assistant redraws a list or the bench.
import { $, avatarUrl, state, renderDirty, enabledActionMap, toast } from './static/state.js';
import { quickAddOperator } from './static/targets.js';
import { renderPickerGrid } from './static/pickers.js';

const find = (selector) => document.querySelector(selector);
const all = (selector) => [...document.querySelectorAll(selector)];
function block(tag, className, markup = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.innerHTML = markup;
  return node;
}

const plans = {
  gold_99: ['99 金币', '五本起 · 炎可用', '诗怀雅'],
  stack_999: ['999 叠层', '五本起 · 可自动升本', '锏'],
  ban_yan_999: ['禁炎 999 层', '六本起 · 先叠远见', '逻各斯'],
};

function strategyCards() {
  for (const card of all('.strategy-card')) {
    const spec = plans[card.dataset.strategy];
    if (!spec || card.querySelector('img')) continue;
    const [title, detail, name] = spec;
    const meta = state.strategies.find((s) => s.id === card.dataset.strategy);
    card.title = meta.summary;
    card.setAttribute('aria-pressed', String(card.classList.contains('is-active')));
    card.querySelector('.strategy-card-name').textContent = title;
    card.querySelector('.strat-pill').textContent = detail;
    const portrait = new Image();
    portrait.src = avatarUrl(name);
    portrait.alt = '';
    card.append(portrait);
  }
}

// Mouse, touch and keyboard all delegate to the original per-slot checkbox.
// A scan must never grant permission. Previously selected work slots can still
// be deselected after a scan unless they require explicit management.
function prepareBench() {
  const managing = $('manage-slots').getAttribute('aria-pressed') === 'true';
  for (const [index, cell] of all('#bench-grid .bench-cell').entries()) {
    const slot = index + 1;
    const check = cell.querySelector('.bench-check');
    const label = cell.querySelector('.bench-label');
    const known = !['待识别', '空位', '未识别'].includes(label.textContent);
    const occupied =
      known || cell.classList.contains('is-warn') || state.scannedBench[slot]?.state === 'occupied';
    const inspect =
      managing ||
      !check ||
      cell.matches('.is-holder,.is-locked') ||
      !!state.config.initial[slot] ||
      (occupied && !check.checked);
    const disabled = state.busy;
    cell.classList.toggle('inspect', inspect);
    cell.classList.toggle('unknown', label.textContent === '待识别' || label.textContent === '未识别');
    if (check) {
      check.disabled = disabled || inspect;
      check.tabIndex = -1;
      check.setAttribute('aria-label', '允许操作第 ' + slot + ' 格');
    }
    const action = cell.querySelector('.slot-hit') || block('button', 'slot-hit');
    action.type = 'button';
    action.disabled = disabled;
    const detail = cell.querySelector('.bench-sub').textContent;
    action.setAttribute(
      'aria-label',
      (inspect ? '管理' : '允许操作') + '第 ' + slot + ' 格，' + label.textContent + '，' + detail,
    );
    if (inspect) action.removeAttribute('aria-pressed');
    else action.setAttribute('aria-pressed', String(check.checked));
    action.title = inspect
      ? cell.title
      : check.checked
        ? '取消第 ' + slot + ' 格的操作权限'
        : '确认第 ' + slot + ' 格为空后，点选允许操作';
    action.onclick = (event) => {
      if (state.busy) return event.stopPropagation();
      if (!inspect) {
        event.stopPropagation();
        check.click();
      }
      requestAnimationFrame(() => {
        const next = $('bench-grid').children[index]?.querySelector('.slot-hit');
        next?.focus({ preventScroll: true });
        if (inspect && state.selectedSlot === slot) reveal($('slot-inspector'));
      });
    };
    if (!action.isConnected) cell.append(action);
  }
}

function reveal(el) {
  el.scrollIntoView({
    block: 'nearest',
    behavior: document.documentElement.hasAttribute('data-calm') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
  });
  el.classList.remove('spotlight');
  void el.offsetWidth;
  el.classList.add('spotlight');
}

function benchMode(on) {
  $('manage-slots').setAttribute('aria-pressed', String(on));
  $('manage-slots').textContent = on ? '完成管理' : '管理格位';
  $('slot-help').textContent = on
    ? '点格位登记干员、锁定精锐或设置装备仓'
    : '只点选确认空闲的格位，未选格受保护';
  if (!on && state.selectedSlot) $('ins-close').click();
  prepareBench();
}

function arrangeBoard() {
  const board = find('.board-panel');
  board.querySelector('.panel-title').textContent = '备战席';
  const actions = board.querySelector('.panel-actions');
  actions.insertAdjacentHTML(
    'beforeend',
    '<button class="btn btn-subtle" id="manage-slots" aria-pressed="false">管理格位</button>',
  );
  $('manage-slots').onclick = () => benchMode($('manage-slots').getAttribute('aria-pressed') !== 'true');
  $('calibrate-btn').setAttribute('aria-label', '备战席校位');
  $('goto-gear-btn').addEventListener('click', () => window.scrollTo(0, 0));
  const help = block('div', 'bench-hint', '<span id="slot-help"></span>');
  help.append($('slot-cap-banner'));
  board.querySelector('.panel-head').after(help);
  const gear = block(
    'details',
    'gear-drawer',
    '<summary>装备栏与自动处理 <span id="gear-brief"></span></summary>',
  );
  gear.append(find('.board-upper-row'), find('.gear-quick-toggles'));
  board.append(gear);
  $('goto-bench-holder-btn').addEventListener('click', () => {
    benchMode(true);
    reveal(board);
  });
  benchMode(false);
}

const categories = ['主目标', '运营', '联机信标'];
function targetsPage(index) {
  all('.list-tabs button').forEach((button, i) => button.setAttribute('aria-pressed', String(index === i)));
  all('.list-area > .panel').forEach((node, i) => {
    node.hidden = i !== index;
  });
}

function arrangeTargets() {
  const group = find('.dual-grid');
  group.className = 'panel list-area';
  group.append($('beacon-panel'));
  const tabs = block('div', 'list-tabs', '<div role="group" aria-label="交易名单"></div>');
  for (const [index, name] of categories.entries()) {
    const btn = block('button', 'list-tab', name + ' <span></span>');
    btn.onclick = () => targetsPage(index);
    tabs.firstChild.append(btn);
  }
  group.prepend(tabs);
  $('pick-main-btn').textContent = '＋ 选干员';
  $('pick-earn-btn').textContent = '＋ 选运营';
  const favorites = block(
    'div',
    'favorites',
    '<div class="favorite-heading">常用干员 <span>点头像添加 · 凑精锐后卖</span></div><div id="fast-picks"></div>',
  );
  $('main-target-list').after(favorites);
  const tools = block('div', 'list-actions');
  tools.append($('cockpit-calc-btn'), $('pick-main-btn'));
  tabs.append(tools);
  targetsPage(0);
}

let lastFavorites;
function updateTargets() {
  const c = state.config;
  const enabled = (rows) => rows.filter((r) => r.enabled).length;
  const captions = [
    enabled(c.targets),
    c.earn_mode === 'off' ? '关' : enabled(c.earn_targets),
    c.beacon_enabled ? enabled(c.beacon_targets) : '关',
  ];
  all('.list-tab span').forEach((count, i) => {
    count.textContent = captions[i];
  });
  const picked = new Set(c.targets.map((r) => r.name));
  const favorites = c.hot_operators.filter((n) => state.operators.includes(n)).slice(0, 8);
  const signature = JSON.stringify([favorites, [...picked], state.busy]);
  if (lastFavorites !== signature) {
    lastFavorites = signature;
    find('.favorites').hidden = favorites.length === 0;
    $('fast-picks').replaceChildren(
      ...favorites.map((name) => {
        const btn = block('button', 'fast-pick');
        const img = new Image();
        img.src = avatarUrl(name);
        img.alt = '';
        const existing = picked.has(name);
        btn.title = existing ? name + '已在主目标中' : '将' + name + '加入主目标，凑精锐后卖';
        btn.disabled = state.busy || existing;
        btn.classList.toggle('added', existing);
        const caption = block('span', '');
        caption.textContent = name;
        btn.append(img, caption);
        btn.onclick = () => {
          if (!state.busy) quickAddOperator('targets', name);
        };
        return btn;
      }),
    );
  }
  for (const row of all('.op-row')) {
    const name = row.querySelector('.op-name')?.textContent;
    if (!name) continue;
    row.querySelector('input')?.setAttribute('aria-label', '启用' + name);
    row.querySelector('select')?.setAttribute('aria-label', name + '的买卖方式');
    row
      .querySelectorAll('button[title]')
      .forEach((btn) => btn.setAttribute('aria-label', name + ' ' + btn.title));
  }
}

// Derive the setup prompts from the same modes as validateBeforeStart(). These
// are navigation hints only. The original command remains the sole start path.
function checklist(c) {
  const slots = c.slots.filter((i) => !c.locks[i]);
  const invalid = Object.keys(c.initial).filter((k) => !c.slots.includes(Number(k)));
  const main = c.targets.filter((r) => r.enabled);
  const earn = c.earn_targets.filter((r) => r.enabled);
  const beacon =
    c.beacon_enabled && c.beacon_targets.some((r) => r.enabled && (!r.quota || (r.sent || 0) < r.quota));
  const gear = c.buy_gear_enabled && c.buy_keep.length;
  const focus = c.earn_mode === 'focus';
  const mix = c.earn_mode === 'mix';
  const actions = Object.values(enabledActionMap());
  const n = actions.length;
  const hasList = focus ? earn.length : main.length || (mix && earn.length);
  const targets = !!(hasList || beacon || gear);
  const validRefill = main.some((r) => r.name === c.refill);
  const needsEarn = c.earn_mode === 'auto' && !earn.length && !validRefill;
  const next = invalid.length
    ? '核对第 ' + invalid.join('、') + ' 格'
    : !slots.length
      ? '点选备战席空位'
      : !targets
        ? focus
          ? '选择运营干员'
          : '选择主目标干员'
        : needsEarn
          ? '选运营干员或补金币主目标'
          : '';
  const suggestSlots = !next && slots.length < 3 && actions.some((a) => a !== '直接秒卖');
  const page = hasList ? (focus || !main.length ? 1 : 0) : beacon ? 2 : gear ? 'gear' : focus ? 1 : 0;
  return {
    slots,
    count: hasList ? n + ' 人' : beacon ? '信标发货' : gear ? '自动买装备' : '未选择',
    page,
    next,
    suggestSlots,
    invalid,
    earn: focus || (targets && needsEarn),
    refill: targets && needsEarn && main.length > 0,
    bench: !slots.length || invalid.length > 0,
  };
}

function jumpTo(tab, node) {
  if (tab !== state.activeTab) find('[data-tab="' + tab + '"]').click();
  reveal(node);
}

function arrangeRunPanel() {
  const speed = find('.rail-speed-card');
  speed.querySelector('[data-speed="fast"]').textContent = '极速';
  speed.querySelector('.rail-speed-label').textContent = '速度';
  speed.insertAdjacentHTML(
    'afterbegin',
    `<div class="run-head"><h2 class="panel-title">本次倒转</h2>
    <button class="btn btn-ghost" id="more-settings">运行设置 ›</button></div>
    <button class="plan-line" id="jump-slots">工作格 <strong></strong></button>
    <button class="plan-line" id="jump-targets">买卖名单 <strong></strong></button>
    <button class="plan-line" id="jump-gear">保留装备 <strong></strong></button>
    <label class="limit-line">刷新上限 <input id="plan-limit" type="number" min="0" max="9999" required>
      <span id="limit-unit"></span></label>`,
  );
  $('plan-limit').title = '每轮最多刷新次数，填 0 不限次数';
  $('plan-limit').onchange = (ev) => {
    const field = ev.currentTarget;
    if (state.busy || !field.checkValidity()) {
      field.value = state.config.limit;
      toast('刷新上限须为 0 到 9999 的整数', true);
      return;
    }
    $('input-limit').value = field.value;
    $('input-limit').dispatchEvent(new Event('change', { bubbles: true }));
    renderDirty({ only: ['tools'] });
  };
  $('more-settings').onclick = () => jumpTo('tools', find('.settings-stack'));
  $('jump-slots').onclick = () => jumpTo('cockpit', find('.board-panel'));
  $('jump-targets').onclick = () => {
    const { page } = checklist(state.config);
    if (page === 'gear') return $('jump-gear').click();
    targetsPage(page);
    jumpTo('cockpit', find('.list-area'));
  };
  $('jump-gear').onclick = () => jumpTo('gear', $('pick-gear-btn').closest('.panel'));
  const footer = find('.footer-bar');
  footer.classList.add('run-bar');
  const prompt = block('button', 'next-task');
  prompt.id = 'next-task';
  prompt.onclick = () => {
    if (state.busy) return;
    const check = checklist(state.config);
    if (check.bench || check.suggestSlots) {
      $('jump-slots').click();
      benchMode(check.invalid.length > 0);
      if (check.invalid.length) {
        const slot = Number(check.invalid[0]);
        if (state.selectedSlot !== slot)
          $('bench-grid').children[slot - 1]?.querySelector('.slot-hit').click();
        else reveal($('slot-inspector'));
      } else find('.bench-cell:not(.inspect,.is-active) .slot-hit')?.focus({ preventScroll: true });
    } else if (check.refill) {
      targetsPage(1);
      jumpTo('cockpit', $('refill-field'));
      $('select-refill').focus({ preventScroll: true });
    } else if (check.next) {
      targetsPage(check.earn ? 1 : 0);
      jumpTo('cockpit', find('.list-area'));
      $(check.earn ? 'pick-earn-btn' : 'pick-main-btn').click();
    } else {
      $('jump-targets').click();
    }
  };
  const status = block('div', 'run-status');
  status.append(prompt, $('status-strip'));
  const controls = block('div', 'run-buttons');
  controls.append($('start-btn'), $('stop-btn'));
  footer.replaceChildren(status, controls, $('footer-avatar-stat'));
  const flags = block('div', 'run-flags');
  flags.id = 'run-flags';
  speed.append(flags, $('status-metrics'));
}

function updateRunPanel() {
  const c = state.config;
  const { slots, count, next, suggestSlots } = checklist(c);
  for (const chip of $('status-metrics').children) {
    chip.hidden = chip === $('status-metrics').firstElementChild || chip.textContent.startsWith('工作格');
  }
  for (const id of ['pick-main-btn', 'pick-earn-btn']) $(id).disabled = state.busy;
  $('bench-summary').title = '点选工作格，或进入管理格位登记干员和装备仓';
  $('manage-slots').disabled = state.busy;
  $('jump-slots').lastChild.textContent = slots.length ? slots.length + ' / 10' : '未选择';
  $('jump-targets').lastChild.textContent = count;
  $('jump-gear').lastChild.textContent = Object.values(c.keep).reduce((v, x) => v + Number(x), 0) + ' 件';
  $('plan-limit').disabled = state.busy;
  if (document.activeElement !== $('plan-limit')) $('plan-limit').value = c.limit;
  $('limit-unit').textContent = c.limit ? '次' : '不限';
  const flags = [];
  if (c.clear_gear) flags.push('销毁多余装备');
  if (c.buy_gear_enabled) flags.push('自动购买装备');
  if (c.beacon_enabled) flags.push('信标发货');
  if (c.stop_money) flags.push(c.stop_money + ' 金停机');
  $('run-flags').textContent = flags.join(' · ');
  $('gear-brief').textContent = [
    c.use_coin_gear && '盟约之币',
    c.use_mimic_gear && '拟态物质',
    c.clear_gear && '销毁杂装',
  ]
    .filter(Boolean)
    .join(' · ');
  const prompt = $('next-task');
  prompt.textContent = next
    ? next + '  ›'
    : suggestSlots
      ? '凑精锐建议再选 ' + (3 - slots.length) + ' 格  ›'
      : '核对倒转名单  ›';
  prompt.hidden = state.busy;
  const start = $('start-btn');
  start.textContent = state.busy ? 'F8 暂停' : state.offline ? '离线模式' : 'F8 开始倒转';
  start.disabled = state.offline || (!state.busy && !!next);
  $('stop-btn').disabled = !state.busy;
  $('stop-btn').textContent = 'F9 停止';
  const status = $('status-text');
  if (state.status.startsWith('待机中') || state.status.startsWith('离线模式 ·')) {
    status.textContent = state.offline
      ? '离线预览，可用本地截图测试'
      : next
        ? '仅在休整商店操作'
        : '启动后请在 2 秒内切回游戏';
  }
  status.title = state.status;
  for (const button of all('.main-nav .nav-tab, .speed-segment button, .mode-segment button')) {
    button.setAttribute('aria-pressed', String(button.classList.contains('active')));
  }
}

function arrangePicker() {
  const drawer = block('details', 'bond-drawer', '<summary>按盟约筛选 <span></span></summary>');
  const bar = find('.picker-bondbar');
  const filter = block('div', 'filter-actions');
  const reset = block('button', 'btn btn-ghost', '清空筛选');
  reset.id = 'picker-reset';
  reset.onclick = () => {
    $('picker-search').value = '';
    state.pickerFilter = 'all';
    state.pickerBond = 'all';
    state.pickerShowAll = false;
    drawer.open = false;
    renderPickerGrid();
    $('picker-search').focus();
  };
  bar.before(filter);
  filter.append(drawer, reset);
  drawer.append(bar);
  $('picker-search').setAttribute('aria-label', '搜索干员或盟约');
  new MutationObserver(() => {
    drawer.querySelector('span').textContent =
      state.pickerBond === 'all' ? '' : find('#picker-bond-bar .active')?.textContent;
    reset.disabled = !$('picker-search').value && state.pickerFilter === 'all' && state.pickerBond === 'all';
    for (const tile of all('#picker-modal .avatar-tile:not(.is-editing)')) {
      tile.setAttribute('aria-pressed', String(tile.classList.contains('is-picked')));
    }
    $('picker-hot-section').hidden = state.pickerFilter !== 'all' && !state.pickerEditHot;
  }).observe($('picker-all-grid'), { childList: true });
}

export function setupPlan() {
  find('[data-tab="cockpit"]').textContent = '倒转计划';
  find('[data-tab="tools"]').textContent = '设置与日志';
  find('.cockpit-layout').before(find('.strategy-panel'));
  find('.shop-panel').before(find('.board-panel'));
  arrangeBoard();
  $('bench-grid').addEventListener('keydown', event => {
    if (event.ctrlKey || event.altKey || event.metaKey || !event.target.matches('.slot-hit')) return;
    const slots = all('#bench-grid .slot-hit');
    const index = slots.indexOf(event.target);
    const columns = getComputedStyle($('bench-grid')).gridTemplateColumns.split(' ').length;
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1,
      ArrowUp: index - columns, ArrowDown: index + columns, Home: 0, End: slots.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    slots[next]?.focus();
  });
  arrangeTargets();
  arrangePicker();
  find('.shop-panel').before(find('.list-area'));
  arrangeRunPanel();
  find('.topbar-actions').prepend($('preview-btn'), $('audit-btn'));
  $('preview-btn').textContent = '识别商店';
  $('compact-preview-btn').textContent = '识别商店';
  $('compact-audit-btn').textContent = '盘点备战席';
  $('audit-btn').textContent = '盘点备战席';
  $('preview-btn').addEventListener('click', () => jumpTo('cockpit', find('.shop-panel')));
  $('audit-btn').addEventListener('click', () => jumpTo('cockpit', find('.board-panel')));
  $('rail-all-log-btn').addEventListener('click', () => reveal($('log-viewer').closest('.panel')));
  find('.tools-grid .panel-title').textContent = '运行设置';
  $('tool-refresh').textContent = '实操 · 刷新一次';
  $('pick-gear-btn').textContent = '＋ 选装备';
  $('goto-bench-holder-btn').textContent = '管理格位';
  all('#tab-gear .panel-title')[1].textContent = '备战席装备仓';
  all('#tab-gear .panel-title')[2].textContent = '保留与购买';
  function syncPlan() {
    strategyCards();
    updateTargets();
    updateRunPanel();
  }
  const repaint = new MutationObserver(syncPlan);
  for (const id of [
    'status-metrics',
    'strategy-grid',
    'main-target-list',
    'earn-target-list',
    'beacon-target-list',
    'gear-keep-list',
    'log-viewer',
    'bench-grid',
  ]) {
    repaint.observe($(id), { childList: true });
  }
  new MutationObserver(prepareBench).observe($('bench-grid'), { childList: true });
  document.addEventListener('change', () => queueMicrotask(syncPlan));
  const navigation = new MutationObserver(syncPlan);
  for (const tab of all('.main-nav .nav-tab'))
    navigation.observe(tab, { attributes: true, attributeFilter: ['class'] });
  syncPlan();
}
