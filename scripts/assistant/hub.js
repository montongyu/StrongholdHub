import { $, state, toast, apiPost, sendCommand, scheduleSave, renderDirty } from '/static/state.js';

import { setupPlan } from './plan.js';

const appearance = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  document.documentElement.dataset.theme = appearance.matches ? 'dark' : 'light';
}
applyTheme();
appearance.addEventListener('change', applyTheme);
const floor = document.createElement('button');
floor.type = 'button';
floor.id = 'learn-floor';
floor.textContent = '学习空位地板';
floor.className = 'btn btn-subtle';
floor.title = '勾选当前确实为空的工作格后，读取游戏画面学习背景';
floor.onclick = () => sendCommand('learn_floor');
$('tool-choice').after(floor);

const advanced = document.createElement('details');
advanced.className = 'extra-options';
advanced.innerHTML = `<summary>补金币与停机条件</summary>
  <label>补金币目标<select class="select-input" id="refill"></select></label>
  <label>金币达到<input class="num-input" type="number" id="stop_money" min="0" max="99"></label>
  <label>卖出主目标精锐数<input class="num-input" type="number" id="stop_elites" min="0" max="9999"></label>
  <label>远见预热层数<input class="num-input" type="number" id="vision_warmup" min="0" max="999"></label>
  <label>盟约达到 999 层时停止<input type="checkbox" id="stop_bond_999"></label>
  <label>自动升至六本<input type="checkbox" id="auto_upgrade_6"></label>
  <label>升本后保留金币<input class="num-input" type="number" id="upgrade_buffer" min="0" max="99"></label>
  <span>停机和预热数值填 0 可关闭对应条件。</span>`;
document.querySelector('.test-actions').before(advanced);
const fields = advanced.querySelectorAll('input,select');
for (const el of fields) {
  el.addEventListener('change', () => {
    if (el.type === 'number' && el.value === '') el.value = 0;
    if (state.busy || !el.checkValidity()) {
      el.reportValidity();
      return;
    }
    state.config[el.id] =
      el.type === 'number' ? el.valueAsNumber : el.type === 'checkbox' ? el.checked : el.value;
    renderDirty();
    scheduleSave(true);
  });
}
let choices;
function syncControls() {
  if (!state.config) return;
  floor.disabled = state.busy || state.offline;
  const names = state.config.targets.filter((x) => x.enabled).map((x) => x.name);
  const key = JSON.stringify(names);
  if (choices !== key) {
    choices = key;
    $('refill').replaceChildren(new Option('使用运营名单', ''), ...names.map((n) => new Option(n, n)));
  }
  for (const el of fields) {
    el.disabled = state.busy;
    if (document.activeElement !== el) {
      if (el.type === 'checkbox') el.checked = state.config[el.id];
      else el.value = state.config[el.id];
    }
  }
}
advanced.addEventListener('toggle', syncControls);
new MutationObserver(syncControls).observe($('status-metrics'), { childList: true });
const compact = $('compact-toggle');
new MutationObserver(() => {
  if (compact.textContent === '小窗') compact.textContent = '精简';
}).observe(compact, { childList: true });
compact.textContent = '精简';
$('compact-toggle').title = '在终端内切换精简视图';
// Portraits ship with Hub, so the original HTTP download cache count is irrelevant.
for (const id of ['picker-foot-info', 'gear-picker-foot-info']) {
  const label = $(id);
  new MutationObserver(() => {
    const trimmed = label.textContent.replace(/\s*｜\s*本机已缓存.*$/, '');
    if (trimmed !== label.textContent) label.textContent = trimmed;
  }).observe(label, { childList: true });
}
const boot = setInterval(() => {
  if (!state.config || !state.operators.length) return;
  clearInterval(boot);
  syncControls();
  setupPlan();
  $('picker-search').placeholder = '搜索 ' + state.operators.length + ' 名干员';
  parent.postMessage('ready', '*');
}, 80);

document.addEventListener('keydown', (event) => {
  if (!event.ctrlKey || event.repeat || event.shiftKey || event.altKey || event.isComposing) return;
  if (/^(Key[EJDIUK]|Digit[1-9])$/.test(event.code)) {
    event.preventDefault();
    parent.postMessage(event.code, '*');
  }
});
const timers = new WeakMap();
document.addEventListener(
  'scroll',
  (event) => {
    const pane = event.target === document ? document.documentElement : event.target;
    clearTimeout(timers.get(pane));
    pane.classList.add('scrolling');
    timers.set(
      pane,
      setTimeout(() => pane.classList.remove('scrolling'), 750),
    );
  },
  true,
);
document.querySelector('.main-nav').addEventListener('click', () => window.scrollTo(0, 0));

// Bring the old desktop template editor to the last preview, without accepting file paths.
const stage = document.querySelector('.preview-stage');
const image = $('preview-img');
const tools = document.createElement('div');
tools.className = 'sample-tools';
tools.innerHTML = `<input id="sample-name" class="text-input" aria-label="模板干员" list="sample-names" placeholder="输入干员全名">
  <datalist id="sample-names"></datalist>
  <span>拖动框选截图中的名字</span>
  <button id="sample-save" class="btn btn-primary" disabled>保存识别模板</button>`;
stage.before(tools);
const box = document.createElement('div');
box.className = 'sample-box';
stage.append(box);
box.append(image);
const selection = document.createElement('div');
selection.hidden = true;
box.append(selection);
let start, rect;
image.draggable = false;
image.addEventListener('load', () => {
  $('sample-names').replaceChildren(...state.operators.map((name) => new Option(name, name)));
  image.dataset.seq = new URL(image.src).searchParams.get('v');
  $('sample-save').disabled = true;
  selection.hidden = true;
  start = rect = null;
});
function point(e) {
  const bounds = image.getBoundingClientRect();
  return [
    Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width)),
    Math.max(0, Math.min(1, (e.clientY - bounds.top) / bounds.height)),
  ];
}
image.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !image.naturalWidth) return;
  image.setPointerCapture(e.pointerId);
  start = point(e);
  selection.hidden = true;
  $('sample-save').disabled = true;
});
image.addEventListener('pointermove', (e) => {
  if (!start) return;
  const [x, y] = point(e);
  const l = Math.min(x, start[0]),
    t = Math.min(y, start[1]);
  const w = Math.abs(x - start[0]),
    h = Math.abs(y - start[1]);
  selection.hidden = false;
  Object.assign(selection.style, {
    left: l * 100 + '%',
    top: t * 100 + '%',
    width: w * 100 + '%',
    height: h * 100 + '%',
  });
  rect = [l, t, l + w, t + h].map((n, i) =>
    Math.round(n * (i % 2 ? image.naturalHeight : image.naturalWidth)),
  );
  $('sample-save').disabled = rect[2] - rect[0] < 6 || rect[3] - rect[1] < 6;
});
image.addEventListener('lostpointercapture', () => {
  start = null;
});
$('sample-save').onclick = async () => {
  const name = $('sample-name').value.trim();
  if (!state.operators.includes(name)) return toast('请选择完整干员名', true);
  try {
    await apiPost('/api/command', { mode: 'template', name, rect, seq: Number(image.dataset.seq) });
    toast('已提交识别模板，请在日志中查看结果');
  } catch (err) {
    toast(err.message, true);
  }
};
