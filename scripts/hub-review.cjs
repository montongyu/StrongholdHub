// Hidden-window smoke tests for the local Electron build. No live sessions.
const { nativeTheme } = require('electron');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
module.exports = async (win) => {
  const wc = win.webContents,
    errors = [];
  wc.on('console-message', (details) => {
    if (details.level === 'error') errors.push(details.message);
  });
  const run = (script) => wc.executeJavaScript(script);
  const click = (selector) => run('document.querySelector(' + JSON.stringify(selector) + ').click()');
  for (let i = 0; i < 90 && !(await run('!!document.querySelector(".board")')); i++) await pause(150);
  console.log(await run('document.body.innerText.slice(0,140)'));
  const state = () => run('document.querySelector("h1")?.innerText');
  assert.equal(await state(), '第 8 回合');
  fs.mkdirSync('shots', { recursive: true });
  async function shot(name, width, height, theme) {
    nativeTheme.themeSource = theme;
    win.setContentSize(width, height);
    await pause(420);
    // A hidden Chromium surface can suspend the compositor between frames.
    await run('document.getAnimations().forEach(a=>a.finish())');
    await wc.capturePage();
    await pause(160);
    const info = await run(
      `[innerWidth,innerHeight,document.querySelector('main').scrollWidth-document.querySelector('main').clientWidth,Array.from(document.images).filter(i=>!i.naturalWidth).map(i=>i.src)]`,
    );
    console.log(name, JSON.stringify(info));
    const image = await wc.capturePage();
    fs.writeFileSync('shots/' + name + '.png', image.toPNG());
    assert.equal(info[2], 0);
  }
  await shot('hub-light', 1280, 850, 'light');
  await click('.segments button:last-child');
  assert.match(await run('document.querySelector(".exchange").innerText'), /青枳/);
  await click('.piece.change');
  assert.equal(await run('document.querySelectorAll(".piece:not(:disabled)[aria-pressed=true]").length'), 1);
  await click('[aria-label="下一回合"]');
  assert.equal(await state(), '第 9 回合');
  await click('[aria-label="上一回合"]');
  await click('.sample[aria-current="true"]');
  await pause(1200);
  await shot('hub-dark', 1120, 750, 'dark');
  await click('[aria-label="策略偏好"]');
  assert.ok(await run('document.querySelector("dialog").open'));
  await shot('hub-settings', 850, 695, 'light');
  await run(
    `const money=document.querySelector('dialog input');money.value='12';money.dispatchEvent(new Event('change',{bubbles:true}));`,
  );
  assert.equal(await run('!!document.querySelector(".shop .picked")'), false);
  await click('dialog .actions button:first-child');
  await click('dialog .primary');
  await shot('hub-compact', 390, 820, 'light');
  await shot('hub-small-dark', 360, 720, 'dark');
  await run('document.documentElement.style.fontSize="24px"');
  await shot('hub-large-text', 750, 800, 'light');
  await run('document.documentElement.style.fontSize=""');
  await run('document.querySelector("header button").focus()');
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
  wc.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
  await pause(80);
  assert.equal(await run('document.activeElement.getAttribute("aria-label")'), '窗口置顶');
  await click('[aria-label="切换侧栏"]');
  await click('nav button:first-child');
  assert.match(await run('document.querySelector("dialog").innerText'), /开始监听/);
  await click('dialog [aria-label="关闭"]');
  console.log('Renderer errors', errors);
  assert.equal(errors.length, 0);
  console.log('PASS hub offline UI');
};
