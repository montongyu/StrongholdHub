// Hidden-window smoke tests for the local Electron build. No live sessions.
const { nativeTheme, BrowserWindow, ipcMain, dialog } = require('electron');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
module.exports = async (win) => {
  const wc = win.webContents,
    errors = [];
  wc.on('console-message', (details) => {
    // Chromium intentionally leaves focus on the host when a cross-origin
    // workbench requests autofocus. Verify its selector is usable below.
    if (details.message === 'Blocked autofocusing on a <select> element in a cross-origin subframe.') return;
    if (details.level === 'error') errors.push(details.message);
  });
  const run = (script) => wc.executeJavaScript(script);
  const click = (selector) => run('document.querySelector(' + JSON.stringify(selector) + ').click()');
  for (let i = 0; i < 90 && !(await run('!!document.querySelector(".board")')); i++) await pause(150);
  const waitFor = async (check, description, attempts = 100) => {
    for (let n = 0; n < attempts; n++) {
      if (await check()) return;
      await pause(70);
    }
    throw Error('Timeout: ' + description);
  };
  const onlyMain = () => {
    assert.equal(BrowserWindow.getAllWindows().length, 1);
    assert.equal(win.isAlwaysOnTop(), false);
  };
  async function checkFrameColors(frame, name) {
    const expected = await run("document.documentElement.style.getPropertyValue('--tone-button')");
    assert.match(expected, /^#[0-9a-f]{6}$/i);
    await waitFor(async () => (await frame.executeJavaScript(
      "getComputedStyle(document.documentElement).getPropertyValue('--button').trim()"
    )) === expected, name + ' accent color');
  }
  const shows = (s) =>
    waitFor(() => run('document.querySelector("main").innerText.includes(' + JSON.stringify(s) + ')'), s);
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
    const frame = wc.mainFrame.frames.find((f) => f.url.startsWith('hub-cycle://') || f.url.startsWith('http://127.0.0.1:'));
    if (frame)
      await frame.executeJavaScript(
        'document.getAnimations().filter(a=>a instanceof CSSTransition).forEach(a=>a.finish())',
      );
    if (frame) {
      await pause(340);
      await wc.capturePage();
    }
    await pause(160);
    const info = await run(
      `[innerWidth,innerHeight,document.querySelector('main').scrollWidth-document.querySelector('main').clientWidth,Array.from(document.images).filter(i=>!i.naturalWidth).map(i=>i.src)]`,
    );
    console.log(name, JSON.stringify(info));
    const image = await wc.capturePage();
    fs.writeFileSync('shots/' + name + '.png', image.toPNG());
    assert.equal(info[2], 0);
    assert.ok(
      await run(
        'Array.from(document.querySelectorAll(".sidebar")).every(el=>el.scrollWidth<=el.clientWidth+1)',
      ),
      name + ' sidebar width',
    );
  }
  const navPositions = () => run(`[...document.querySelectorAll(
    '.page-nav button,.open-finder,.source-nav,.source-nav button,.preferences-row button'
  )].map(el => { const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height]; })`);
  async function checkToolbar() {
    assert.ok(await run(`(() => {
      const buttons = [...document.querySelectorAll('.preferences-row button')];
      const last = buttons.at(-1).getBoundingClientRect();
      const controls = navigator.windowControlsOverlay?.getTitlebarAreaRect();
      const right = controls?.width || innerWidth - 140;
      const source = document.querySelector('.source-nav')?.getBoundingClientRect();
      return last.top >= 0 && last.bottom <= 60 && last.right <= right &&
        (!source || source.right <= buttons[0].getBoundingClientRect().left) &&
        buttons.every(b => {
          const r=b.getBoundingClientRect();
          return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        });
    })()`), 'top right controls are visible, reachable and clear of the window buttons');
  }
  async function checkCollapsedFocus() {
    await run('document.querySelector(".reopen").focus()');
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'Tab' });
    await waitFor(() => run('document.activeElement.matches(".subtools [data-page]")'), 'first subpage receives focus');
    assert.ok(await run(`(() => {
      const a=document.querySelector('.reopen').getBoundingClientRect();
      const b=document.activeElement.getBoundingClientRect();
      return a.bottom<=b.top || a.right<=b.left;
    })()`), 'drawer button must not obscure the first tab');
    for(let i=0;i<6 && !(await run('document.activeElement.matches(".piece:not(:disabled)")'));i++) {
      for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'Tab' });
      await pause(80);
    }
    assert.ok(await run('document.activeElement.matches(".piece:not(:disabled)")'));
  }
  async function checkBoard(selector) {
    const bounds = await run(`(() => {
      const board=document.querySelector('${selector}');
      const box=el=>{ const {x,y,width,height}=el.getBoundingClientRect(); return {x,y,width,height}; };
      return {art: box(board.querySelector('.land')),grid: box(board.querySelector('.grid')),
        units: [...board.querySelectorAll('.piece')].map(box)};
    })()`);
    const {art,grid,units} = bounds;
    assert.ok(grid.width>0 && grid.height>0 && units.length>0);
    const maps = 'assets/maps/tunlab/maps/';
    const files = fs.readdirSync(maps).filter(f => /^m\d\d-initial\.json$/.test(f));
    assert.ok(files.length >= 10);
    for (const file of files) {
      const {image,cells} = JSON.parse(fs.readFileSync(maps+file,'utf8'));
      const field = cells.filter(({col,row})=> col>=2 && col<=10 && row>=2 && row<=6);
      assert.equal(field.length,45);
      for(const {px,py,row,col} of field) {
        const dx = art.x+art.width*px/image.w - (grid.x+grid.width*(col-1.5)/9);
        const dy = art.y+art.height*py/image.h - (grid.y+grid.height*(6.5-row)/5);
        assert.ok(Math.max(Math.abs(dx), Math.abs(dy)) < .6, file+' tile '+col+','+row+' offset '+dx+','+dy);
      }
    }
    for (const {x,y,width,height} of units) {
      const cx = (x+width/2-grid.x)*9/grid.width-.5, cy = (y+height/2-grid.y)*5/grid.height-.5;
      assert.ok(Math.abs(cx-Math.round(cx)) * grid.width/9 < .7 && Math.abs(cy-Math.round(cy)) * grid.height/5 < .7,
        'unit center '+cx+','+cy);
    }
  }
  if (process.argv.includes('--labs-only')) {
    const ready = s=>waitFor(()=>run('!!document.querySelector('+JSON.stringify(s)+')'),s);
    const press = label=>run('[...document.querySelectorAll(".lab button")].find(b=>b.innerText.trim()==='+JSON.stringify(label)+').click()');
    const snap=async(name,small=false)=>{
      await shot('hub-lab-'+name,small?380:1280,small?780:870,small?'dark':'light');
      assert.deepEqual(await run(`[...document.querySelectorAll('.workshop,.wk-paper,.wk-row,.wk-head,.lab-figures,.tool-tile,.wk-box,.lab-grid,.lab-chain')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)`),[]);
    };
    await click('[data-group="8"]');
    await ready('.tool-home');
    await snap('home');
    for(const [id,label] of [[21,'开场吞噬顺序'],[22,'累计伤害'],[24,'预算可刷'],[25,'合成条件'],[20,'本页状态变化'],[23,'止步回合']]){
      win.setContentSize(1280,870);
      await ready('.tool-home');
      await click('.tool-sections [data-launch="'+id+'"]');
      await shows(label);
      await snap(id);
      if(id===21){
        assert.equal(await run('document.querySelectorAll("[data-mark=true]").length'),3);
        await click('[aria-label="朝上"]');
        await waitFor(()=>run('!document.querySelector("[data-mark=true]")'),'rotate');
        await press('联防 / 首领');
        await press('示例');
      }
      if(id===22){
        await press('60 秒');
        await shows('窗口总伤');
        await ready('.lab-graph');
        await run("(()=>{const e=document.querySelector('.lab-graph input');e.value=17;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
        await shows('17 秒');
      }
      if(id===24){
        await press('导入回放牌库 · R8');
        await shows('回放 · R8 快照');
        await run("(()=>{const e=document.querySelector('.lab-num input');e.value=9999;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
        await shows('目标余量不能超过');
        await run("(()=>{const e=document.querySelector('.lab-num input');e.value=2;e.dispatchEvent(new Event('input',{bubbles:true}))})()");
        await shows('预算可刷');
      }
      if(id===25){await press('6 本');await ready('.lab [aria-label="6 阶"]')}
      if(id===20){await press('自动更新');await press('重新检测');await shows('本页状态变化')}
      if(id===23){await press('近 7 天');await press('止步')}
      await snap(id+'-small',true);
      await click('.lab-back');
    }
    onlyMain();
    assert.deepEqual(errors,[]);
    console.log('PASS six toolbox labs, interactions and responsive layouts');
    return;
  }
  if (process.argv.includes('--workshop-only')) {
    const snap=async (name,w=1280,h=850,theme='light')=>{
      await shot('hub-workshop-'+name,w,h,theme);
      assert.deepEqual(await run(`[...document.querySelectorAll('.workshop,.wk-paper,.wk-row,.wk-head,.wk-head .wk-action,.wk-result,.tool-tile,.wk-box')]
        .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)`),[]);
    };
    const tab=n=>click('.subtools [data-page="'+n+'"]');
    const count=s=>run('document.querySelectorAll('+JSON.stringify(s)+').length');
    const ready=s=>waitFor(()=>count(s),s);
    const cleanup=()=>run("Object.keys(localStorage).filter(k=>/^hub[.](tools|draft|schemes)[.]/.test(k)).forEach(k=>localStorage.removeItem(k))");
    await cleanup();
    const shortcut=async keyCode=>{
      wc.sendInputEvent({type:'keyDown',keyCode,modifiers:['control']});
      wc.sendInputEvent({type:'keyUp',keyCode,modifiers:['control']});
      await pause(100);
    };
    await shortcut('T');
    await ready('.tool-home');
    const view = name => run('[...document.querySelectorAll(".tool-views button")].find(b=>b.innerText==='+JSON.stringify(name)+').click()');
    await snap('home',1270,820);
    assert.equal(await run("new Set([...document.querySelectorAll('[data-launch]')].map(b=>b.dataset.launch)).size"),22);
    assert.equal(await count('[data-launch]'),22);
    assert.ok(await run("document.querySelector('main').scrollHeight<=document.querySelector('main').clientHeight+1"));
    await run("document.querySelector('[data-launch=\"8\"]').focus()");
    assert.equal(await run("getComputedStyle(document.querySelector('[aria-label=\"收藏DPS 计算器\"]')).opacity"),'1');
    await run("document.activeElement.blur()");
    await snap('home-dark',1080,720,'dark');
    await snap('home-tablet',815,800);
    assert.equal(await count('.drag-area span:not([hidden])') && await run("document.querySelector('.drag-area span').getClientRects().length"),0);
    await click('.tool-sections [aria-label="收藏DPS 计算器"]');
    assert.equal(await count('[data-launch="8"]'),1);
    await view('我的收藏');
    assert.equal(await count('.tool-favs .tool-link'),5);
    await click('.tool-favs .wk-action');
    await click('[aria-label="前移DPS 计算器"]');
    assert.equal(await run("document.querySelectorAll('.tool-favs .tool-link')[3].dataset.launch"),'8');
    await snap('favorite-order',380,780,'dark');
    await click('.tool-favs .wk-action');
    await click('.tool-favs [aria-label="取消收藏DPS 计算器"]');
    await view('最近使用');
    await ready('.tool-empty');
    await run("(()=>{const q=document.querySelector('.wk-search input');q.value='dps计算';q.dispatchEvent(new Event('input',{bubbles:true}))})()");
    await ready('[data-launch="8"]');
    await click('[aria-label="清空搜索"]');
    await ready('.tool-empty');
    await click('.tool-empty button');
    assert.equal(await count('.tool-sections .tool-link'),22);
    win.setContentSize(1280,850);
    await pause(180);
    await run("(()=>{let q=document.querySelector('.wk-search input');q.value='转置球';q.dispatchEvent(new Event('input',{bubbles:true}))})()");
    assert.equal(await count('.tool-link'),1);
    await click('[data-launch="17"]');
    await ready('.wk-bonds');
    await click('.wk-head .wk-end');
    await ready('.wk-field img');
    await click('[aria-label="关闭消息"]');
    await snap('morph');
    await click('.wk-box .strong');
    await shows('已达到目标');
    await click('[aria-label="撤销"]');
    await ready('.wk-recipe');
    await shortcut('R');
    await ready('.wk-field img');
    assert.equal(await count('.wk-cell'),55);
    const saved=await count('.wk-cell img');
    await click('.wk-field .wk-cell:has(img)');
    await click('.wk-box [aria-label="移除干员"]');
    assert.equal(await count('.wk-cell img'),saved-1);
    await click('[aria-label="撤销"]');
    assert.equal(await count('.wk-cell img'),saved);
    await snap('editor',1320,930,'dark');
    const png=require('node:path').resolve('shots','hub-workshop-export.png');
    let downloaded=false;
    wc.session.once('will-download',(_,item)=>{
      item.setSavePath(png);
      item.once('done',(_,state)=>{downloaded=state==='completed';});
    });
    await run("[...document.querySelectorAll('.wk-box button')].find(b=>b.innerText.includes('导出图片')).click()");
    await waitFor(()=>downloaded,'PNG export');
    const bytes=fs.readFileSync(png);
    assert.equal(bytes.subarray(1,4).toString(),'PNG');
    assert.equal(bytes.readUInt32BE(16),1440);
    assert.equal(bytes.readUInt32BE(20),1010);
    assert.ok(bytes.length>50000);
    const corner=require('electron').nativeImage.createFromBuffer(bytes).crop({x:1320,y:670,width:80,height:80}).toBitmap();
    assert.ok(new Set(corner).size>12,'map artwork must cover the last tile');
    await run("(()=>{let q=document.querySelector('[aria-label=方案名称]');q.value='回归';q.dispatchEvent(new Event('input',{bubbles:true}))})()");
    const button=label=>run("[...document.querySelectorAll('.wk-box button')].find(b=>b.innerText.includes("+JSON.stringify(label)+")).click()");
    await button('保存新方案');
    await ready('.wk-saved');
    await button('清空');
    assert.equal(await count('.wk-cell img'),0);
    await button('回归');
    assert.equal(await count('.wk-cell img'),saved);
    await snap('editor-small',400,800);
    await click('.wk-evaluate');
    await ready('.wk-compare');
    await button('导入闲置');
    await ready('.wk-apply');
    await click('.wk-apply');
    await ready('.wk-cell b');
    await click('[aria-label="撤销"]');
    await tab(15);
    await shortcut('Q');
    await ready('.wk-result');
    await snap('gear',1320,930);
    await click('.wk-item [aria-label^="锁定"]');
    await ready('.wk-result');
    assert.equal(await count('.wk-item [aria-label^="解锁"]'),1);
    await snap('gear-small',380,780,'dark');
    await tab(15);
    await snap('home-small',380,780);
    await view('最近使用');
    await ready('[data-launch="16"]');
    assert.ok(await count('.tool-link')<=4);
    await shortcut('Y');
    await ready('.wk-field img');
    await snap('morph-small',380,780,'dark');
    await cleanup();
    onlyMain();
    assert.deepEqual(errors,[]);
    console.log('PASS tool search, favorites, conversion, copy, edit, undo, equipment and responsive layout');
    return;
  }
  if (process.argv.includes('--atlas-only')) {
    const snap=async (name,w=1280,h=850,theme='light')=>{
      await shot('hub-atlas-'+name,w,h,theme);
      assert.deepEqual(await run(`[...document.querySelectorAll('.atlas-page,.atlas-grid,.atlas-bar,.atlas-scroll,.atlas-drawer footer,.atlas-hero,.atlas-attributes')]
        .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)`),[]);
    };
    const detail=async()=>waitFor(()=>run("!!document.querySelector('.atlas-drawer[open] .atlas-hero h2')"),'entry opens');
    const close=()=>click('.atlas-drawer [aria-label="关闭详情"]');
    const query=q=>run(`(()=>{const i=document.querySelector('.atlas-head input');i.value=${JSON.stringify(q)};i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    const expected=await run("document.querySelector('.piece').dataset.name");
    const pressed=await run("document.querySelector('.piece').getAttribute('aria-pressed')");
    await run("document.querySelector('.piece img').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))");
    await detail();
    assert.equal(await run("document.querySelector('.atlas-hero h2').innerText"),expected);
    assert.ok(await run("!!document.querySelector('.atlas-stock')"));
    await snap('detail');
    const keep=()=>run("document.querySelector('.atlas-drawer .quick-save').getAttribute('aria-pressed')");
    await click('.atlas-suggestions button');
    assert.equal(await run("document.querySelector('.atlas-drawer header strong').innerText"),'装备详情');
    await click('.atlas-drawer [aria-label="返回上一条"]');
    const original=await keep();
    await click('.atlas-drawer .quick-save');
    assert.notEqual(await keep(),original);
    await click('.atlas-drawer .quick-save');
    assert.equal(await keep(),original);
    await close();
    assert.equal(await run("document.querySelector('.piece').getAttribute('aria-pressed')"),pressed);
    await run("document.querySelector('.piece').dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true}))");
    await detail();
    await close();
    const openAtlas=()=>run("window.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,code:'KeyL'}))");
    await openAtlas();
    await waitFor(()=>run("document.querySelectorAll('.atlas-card').length===142"),'versioned atlas loaded');
    await snap('desktop');
    await click('.atlas-tiers [aria-label="6 阶"]');
    await run(`(()=>{const input=document.querySelector('.atlas-bar select');input.value='法术';input.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    assert.ok(await run("!!document.querySelector('.atlas-card[data-id=char_4133_logos]')"));
    assert.ok(await run(`document.querySelectorAll('.atlas-card').length>0 && [...document.querySelectorAll('.atlas-card')].every(b=>b.querySelector('[data-tier="6"]'))`));
    await run(`(()=>{const input=document.querySelector('.atlas-bar select');input.value='';input.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await click('.atlas-tiers [aria-label="全部阶数"]');
    await query('转置球');
    await click('.atlas-card[data-id="char_249_mlyss"]');
    await click('.atlas-switch button:last-child');
    assert.ok(await run("document.querySelector('.atlas-switch button:last-child').getAttribute('aria-pressed')==='true'"));
    await click('.atlas-links [data-id="chess_item_6_03_e_a"]');
    assert.equal(await run("document.querySelector('.atlas-hero h2').innerText"),'变形同构体');
    assert.equal(await run("document.querySelectorAll('.atlas-pairs>div').length"),24);
    await snap('item',1080,780,'dark');
    await click('.atlas-pairs [data-id=victoriaShip]');
    assert.equal(await run("document.querySelector('.atlas-hero h2').innerText"),'维多利亚');
    await click('.atlas-drawer [aria-label="返回上一条"]');
    await click('.atlas-drawer [aria-label="返回上一条"]');
    assert.equal(await run("document.querySelector('.atlas-hero h2').innerText"),'缪尔赛思');
    await close();
    assert.equal(await run("document.querySelector('.atlas-head input').value"),'转置球');
    for(let i=2;i<=8;i++){
      await click('.atlas-nav button:nth-child('+i+')');
      if(i===2)await query('转置球');
      await click('.atlas-card');
      await detail();
      if(i===7)assert.ok(await run("document.querySelectorAll('.atlas-map i').length>0"));
      await close();
    }
    await click('.atlas-nav button:nth-child(1)');
    await run("document.documentElement.style.fontSize='20px'");
    await snap('phone',360,740,'dark');
    await query('逻各斯');
    await click('.atlas-card');
    await snap('large',360,740,'dark');
    await close();
    await run("document.documentElement.style.fontSize=''");
    await query('');
    await click('.atlas-limit');
    await click('.atlas-card');
    const name=await run("document.querySelector('.atlas-hero h2').innerText");
    await click('.atlas-drawer footer button.primary');
    await waitFor(()=>run("!!document.querySelector('.market')"),'market navigation');
    assert.ok(await run("document.querySelector('.target-op b').innerText.includes("+JSON.stringify(name)+")"));
    await openAtlas();
    await query('逻各斯');
    await click('.atlas-card[data-id=char_4133_logos]');
    await click('.atlas-drawer footer button:not(.primary,.quick-save)');
    await waitFor(()=>run("!!document.querySelector('.lab-totals') && document.querySelector('.dps').innerText.includes('逻各斯')"),'DPS navigation');
    await openAtlas();
    await click('.atlas-nav button:nth-child(5)');
    await click('.atlas-card[data-id="boss_2"]');
    await click('.atlas-drawer footer button.primary');
    await waitFor(()=>run("document.querySelector('[aria-label=路线首领]')?.value==='boss_2'"),'patrol opens with selected Boss');
    assert.deepEqual(errors,[]);
    onlyMain();
    console.log('PASS encyclopedia, context and keyboard, forms, sources, filters, market and Boss route');
    return;
  }
  if (process.argv.includes('--patrol-only')) {
    const snap = async (name,width=1280,height=850,theme='light') => {
      await shot('hub-patrol-'+name,width,height,theme);
      assert.deepEqual(await run(`[...document.querySelectorAll('.patrol-dialog,.patrol,.patrol-stage,.patrol-analysis,.patrol-player')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)`),[]);
      assert.ok(await run("document.querySelector('.patrol-land')?.naturalWidth>0"));
    };
    await click('.patrol-open');
    await waitFor(()=>run("document.querySelector('dialog[open] #heading')?.innerText==='Boss 路线'"),'Boss route dialog');
    await snap('auto');
    assert.ok(await run("!!document.querySelector('.patrol-static')"));
    assert.equal(await run("document.querySelector('[aria-label=路线首领]').value"),'boss_11');
    await click('[data-boss="boss_2"]');
    await snap('single');
    assert.equal(await run('document.querySelectorAll(".patrol-node").length'),3);
    await click('.patrol-rate');
    await click('[aria-label="播放路线"]');
    await waitFor(()=>run("!!document.querySelector('.patrol-dot')"),'animated route');
    await click('[aria-label="暂停路线"]');
    await run(`(()=>{const bar=document.querySelector(".patrol-player input");bar.value='18';bar.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    assert.ok(await run("document.querySelector('.patrol-player time').innerText.includes('18.0')"));
    await click('.patrol-turn button:nth-child(2)');
    assert.ok(await run("document.querySelector('.patrol-turn button:nth-child(2)').getAttribute('aria-pressed')==='true'"));
    await click('.patrol-apply');
    assert.ok(await run("document.querySelector('.patrol-apply').getAttribute('aria-pressed')==='true'"));
    await snap('plan',1002,720,'dark');
    await click('.patrol-choices > button');
    await click('.patrol-hide');
    assert.equal(await run("document.querySelectorAll('.patrol-unit').length"),0);
    await snap('double',1280,850,'dark');
    await click('.patrol-hide');
    assert.ok(await run("document.querySelectorAll('.patrol-unit').length>0"));
    assert.equal(await run('document.querySelectorAll(".patrol-node").length'),5);
    await click('.patrol-choices .segments button:nth-child(2)');
    await snap('right',360,740);
    await click('.patrol-reset');
    await click('[data-boss="boss_17"]');
    await run("document.documentElement.style.fontSize='20px'");
    await snap('font',360,740,'dark');
    await run("document.documentElement.style.fontSize=''");
    await click('[aria-label="关闭路线"]');
    assert.ok(await run("!document.querySelector('dialog[open]')"));
    await checkBoard('.overview .board');
    assert.ok(await run("document.querySelector('.patrol-open').offsetWidth>0"));
    await click('.patrol-open');
    await click('[data-boss="boss_2"]');
    await click('.patrol-pin');
    await shot('hub-patrol-pin',1280,850,'light');
    assert.ok(await run(`(()=>{
      const board=document.querySelector('.overview .grid').getBoundingClientRect();
      const points=[...document.querySelectorAll('.board-path .patrol-node circle')];
      return points.length===3 && points.every((p,i)=>{
        const r=p.getBoundingClientRect();
        return Math.abs(r.x+r.width/2-board.x-[8.5,7.5,1.5][i]*board.width/9)<.6 &&
          Math.abs(r.y+r.height/2-board.y-[3.5,4.5,4.5][i]*board.height/5)<.6;
      });
    })()`),'pinned Boss waypoints align with the board grid');
    await click('.route-dismiss');
    assert.ok(await run("!document.querySelector('.board-path')"));
    await checkBoard('.overview .board');
    await click('.patrol-open');
    await click('.patrol-pin');
    await click('[aria-label="下一回合"]');
    await waitFor(async()=>await state()==='第 9 回合','following round');
    assert.ok(await run("!document.querySelector('.board-path')"));
    onlyMain();
    assert.deepEqual(errors,[]);
    console.log('PASS Boss route source, animation, scrub, directions, plan, full map and narrow layout');
    return;
  }
  if (process.argv.includes('--overview-only')) {
    const tab = n => click('.subtools [data-page="' + n + '"]');
    const snap = async (name, width = 1280, height = 850, theme = 'light') => {
      await shot('hub-overview-' + name, width, height, theme);
      const overflow = await run(`[...document.querySelectorAll(
        '.title,.stats,.inspector,.bond,.shop>button,.pool-page,.ban-detail,.roster,.combo,.recruit-actions'
      )].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)`);
      assert.deepEqual(overflow, [], name + ' component overflow: ' + overflow);
    };
    const query = value => run(`(() => {
      const q=document.querySelector('.filter input');
      q.focus();q.value=${JSON.stringify(value)};q.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await snap('desktop');
    await checkBoard('.overview .board');
    await snap('compact',1002,720,'dark');
    const fits = await run(`(() => {
      const p=document.querySelector('.inspector');
      return [p.scrollHeight-p.clientHeight,document.querySelector('.shop').getBoundingClientRect().bottom-innerHeight];
    })()`);
    assert.ok(fits.every(px => px <= 1), 'compact inspector and shop must fit ' + fits);
    await click('.bond');
    assert.equal(await run('document.querySelectorAll(".piece.related").length'),4);
    await shows('人档');
    assert.ok(await run("document.querySelector('.bond-readout').getBoundingClientRect().bottom<=document.querySelector('.inspector').getBoundingClientRect().bottom+1"));
    await click('.shop button');
    assert.ok(await run('!document.querySelector(".bond-readout")'));
    await click('.budget-pick');
    await shows('已选 1 名');
    assert.equal(await run('document.querySelector(".budgeted").innerText'),'已选');
    await snap('budget',360,740);
    const shelfTop = () => run("document.querySelector('.shop').getBoundingClientRect().top");
    const top = await shelfTop();
    await click('.shop button');
    assert.equal(await shelfTop(),top,'clearing the selection keeps the shelf still');
    await click('.shop button');
    await run("document.querySelector('.budget-pick').scrollIntoView({block:'center',behavior:'instant'})");
    await snap('budget-actions',360,740,'dark');
    await click('.plan-shortcut');
    await waitFor(()=>run('document.querySelectorAll(".market-shop [aria-pressed=true]").length===1'),'overview cart reaches planner');
    await run("window.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,code:'Digit1',key:'1'}))");
    await shows('已选 1 名');
    await click('.shop button');
    await click('.budget-pick');
    assert.ok(await run('!document.querySelector(".cart-count")'));
    await click('.shop button:nth-child(2)');
    await shows('将触发合成');
    assert.ok(await run('!document.querySelector(".budget-pick")'));
    await click('.compare');
    assert.equal(await run('document.querySelector(".bench > span b").innerText'),'4 / 10');
    await snap('trial',1280,850,'dark');
    await click('.exit-preview');
    assert.equal(await run('document.querySelector(".bench > span b").innerText'),'3 / 10');
    await snap('phone',360,740);
    assert.ok(await run("document.querySelector('.store').getBoundingClientRect().bottom<=document.querySelector('.inspector').getBoundingClientRect().top"));
    await tab(1);
    await snap('bans');
    await query('卡涅利安');
    await click('.retained .person');
    assert.ok(await run('!!document.querySelector(".plan-recruit")'));
    await click('.page-controls button:last-child');
    await shows('赛前候选');
    assert.equal(await run('document.querySelector(".filter input").value'),'卡涅利安');
    if (await run('!!document.querySelector(".retained .person")')) {
      await click('.retained .person');
      assert.ok(await run('!!document.querySelector(".calc-recruit")&&!document.querySelector(".quick-save,.plan-recruit")'));
    }
    await query('不存在');
    await shows('没有匹配');
    await click('.filter button');
    await click('.page-controls button:first-child');
    await snap('ban-small',360,760,'dark');
    await tab(2);
    await shows('渡桥');
    await snap('combos');
    await click('.combo-controls .segments button:last-child');
    await snap('combinations');
    await click('.combo-controls .segments button:first-child');
    const name = await run('document.querySelector(".combo .person:nth-of-type(2) b").textContent');
    await query(name);
    await click('.combo');
    assert.ok(await run('!!document.querySelector(".recruit-pair .calc-recruit")'));
    await snap('recruit',360,740,'dark');
    await click('.filter button');
    await click('.combo-caption button');
    await shows('4 本没有确定组合');
    assert.deepEqual(await run('[...document.querySelectorAll(".combo-levels button")].map(e=>e.innerText)'),['3 本','6 本']);
    await click('.combo-levels button');
    assert.deepEqual(await run('[...document.querySelectorAll(".combo strong")].map(e=>e.innerText)'),['3 本']);
    await click('.combo-caption button');
    await click('.combo-caption button');
    assert.equal(await run('document.querySelectorAll(".combo").length'),2);
    await click('.combo-controls .segments button:last-child');
    await snap('pager',1002,720,'dark');
    await run("document.documentElement.style.fontSize='20px'");
    await snap('large',360,780);
    onlyMain();
    assert.deepEqual(errors,[]);
    console.log('PASS overview, preview, bonds, bans and recruitment');
    return;
  }
  if (process.argv.includes('--layout-only')) {
    for (const [name,w,h,theme] of [
      ['desktop',1280,850,'light'], ['compact',1002,720,'dark'], ['tablet',860,840,'light'], ['phone',360,720,'dark']
    ]) {
      await shot('hub-layout-'+name,w,h,theme);
      await checkToolbar();
      await checkBoard('.overview .board');
      if (name === 'phone') await checkCollapsedFocus();
    }
    await click('[aria-label="设置"]');
    await waitFor(()=>run('!!document.querySelector(".listen-switch")'),'settings in collapsed layout');
    await click('dialog [aria-label="关闭"]');
    await run("document.documentElement.style.fontSize='20px'");
    for(const [w,h] of [[1002,720],[1222,800],[1440,960]]) {
      await shot('hub-layout-font-'+w,w,h,'light');
      await checkToolbar();
      await checkBoard('.overview .board');
    }
    await run("document.documentElement.style.fontSize=''");
    wc.setZoomFactor(1.25);
    await shot('hub-layout-zoom',1360,900,'light');
    await checkToolbar();
    await checkBoard('.overview .board');
    wc.setZoomFactor(1);
    await click('.board-expand');
    await shot('hub-layout-focus',1280,850,'dark');
    await checkBoard('.overview .board');
    assert.ok(await run("document.querySelector('.store').getClientRects().length===0"));
    assert.ok(await run("document.querySelector('.transport').getBoundingClientRect().bottom <= innerHeight"),'expanded view keeps replay controls in reach');
    await click('.terrain-toggle');
    await shot('hub-layout-grid',1280,850,'dark');
    assert.equal(await run("getComputedStyle(document.querySelector('.land')).opacity"), '0');
    await click('.terrain-toggle');
    await run("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))");
    assert.ok(await run("document.querySelector('.store').getClientRects().length>0"));
    await run("document.querySelector('.shop button').focus()");
    for(const type of ['keyDown','keyUp']) wc.sendInputEvent({type,keyCode:'Right'});
    await waitFor(()=>run('document.activeElement.matches(".shop button:nth-child(2)")'),'shop keyboard focus');
    await click('.shop button:nth-child(2)');
    assert.ok(await run("!!document.querySelector('.shop button[aria-pressed=true]')"));
    await click('.shop button:nth-child(2)');
    assert.ok(await run("!document.querySelector('.shop button[aria-pressed=true]')"));
    await click('.manual-open');
    await shot('hub-layout-manual',1280,850,'light');
    await checkBoard('.manual-board');
    await click('dialog [aria-label="关闭"]');
    assert.ok(await run("[...document.querySelectorAll('.ban-icon img')].every(el => el.naturalWidth && getComputedStyle(el).backgroundColor!=='rgba(0, 0, 0, 0)')"), 'ban icons have a contrasting backing');
    const faction = await run("document.querySelectorAll('.ban-icon')[1].title.split(' · ')[0]");
    await click('.ban-glance .ban-icon:nth-child(3)');
    await shot('hub-layout-bans',1280,850,'light');
    assert.equal(await run('document.querySelector(".bond-heading h2").innerText'),faction);
    for (const [group,name] of [[3,'tactics'],[9,'market'],[8,'tools']]) {
      await click('.page-nav [data-group="'+group+'"]');
      await shot('hub-layout-'+name,1280,850,'light');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS terrain, piece centers, zoom, toolbar, manual, focus mode, keyboard and navigation');
    return;
  }
  if (process.argv.includes('--tools-only')) {
    const snap = async (name, theme='light', width=1280, height=850) => {
      await shot('hub-tools-'+name,width,height,theme);
      const tooWide = await run(`[...document.querySelectorAll(
        '.lab-grid,.lab-input,.lab-target,.lab-report,.support-actions button,.support-library,.support-bonds,.library,.library-shell,.history-filters,.library-row'
      )].filter(el => el.scrollWidth > el.clientWidth + 1).map(el=>el.className)`);
      assert.deepEqual(tooWide,[],name+' panel overflow: '+tooWide);
    };
    const key = async keyCode => {
      wc.sendInputEvent({type:'keyDown', keyCode});
      if(keyCode==='Enter') wc.sendInputEvent({type:'char', keyCode:'\r'});
      wc.sendInputEvent({type:'keyUp',keyCode});
      await pause(90);
    };
    const count = selector => run('document.querySelectorAll('+JSON.stringify(selector)+').length');
    const focus = selector => run('document.querySelector('+JSON.stringify(selector)+').focus()');
    const ready = () => waitFor(()=>run('!!document.querySelector(".lab-totals")'),'DPS result');
    const dps = () => run('document.querySelector(".dps-num").innerText');
    await click('.page-nav [data-group="8"]');
    await click('[data-launch="8"]');
    await ready();
    const first = await dps();
    await snap('dps');
    await snap('short','light',1280,720);
    await click('.lab-report .text');
    await click('.skill-compare button[aria-pressed=false]');
    await ready();
    assert.notEqual(await dps(), first);
    assert.ok(await run('document.querySelector(".pinned").innerText.includes("%")'));
    await snap('pinned','dark');
    await click('.pinned button');
    await ready();
    assert.equal(await dps(),first);
    await click('.lab-input .segments button:last-child');
    await ready();
    await click('.lab-input .text');
    await ready();
    assert.ok(await count('.lab-bond'));
    await click('.lab-report .segments button:first-child');
    await ready();
    assert.equal(await count('.pinned'),0);
    await snap('dps-small','dark',360,740);
    await run('document.documentElement.style.fontSize="22px"');
    await snap('dps-large','light',390,750);
    await run('document.documentElement.style.fontSize=""');
    win.setContentSize(1280,850);
    await waitFor(()=>run('innerWidth > 1200'),'desktop support grid');
    const profile = 'hub.support.V3_1_1.v1';
    await run(`localStorage.removeItem('${profile}');sessionStorage.removeItem('${profile}')`);
    await click('.subtools [data-page="10"]');
    await waitFor(()=>run('!!document.querySelector(".support-person")'),'support ready');
    assert.equal(await count('.support-person'),142);
    await click('.support-search button:last-child');
    assert.equal(await count('.support-person'),75);
    await focus('.support-search input');
    await key('Down');
    await key('Right');
    assert.ok(await run('document.activeElement.matches(".support-cell:nth-child(2) .support-person")'));
    for (const i of [1,3,5,9,10,14,17,19,20,24]) await click('.support-cell:nth-child('+i+') .support-person');
    assert.equal(await count('.pending-ops button'),10);
    await focus('.pending-ops button');
    const topBeforeKeys = await run('document.querySelector("main").scrollTop');
    assert.equal(topBeforeKeys,0);
    await key('Down');
    assert.ok(await run(`(()=>{const grid=document.querySelector('.pending-ops');return grid.children[getComputedStyle(grid).gridTemplateColumns.split(' ').length]===document.activeElement && grid.scrollWidth<=grid.clientWidth+1})()`));
    await key('Up');
    assert.equal(await run('document.querySelector("main").scrollTop'),topBeforeKeys,'pending navigation preserves the page scroll');
    await click('.pending-ops button');
    assert.equal(await count('.pending-ops button'),9);
    await click('.gap-filter');
    assert.equal(await count('.support-bond-list button'), await count('.outstanding'));
    await run('document.querySelector(".pending-ops").scrollTop = 0');
    await pause(950);
    await waitFor(()=>run(`getComputedStyle(document.querySelector('.pending-ops'),'::-webkit-scrollbar-thumb').backgroundColor==='rgba(0, 0, 0, 0)' && !document.querySelector('.pending-ops[data-scrolling]')`),'pending scrollbar fades');
    await snap('support');
    assert.equal(await run(`localStorage.getItem('${profile}')`),null);
    await click('.support-bond-list button');
    assert.ok(await count('.support-person') < 75);
    await click('.support-heading .text');
    await click('.support-tabs button:nth-child(2)');
    await click('.support-heading .text');
    await click('.support-tabs button:last-child');
    assert.equal(await count('.support-person'),10);
    await click('.support-person');
    assert.ok(await run('document.querySelector(".remove-support").disabled'));
    await click('.support-save');
    assert.equal(await run(`JSON.parse(localStorage.getItem('${profile}')).pinned.length`),1);
    await click('.support-heading .text');
    assert.equal(await count('.support-person'),1);
    await click('.support-actions .text');
    assert.equal(await count('.support-person'),10);
    await snap('support-small','dark',360,740);
    await run('document.documentElement.style.fontSize="22px"');
    await snap('support-large','dark',390,750);
    await run(`document.documentElement.style.fontSize=""; localStorage.removeItem('${profile}');sessionStorage.removeItem('${profile}')`);
    win.setContentSize(1280,850);
    await pause(230);
    await click('.page-nav [data-group="0"]');
    await click('[aria-label="上一回合"]');
    await shows('第 7 回合');
    const location = await run('document.querySelector(".timeline input").value');
    await run("localStorage.removeItem('hub.pin.v1.sample.0')");
    // Synthetic filenames only. Replay loading still uses the actual bundled example.
    ipcMain.removeHandler('hub:recent');
    const titles = ['夕_灵巧_通关','复奏_迅捷_R12止步','风丸_R8未判定','哈洛德_坚守_通关_2'];
    const examples=Array.from({length:26},(_,i)=>({
      file:'2026-12-'+String(30-i).padStart(2,'0')+'_20-16-32_'+titles[i%4]+'.jsonl',
      key:'test'+i,time:Date.UTC(2026,11,30-i)
    }));
    examples[4].file='自定义回放.jsonl';
    ipcMain.handle('hub:recent',()=>examples);
    await click('.page-nav button:last-child');
    await waitFor(()=>run('!!document.querySelector(".history-result[data-win=true]")'),'history names');
    const search = q => run(`(()=>{const f=document.querySelector('.library-query input'); f.value=${JSON.stringify(q)}; f.dispatchEvent(new Event("input",{bubbles:true}))})()`);
    const filter = n => click('.history-filters button:nth-child('+n+')');
    await search('单人 规程');
    assert.equal(await count('.library .sample'),1);
    await click('.library .pin');
    await click('[aria-label="清空搜索"]');
    await snap('library');
    await filter(2);
    await click('.library-more');
    assert.equal(await count('.library .sample'),26);
    const outcome = value => run(`(()=>{const s=document.querySelector('.history-outcome');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    for (const [value, total] of [['止步',7],['未判定',6],['通关',12],['未开局',0]]) {
      await outcome(value);
      assert.equal(await count('.library .sample'),total);
    }
    await outcome('');
    await search('复奏 止步');
    assert.equal(await count('.library .sample'),7);
    await search('');
    await run(`(()=>{const s=document.querySelector('.history-filters [aria-label="本地回放排序"]');s.value='old';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    assert.equal(await run('document.querySelector(".library .sample").title'),examples[25].file);
    await filter(5);
    await snap('examples','dark',1080,740);
    assert.equal(await count('.library .sample'),6);
    assert.ok(await run(`(()=>{const n=document.querySelector('.history-filters [aria-pressed=true]');const r=getComputedStyle(n.parentElement,'::before');return Math.abs(new DOMMatrix(r.transform).m41 - n.offsetLeft)<1 && Math.abs(parseFloat(r.width)-n.offsetWidth)<1})()`));
    await filter(4);
    assert.equal(await count('.library .continue'),await count('.library .sample'));
    await filter(1);
    await snap('library-small','dark',360,740);
    await run('document.documentElement.style.fontSize="22px"');
    await snap('library-large','light',390,750);
    await run('document.documentElement.style.fontSize=""');
    await filter(3);
    await search('置顶 R7');
    await focus('.library-query input');
    await key('Down');
    await key('Right');
    assert.ok(await run('document.activeElement.matches(".continue")'));
    await key('Enter');
    await shows('第 7 回合');
    assert.equal(await run('document.querySelector(".timeline input").value'),location);
    await run("localStorage.removeItem('hub.pin.v1.sample.0')");
    assert.deepEqual(errors,[]);
    console.log('PASS DPS compare/restore, support drafts, shortcuts, replay sorting, pins, resume and layout');
    return;
  }
  if (process.argv.includes('--planning-only')) {
    const group = n => click('.page-nav [data-group="'+n+'"]');
    const tool = n => click('.subtools [data-page="'+n+'"]');
    const key = async keyCode => {
      wc.sendInputEvent({ type: 'keyDown', keyCode });
      if (keyCode === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: '\r' });
      wc.sendInputEvent({ type: 'keyUp', keyCode });
      await pause(90);
    };
    const snap = async (name, theme='light', width=1280, height=850) => {
      await shot('hub-planning-'+name,width,height,theme);
      assert.ok(await run(`[...document.querySelectorAll('.tactic-panel,.market-card,.cycle-card,.wave-columns>section,.layer-record,.rounds')].every(
        e=>e.scrollWidth<=e.clientWidth+1)`),name+' panel width');
    };
    await group(3);
    await shows('出怪额度');
    await snap('waves');
    await run('document.querySelector(".rounds [aria-pressed=true]").focus()');
    await key('Right');
    await key('Enter');
    assert.ok(await run('document.querySelector(".wave-list h2").innerText.includes("第 9 回合")'));
    assert.equal(await run('document.querySelector(".tool-title select").value'),'8');
    await click('.quota-rounds button');
    await shows('第 1 回合');
    await click('.wave-chart .text');
    await click('.rounds button:last-child');
    await shows('第 15 回合');
    await snap('waves-dark','dark',1080,760);
    await snap('waves-small','light',360,740);
    await tool(4);
    await click('.layer-record summary');
    await shows('本轮增加');
    await snap('layers-small','dark',360,740);
    await click('.layer-filter button:nth-child(2)');
    assert.ok(await run('!document.querySelector(".layer-record[data-active=false]")'));
    await snap('layers');
    await tool(5);
    await snap('aura','dark');
    await tool(7);
    await shows('帕拉斯');
    await snap('boss');
    await group(9);
    await shows('本局牌库');
    await snap('market');
    await snap('market-short','light',1280,720);
    assert.ok(await run('document.querySelector(".chances .route-row b").getBoundingClientRect().bottom <= innerHeight'), 'odds visible on a short screen');
    await click('.hunt-summary button:first-child');
    assert.equal(await run('document.querySelectorAll(".hunt-rows button").length'),9);
    await click('.hunt-filter');
    assert.equal(await run('document.querySelectorAll(".hunt-rows button").length'),5);
    await click('.hunt-rows button:nth-child(3)');
    await waitFor(()=>run('document.querySelector(".market-nav select").value==="9"'),'target history');
    await click('.hunt-back');
    await waitFor(()=>run('document.querySelector(".market-nav select").value==="8"'),'restored round');
    await click('.hunt-summary button:first-child');
    assert.equal(await run('document.querySelectorAll(".pool-list .pool-row").length'),88);
    await click('.advice-banner button');
    await shows('目标已加入预算');
    assert.equal(await run('document.querySelector(".balance b").innerText'),'9');
    await group(3);
    await group(9);
    await shows('预选后余 17');
    await click('.purchase .line button');
    await click('.market-shop button:nth-child(2)');
    await shows('将触发合成');
    await click('.market-guide summary');
    await click('.guide-rounds button:nth-child(8)');
    assert.equal(await run('document.querySelector(".guide-note input").getAttribute("aria-label")'),'第8回合计划');
    await snap('guide','dark',1160,830);
    await click('.market-guide summary');
    for (const sign of [-1,1,0]) {
      await click('.stock-order');
      const stock = await run('[...document.querySelectorAll(".pool-list button>b")].map(b=>Number(b.textContent))');
      if (sign) assert.deepEqual(stock,[...stock].sort((a,b)=>sign*(a-b)));
    }
    await run('document.querySelector(".market-search input").focus()');
    await key('Down');
    await key('Down');
    assert.ok(await run('document.activeElement.matches(".pool-list .pool-row:nth-child(2)")'));
    await key('Enter');
    await waitFor(()=>run('document.activeElement.matches("[aria-pressed=true]")'),'keyboard target');
    await snap('market-small','dark',360,740);
    await run('document.documentElement.style.fontSize="20px"');
    await snap('market-font','light',1080,760);
    assert.ok(await run('document.querySelector(".stock-order").getBoundingClientRect().height<40'), 'single line header');
    await run('document.documentElement.style.fontSize=""');
    await tool(11);
    await shows('回放货架');
    await snap('cycle');
    await click('.basket-switch button');
    await snap('basket','dark',360,740);
    win.setContentSize(1280,850);
    await pause(200);
    await group(3);
    await tool(6);
    await click('.open-library');
    const sample = '.library .sample[title$="v3_1_1-multi-full.jsonl"]';
    await waitFor(()=>run('!!document.querySelector('+JSON.stringify(sample)+')'),'cooperative sample');
    await click(sample);
    await shows('协防顺序');
    await snap('assist','dark');
    await tool(7);
    await snap('coop-boss');
    await waitFor(()=>run('!!document.querySelector(".damage-view select")'),'filter by player');
    {
      await run(`(() => {
        const filter=document.querySelector('.damage-view select');
        filter.selectedIndex=1;
        filter.dispatchEvent(new Event('change',{bubbles:true}));
      })()`);
      assert.ok(await run(`[...document.querySelectorAll(".damage-name .figure")].every(el =>
        el.innerText===document.querySelector(".damage-view select").value+"P")`));
    }
    await group(9);
    await run(`(() => {
      const nav=document.querySelector('.market-nav select');
      nav.value='8';
      nav.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await shows('本局牌库');
    assert.ok(await run('!!document.querySelector(".pool-browser:not(.solo)")'));
    await snap('coop-market','light',1002,740);
    await snap('coop-market-small','dark',360,740);
    await run('document.querySelector(".pool-browser").scrollIntoView()');
    await snap('coop-pool','dark',360,740);
    assert.deepEqual(errors,[]);
    console.log('PASS planning, previews, budget, sorting, keyboard and cooperative reports');
    return;
  }
  if (process.argv.includes('--settings-only')) {
    const snap = async (name,theme='light',w=1280,h=850) => {
      await shot('hub-pref-'+name,w,h,theme);
      const over = await run(`[...document.querySelectorAll('.settings-panel,.settings-nav,.settings-nav button,.pref-content,.pref-group,.pref-columns,.hex-row,.theme-modes,.theme-modes button,.option-row,.color-editor,.color-heading,.tone-unit,.shortcut-page,.settings-links,.settings-panel .actions')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className||e.innerText)`);
      assert.deepEqual(over,[],name+' overflows: '+over);
      assert.ok(await run(`(()=>{const b=document.querySelector('.settings-panel .primary'),r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()`));
    };
    const tab = n=>click('.settings-nav button:nth-child('+n+')');
    const input = (s,v)=>run(`(()=>{const field=document.querySelector(${JSON.stringify(s)});field.value=${JSON.stringify(v)};field.dispatchEvent(new Event("input",{bubbles:true}))})()`);
    const look = ()=>run("JSON.parse(localStorage.getItem('hub.look.v1'))");
    const storage = ()=>run("['strategy','appearance','hub.calm','hub.compact','hub.autoListen'].map(k=>localStorage.getItem(k))");
    await click('.preferences-row [aria-label="设置"]');
    await waitFor(()=>run('!!document.querySelector(".general-page")'),'preferences open');
    await tab(2);
    await click('.palette-reset');
    await click('.settings-panel .primary');
    await click('.preferences-row [aria-label="设置"]');
    await snap('general');
    const original = await storage();
    await click('.theme-modes [data-mode=dark]');
    await waitFor(()=>nativeTheme.themeSource==='dark','dark appearance');
    await click('.pref-switch[aria-label="紧凑布局"]');
    await click('.pref-switch[aria-label="减少动效"]');
    await click('.listen-switch');
    await click('.coin-step button:last-child');
    await waitFor(()=>run('document.documentElement.hasAttribute("data-calm") && document.documentElement.hasAttribute("data-compact")'),'density and motion');
    await snap('dark','dark',1080,750);
    await click('.settings-panel .actions button:nth-child(2)');
    await pause(180);
    assert.deepEqual((await storage()).slice(0,4),original.slice(0,4));
    await click('.theme-modes [data-mode=system]');
    await waitFor(()=>nativeTheme.themeSource==='system','follow system');
    await snap('small','light',360,740);
    await run('document.documentElement.style.fontSize="22px"');
    await snap('large','dark',390,750);
    await run('document.documentElement.style.fontSize=""');
    await tab(3);
    await snap('links');
    await tab(4);
    await snap('keys','dark',1120,770);
    await input('.shortcut-search input','Ctrl+I');
    assert.equal(await run('document.querySelectorAll(".key-list>div").length'),1);
    assert.match(await run('document.querySelector(".key-list").innerText'),/AI 代打/);
    await click('.shortcut-search button');
    await snap('keys-small','light',360,720);
    await tab(5);
    await snap('about','light',1080,720);
    await run("localStorage.removeItem('hub.look.v1.saved')");
    await tab(2);
    const initial=await look();
    await input('.custom-color input','#872adc');
    assert.equal((await look()).color,'#872adc');
    await click('.palette-reset');
    await input('.hex-field input','AB');
    assert.ok(await run('!!document.querySelector(".hex-error")'));
    assert.deepEqual(await look(), initial);
    for(const name of ['冰川蓝','暮光橙','鸢尾紫']){
      await click('.colors [aria-label="'+name+'"]');
      await click('.color-heading button');
    }
    await click('.my-looks [aria-label="重命名主题 1"]');
    await input('.theme-rename input','日常');
    await click('.theme-rename [type=submit]');
    await tab(1);
    await tab(2);
    assert.equal(await run('document.querySelector(".my-looks .theme-name").innerText'),'日常');
    await click('.colors [aria-label="翡翠绿"]');
    await snap('palette');
    await snap('palette-dark','dark',1110,740);
    await run('document.documentElement.style.fontSize="22px"');
    await snap('palette-large','light',360,740);
    await run('document.documentElement.style.fontSize=""');
    await click('.my-looks button[aria-label="删除主题 1"]');
    assert.equal(await run('document.querySelectorAll(".my-looks>div").length'),2);
    await click('.undo-theme');
    assert.equal(await run('document.querySelectorAll(".my-looks>div").length'),3);
    await click('.my-looks button');
    assert.deepEqual(await look(),{color:'#007aff',radius:16,opacity:92,size:16});
    for(let i=0;i<3;i++) await click('.my-looks button[aria-label="删除主题 1"]');
    await click('.colors [aria-label="石墨黑"]');
    await tab(1);
    await tab(2);
    await click('.settings-panel .actions button:nth-child(2)');
    assert.deepEqual(await look(),initial);
    await click('.settings-panel .primary');
    assert.deepEqual(errors,[]);
    console.log('PASS settings, appearance, search, filters, reset, saved looks, delete undo and layout');
    return;
  }
  if (process.argv.includes('--startup-only')) {
    await reviewStartup();
    assert.deepEqual(errors, []);
    return;
  }
  if (process.argv.includes('--coop-only')) {
    await run("window.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,code:'KeyI'}))");
    await shows('AI 代打');
    await reviewCoop();
    assert.deepEqual(errors, []);
    console.log('PASS offline coop UI');
    return;
  }
  if (process.argv.includes('--assistant-only')) {
    await run("window.dispatchEvent(new KeyboardEvent('keydown',{ctrlKey:true,code:'KeyU'}))");
    await shows('自动倒转');
    await waitFor(() => run('document.querySelectorAll(".task-grid button").length>100'), 'quick roster ready');
    await click('.roster-filters button[aria-label="3 阶"]');
    assert.ok(await run(`document.querySelectorAll('.task-grid button').length>0 &&
      [...document.querySelectorAll('.task-grid .rank')].every(el=>el.dataset.tier==='3')`));
    await click('.task-grid button:enabled');
    await click('.roster-filters button:last-child');
    assert.equal(await run("document.querySelectorAll('.task-grid button').length"),1);
    await click('.roster-filters button:first-child');
    await click('.task-grid button:enabled');
    await click('.task-grid button:enabled:not([aria-pressed=true])');
    await shot('hub-quick', 1320, 850, 'light');
    await shot('hub-quick-narrow', 360, 740, 'dark');
    await click('.quick-selection button:last-child');
    await shows('倒转名单 · 0');
    win.setContentSize(1280,850);
    await pause(300);
    await reviewAssistant();
    assert.deepEqual(errors, []);
    console.log('PASS embedded cycle workspace');
    return;
  }
  await shot('hub-light', 1280, 850, 'light');
  assert.ok(await run("document.querySelector('.store .shop').getBoundingClientRect().bottom <= innerHeight"), 'store fits on desktop');
  await click('.palette-button');
  await waitFor(()=>run('!!document.querySelector("dialog .colors")'),'palette visible');
  await click('.colors [aria-label="翡翠绿"]');
  await waitFor(()=>run("JSON.parse(localStorage.getItem('hub.look.v1')).color==='#00896b'"),'green palette');
  await shot('hub-palette',1280,850,'light');
  await run(`(()=>{const hex=document.querySelector('.hex-field input');hex.value='#ffdd11';hex.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await waitFor(()=>run("JSON.parse(localStorage.getItem('hub.look.v1')).color==='#ffdd11'"),'custom palette');
  await shot('hub-palette-small',360,720,'dark');
  assert.ok(await run("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+1"));
  assert.ok(await run(`(() => {
    const button=document.querySelector('dialog .primary'), r=button.getBoundingClientRect();
    return r.bottom<=innerHeight && button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
  })()`), 'palette footer is reachable');
  await run(`(async () => {
    for (const slider of document.querySelectorAll('.color-slider input')) {
      slider.value=slider.max;
      slider.dispatchEvent(new Event('input', {bubbles:true}));
      await Promise.resolve();
    }
  })()`);
  const currentLook = () => run("JSON.parse(localStorage.getItem('hub.look.v1'))");
  const custom = {color:'#ffdd11', radius:24, opacity:100, size:20};
  assert.deepEqual(await currentLook(),custom);
  await click('.color-heading button');
  await waitFor(()=>run("!!document.querySelector('.my-looks button')"), 'save current appearance');
  await click('.palette-reset');
  await click('.my-looks button');
  assert.deepEqual(await currentLook(),custom);
  await click('.my-looks button[aria-label="删除主题 1"]');
  assert.equal(await run("document.querySelectorAll('.my-looks button').length"),0);
  await click('.palette-reset');
  assert.deepEqual(await currentLook(),{color:'#007aff',radius:16,opacity:92,size:16});
  await click('dialog .primary');
  await shot('hub-desktop-dark',1280,850,'dark');
  if(process.argv.includes('--palette-only')){
    await shot('hub-desktop-narrow',1002,720,'light');
    await shot('hub-small-dark',360,720,'dark');
    await click('[aria-label="切换侧栏"]');
    await shot('hub-drawer',390,760,'light');
    assert.deepEqual(errors,[]);
    return;
  }
  // An overflowing main pane must leave the title bar stationary.
  await shot('hub-scroll-idle', 1120, 560, 'light');
  const paneState = () =>
    run(`[...document.querySelectorAll('.sidebar .tools-scroll, .shell > main')].map(el => ({
      width: el.clientWidth,
      top: el.scrollTop,
      thumb: getComputedStyle(el, '::-webkit-scrollbar-thumb').backgroundColor
    }))`);
  assert.equal(await run("document.querySelectorAll('.page-nav button').length"), 7);
  const idle = await paneState();
  const clear = 'rgba(0, 0, 0, 0)';
  assert.deepEqual(
    idle.map((p) => p.thumb),
    [clear, clear],
  );
  const anchors = () =>
    run(
      `[...document.querySelectorAll('.brand,.source-nav,.open-library,.preferences-row')].map(el=>el.getBoundingClientRect().top)`,
    );
  const fixed = await anchors();
  assert.equal(fixed.length, 4);
  for (const [i, selector] of ['.tools-scroll', 'main'].entries()) {
    if (await run(`document.querySelector('${selector}').scrollHeight<=document.querySelector('${selector}').clientHeight`)) continue;
    await run(`document.querySelector('${selector}').scrollTop = 48`);
    await waitFor(async () => (await paneState())[i].thumb !== clear, selector + ' scroll hint');
    const active = await paneState();
    assert.ok(active[i].top > 0);
    assert.deepEqual(await anchors(), fixed);
    assert.equal(active[1 - i].thumb, clear);
    assert.equal(active[i].width, idle[i].width);
    // Flush the hidden compositor before saving the active frame.
    await wc.capturePage();
    await pause(120);
    const image = await wc.capturePage();
    fs.writeFileSync('shots/hub-scroll-' + i + '.png', image.toPNG());
    await waitFor(async () => (await paneState())[i].thumb === clear, selector + ' auto hide');
    assert.equal((await paneState())[i].width, idle[i].width);
  }
  await run("document.querySelectorAll('.tools-scroll,main').forEach(el => el.scrollTop = 0)");
  win.setContentSize(1280, 850);
  await pause(250);
  const press = async (keyCode, modifiers = []) => {
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode, modifiers });
    await pause(80);
  };
  const searchFor = async (text) => {
    await waitFor(() => run('document.activeElement.matches(".finder-field input")'), 'finder focus');
    await run(
      `(()=>{const q=document.activeElement;q.value=${JSON.stringify(text)};q.dispatchEvent(new Event('input',{bubbles:true}))})()`,
    );
  };
  const find = async (text) => {
    await press('K', ['control']);
    await searchFor(text);
  };
  const accept = () => press('Enter');
  const scrollHint = async (selector) => {
    const node = 'document.querySelector(' + JSON.stringify(selector) + ')';
    const thumb = () => run('getComputedStyle(' + node + ', "::-webkit-scrollbar-thumb").backgroundColor');
    assert.equal(await thumb(), clear);
    await run(node + '.scrollTop=66');
    await waitFor(async () => (await thumb()) !== clear, selector + ' reveal');
    assert.ok(await run(node + '.scrollTop>0'));
    assert.ok(await run('!document.querySelector("main[data-scrolling],.tools-scroll[data-scrolling]")'));
    await run(node + '.scrollTop=0');
    await waitFor(async () => (await thumb()) === clear, selector + ' fade');
  };
  await find('');
  await shot('hub-commands', 1280, 850, 'dark');
  await scrollHint('.finder-list');
  await press('Down');
  assert.match(await run('document.querySelector(".current .finder-name").innerText'), /Ban/);
  await searchFor('没有这个结果');
  assert.ok(await run('!!document.querySelector(".no-match")'));
  await searchFor('渡桥');
  await accept();
  await shows('本局牌库');
  assert.match(await run('document.querySelector(".target-op").innerText'), /渡桥/);
  await click('[aria-label="下一名干员"]');
  await find('渡桥');
  await accept();
  assert.match(await run('document.querySelector(".target-op").innerText'), /渡桥/);
  await find('r7');
  await accept();
  await shows('第 7 回合');
  await find('第8回合');
  await accept();
  await shows('第 8 回合');
  await click('.open-finder');
  await searchFor('设置');
  await accept();
  assert.equal(await run('document.querySelector("#heading").innerText'), '设置');
  await press('Escape');
  await waitFor(() => run('!document.querySelector("dialog").open'), 'close settings');
  const initialAt = await run('document.querySelector(".timeline input").value');
  await click('[aria-label="上一回合"]');
  await shows('第 7 回合');
  const resumeAt = await run('document.querySelector(".timeline input").value');
  await run("localStorage.removeItem('hub.pin.v1.sample.0')");
  await click('.open-library');
  await searchFor('单人 规程');
  assert.equal(await run('document.querySelectorAll(".library .sample").length'), 1);
  await click('.library .pin');
  await click('[aria-label="清空搜索"]');
  await shot('hub-library', 1250, 805, 'light');
  await click('.library .sample[aria-current="true"]');
  await shows('第 8 回合');
  await click('.open-library');
  await searchFor('置顶 r7');
  await shot('hub-library-compact', 360, 740, 'dark');
  assert.ok(
    await run(
      'document.querySelector(".library").scrollWidth<=document.querySelector(".library").clientWidth',
    ),
  );
  assert.equal(await run('document.querySelector(".library .continue").innerText'), 'R7');
  await searchFor('规程');
  await click('.library .pin');
  await click('.library .continue');
  await shows('第 7 回合');
  assert.equal(await run('document.querySelector(".timeline input").value'), resumeAt);
  win.setContentSize(1280, 850);
  await pause(220);
  await click('[aria-label="下一回合"]');
  await shows('第 8 回合');
  assert.equal(await run('document.querySelector(".timeline input").value'), initialAt);
  await click('.event-open');
  await waitFor(
    () => run('document.querySelector(".event-dialog .current .finder-name")?.textContent==="第 8 回合"'),
    'events open near board',
  );
  await shot('hub-events', 1250, 810, 'light');
  await searchFor('升本');
  await click('.event-tabs button:nth-child(3)');
  assert.equal(await run('document.querySelector(".finder-field input").value'), '升本');
  assert.equal(await run('document.querySelectorAll(".event-dialog [role=option]").length'), 5);
  await shot('hub-events-compact', 360, 740, 'dark');
  await accept();
  assert.equal(await run('document.querySelector(".timeline input").value'), '27');
  await press('G', ['control']);
  await searchFor('第8回合');
  await accept();
  assert.equal(await run('document.querySelector(".timeline input").value'), initialAt);
  win.setContentSize(1250, 810);
  await pause(280);
  const notes = async () => {
    await press('M', ['control']);
    await waitFor(() => run('document.activeElement.matches(".mark-edit input")'), 'bookmark editor');
  };
  const mark = async (text) => {
    await run(
      `(()=>{const input=document.querySelector('.mark-edit input');input.value=${JSON.stringify(text)};input.dispatchEvent(new Event('input',{bubbles:true}))})()`,
    );
    await click('.mark-edit .primary');
    assert.equal(await run('document.querySelector(".mark-edit .primary").innerText'), '已标记');
  };
  await notes();
  // A previous interrupted check may have left sample marks in the test profile.
  while (await run('!!document.querySelector(".mark-delete")')) await click('.mark-delete');
  await mark('买风丸前');
  await press('Escape');
  assert.ok(await run('!!document.querySelector(".bookmark-dot")'));
  await click('[aria-label="下一回合"]');
  await shows('第 9 回合');
  await click('.marks-open');
  await mark('换人之后');
  await click('.mark-vs');
  await shot('hub-marks', 1250, 810, 'light');
  assert.match(await run('document.querySelector(".mark-diff").innerText'), /金币/);
  assert.match(await run('document.querySelector(".mark-diff").innerText'), /精锐·陨星/);
  await shot('hub-marks-compact', 360, 720, 'dark');
  await click('.mark-board summary');
  await click('.mark-board .piece[title^="折桠"]');
  const markPos = () => run('document.querySelector(".mark-board .piece[aria-pressed=true]").style.top');
  assert.equal(await markPos(), '30%');
  await click('.mark-switch button:first-child');
  assert.equal(await markPos(), '50%');
  await run('document.querySelector(".mark-board").scrollIntoView({block:"center"})');
  await shot('hub-mark-board', 360, 720, 'dark');
  await click('.mark-switch button:last-child');
  await click('.mark-board .piece[title^="冻河"]');
  assert.match(await run('document.querySelector(".mark-route").innerText'), /未上场/);
  await click('.mark-board summary');
  assert.ok(
    await run('document.querySelector(".notes").scrollWidth<=document.querySelector(".notes").clientWidth'),
  );
  await click('.mark-row[data-here=true] .mark-delete');
  await click('.mark-label button');
  assert.equal(await run('document.querySelectorAll(".mark-row").length'), 2);
  await click('.mark-row[data-here=true] .mark-delete');
  await click('.report-switch');
  await waitFor(() => run('document.activeElement.matches(".trend-control")'), 'trend focused');
  await press('Left');
  assert.match(await run('document.querySelector(".trend-position").innerText'), /第 8 回合/);
  await shot('hub-trend-compact', 360, 720, 'dark');
  assert.ok(
    await run('document.querySelector(".notes").scrollWidth<=document.querySelector(".notes").clientWidth'),
  );
  await shot('hub-trend', 1250, 810, 'light');
  await click('.trend-metrics button:last-child');
  assert.equal(await run('document.querySelectorAll(".trend-leaks .trend-dot").length'), 12);
  assert.match(await run('document.querySelector(".battle-review").innerText'), /击杀\s*29/);
  await click('.check-run');
  await waitFor(
    () => run('!!document.querySelector(".battle-check strong,.battle-review [role=alert]")'),
    'compare observed and simulated leaks', 400,
  );
  assert.match(await run('document.querySelector(".battle-check").innerText'), /与记录相同/);
  await shot('hub-battle-review', 360, 740, 'dark');
  await click('.audit-all');
  await waitFor(() => run('document.querySelectorAll(".estimate-dot").length>=2'), 'batch review started');
  await click('.audit-all');
  await waitFor(
    () => run('document.querySelector(".audit-all")?.textContent==="整局复核"'),
    'stopped review',
  );
  const finished = await run('document.querySelectorAll(".estimate-dot").length');
  assert.ok(finished >= 2 && finished < 12);
  await click('.audit-all');
  for (
    let i = 0;
    i < 600 &&
    (await run(
      '!!document.querySelector(".audit-all")&&!document.querySelector(".battle-review [role=alert]")',
    ));
    i++
  )
    await pause(150);
  assert.equal(await run('document.querySelectorAll(".estimate-dot").length'), 12);
  assert.match(await run('document.querySelector(".audit-progress").innerText'), /平均绝对误差 0 只/);
  await shot('hub-audit', 1250, 810, 'light');
  await run(
    '(()=>{const n=document.querySelector(".trend-control");n.value="2";n.dispatchEvent(new Event("input",{bubbles:true}))})()',
  );
  assert.ok(
    await run(
      'document.querySelector(".trend-detail").innerText.includes("缺少完整结算")&&!document.querySelector(".battle-check")',
    ),
  );
  await run(
    '(()=>{const n=document.querySelector(".trend-control");n.value="7";n.dispatchEvent(new Event("input",{bubbles:true}))})()',
  );
  win.setContentSize(1250, 810);
  await pause(240);
  const choose = dialog.showSaveDialog;
  const tmp = fs.mkdtempSync('shots/report-');
  const file = tmp + '/check.txt';
  try {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
    const exportCheck = async (text) => {
      await click('.trend-save button');
      await waitFor(
        () => run('document.querySelector(".trend-save").innerText.includes(' + JSON.stringify(text) + ')'),
        text,
      );
    };
    await exportCheck('已保存战报');
    const output = fs.readFileSync(file, 'utf8');
    assert.ok(output.includes('卫戍协议') && !output.includes('买风丸前') && !output.includes('.jsonl'));
    assert.equal(output.trim().split('\n').length, 18);
    assert.ok(output.includes('本机漏怪') && output.split('\n')[10].trim().endsWith('\t29\t0\t0'));
    await exportCheck('文件已存在');
    assert.equal(fs.readFileSync(file, 'utf8'), output);
    dialog.showSaveDialog = async () => ({ canceled: true });
    await exportCheck('仅含回合统计');
  } finally {
    dialog.showSaveDialog = choose;
    if (fs.existsSync(file)) fs.unlinkSync(file);
    fs.rmdirSync(tmp);
  }
  await click('.trend-metrics button:nth-child(2)');
  assert.ok(await run('!!document.querySelector(".trend-hp")'));
  await click('.report-switch');
  assert.equal(await run('document.querySelectorAll(".mark-row").length'), 1);
  await press('Escape');
  await find('战报');
  await accept();
  await click('.trend-actions button:last-child');
  await shows('第 9 回合');
  assert.equal(await run('document.querySelector(".timeline input").value'), '277');
  await find('买风丸前');
  await accept();
  await shows('第 8 回合');
  assert.equal(await run('document.querySelector(".timeline input").value'), initialAt);
  win.setContentSize(1280, 850);
  await pause(300);
  await click('.open-library');
  await click('.sample[aria-current=true]');
  await waitFor(() => run('!!document.querySelector(".marks-open.marked")'), 'marks restored');
  await notes();
  assert.equal(await run('document.querySelector(".mark-edit input").value'), '买风丸前');
  await click('.mark-delete');
  await press('Escape');
  assert.ok(await run('!document.querySelector(".bookmark-dot")'));
  await press('H', ['control']);
  await searchFor('驱逐者警棍');
  await accept();
  await waitFor(() => run('document.querySelector("#heading").innerText==="驱逐者警棍"'), 'gear history');
  await press('Backspace');
  await searchFor('风丸');
  await accept();
  await waitFor(() => run('document.querySelector("#heading").innerText==="风丸"'), 'operator history');
  await shot('hub-shelf', 1270, 840, 'light');
  await click('.shelf-top [aria-pressed]');
  await run('document.querySelector(".finder-field input").focus()');
  await searchFor('第8回合');
  await shot('hub-shelf-compact', 360, 740, 'dark');
  assert.ok(await run('document.querySelector(".shelf-dialog").clientHeight < innerHeight * .58'));
  assert.ok(
    await run(
      'document.querySelector(".shelf-dialog").scrollWidth<=document.querySelector(".shelf-dialog").clientWidth',
    ),
  );
  await accept();
  await shows('第 8 回合');
  await waitFor(
    () => run('!!document.querySelector(".shop button[aria-pressed=true]")'),
    'restore exact slot',
  );
  assert.equal(await run('document.querySelector(".shop [aria-pressed=true] strong").innerText'), '风丸');
  assert.equal(await run('document.querySelector(".timeline input").value'), initialAt);
  await click('.shelf-open');
  assert.equal(await run('document.querySelector("#heading").innerText'), '风丸');
  await press('Escape');
  await click('.shop-focus');
  await find('驱逐者警棍');
  await accept();
  assert.equal(await run('document.querySelector("#heading").innerText'), '驱逐者警棍');
  await press('Escape');
  win.setContentSize(1280, 850);
  await pause(300);
  onlyMain();
  await click('.simulate');
  for (let i = 0; i < 320; i++) {
    if (await run('!!document.querySelector(".forecast-results, .forecast-wait[role=alert]")')) break;
    await pause(100);
  }
  assert.ok(
    await run('!!document.querySelector(".forecast-results")'),
    await run('document.querySelector("dialog").innerText'),
  );
  assert.match(await run('document.querySelector(".forecast-lead").innerText'), /3\.25/);
  await shot('hub-forecast', 1280, 850, 'light');
  await shot('hub-forecast-compact', 360, 720, 'dark');
  await click('.forecast .segments button:nth-child(2)');
  await shot('hub-damage-compact', 360, 720, 'dark');
  assert.match(await run('document.querySelector(".unit-metrics").innerText'), /风丸/);
  assert.match(await run('document.querySelector(".unit-metrics").innerText'), /3行4列/);
  await click('.forecast .segments button:last-child');
  assert.equal(
    await run(
      'getComputedStyle(document.querySelector(".forecast .segments")).getPropertyValue("--count").trim()',
    ),
    '4',
  );
  assert.match(await run('document.querySelector(".unit-metrics").innerText'), /平均承伤/);
  assert.ok(
    await run(
      'document.querySelector(".forecast").scrollWidth <= document.querySelector(".forecast").clientWidth',
    ),
  );
  await click('dialog [aria-label="关闭"]');
  await click('.simulate');
  await click('.forecast-wait button');
  await waitFor(() => run('!document.querySelector("dialog").open'), 'cancel forecast');
  assert.ok((await run('window.hub.simulate({step:0,revision:-1})')).error);
  win.setContentSize(1280, 850);
  await pause(280);
  onlyMain();
  const zoomKey = async (keyCode, expected, shift = false) => {
    const modifiers = shift ? ['control', 'shift'] : ['control'];
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode, modifiers });
    await waitFor(
      () => Math.abs(wc.getZoomFactor() - expected) < 0.001,
      'zoom ' + keyCode + ' to ' + expected,
    );
  };
  const initialWidth = await run('innerWidth');
  await zoomKey('=', 1.1);
  await zoomKey('=', 1.2, true);
  await waitFor(() => run('innerWidth').then((w) => w < initialWidth * 0.85), 'zoomed viewport');
  await shot('hub-zoom', 1280, 850, 'dark');
  await zoomKey('-', 1.1);
  await zoomKey('0', 1);
  await zoomKey('numadd', 1.1);
  await zoomKey('numsub', 1);
  assert.equal(await run('document.querySelectorAll(".piece .rank").length'), 8);
  assert.equal(await run('document.querySelector(".shop .rank").innerText'), 'III');
  assert.equal(await run('document.querySelectorAll(".bench .rank").length'), 3);
  const page = async (i) => {
    if (!(await run('!!document.querySelector(".page-nav")'))) await click('[aria-label="切换侧栏"]');
    const id = i-1;
    const group = [[0,1,2],[3,4,5,6,7],[9,11],[13],[12],[8,10]].find(g=>g.includes(id));
    await click('.page-nav [data-group="'+group[0]+'"]');
    if(group[0]===8) await click('[data-launch="'+id+'"]');
    else if(id!==group[0]) await click('.subtools [data-page="'+id+'"]');
    await pause(100);
    onlyMain();
  };
  await press('I', ['control']);
  await shows('AI 代打');
  await reviewCoop();
  async function reviewCoop() {
    const aiFrame = () => wc.mainFrame.frames.find((f) => f.url.startsWith('http://127.0.0.1:'));
    const editions = process.argv.includes('--all-workbenches') ? ['41', '39', '38', '82', '81', '41'] : ['41'];
    for (const key of editions) {
      await waitFor(() => run("!!document.querySelector('.original-ai select')"), 'version picker');
      const previous = await run("window.hub.workbench('read').then(s => s.edition)");
      if (key === '81') {
        await click('.ai-find');
        await waitFor(() => run("!!document.querySelector('.ai-models[open]')"), 'cross-version model finder');
        await run("(() => { const q = document.querySelector('.ai-search input'); q.value = '破军'; q.dispatchEvent(new Event('input', { bubbles:true })); })()");
        await waitFor(() => run("document.querySelectorAll('.ai-result').length===1"), 'filter bloodwolf');
        await click('.ai-result');
      } else if (previous && previous !== key) {
        await run(`(() => {const el = document.querySelector('.original-ai select'); el.value='${key}'; el.dispatchEvent(new Event('change',{bubbles:true}))})()`);
      }
      for (let n = 0; n < 1600; n++) {
        const s = await run("window.hub.workbench('read')");
        if (s.phase === 'error') throw Error(s.message);
        if (s.edition === key && s.url && aiFrame()?.url === s.url) break;
        await pause(150);
      }
      assert.ok(aiFrame(), 'original workbench frame ' + key);
      assert.equal(await run("window.hub.workbench('read').then(s => s.edition)"), key);
      await waitFor(() => aiFrame().executeJavaScript("document.readyState === 'complete' && !!document.body.innerText.length"), 'workbench body');
      await checkFrameColors(aiFrame(), 'workbench ' + key);
      assert.equal(await run('document.querySelectorAll(".original-ai option").length'), 5);
      const status = await aiFrame().executeJavaScript("fetch('/api/status').then(r=>r.json())");
      assert.equal(status.status, 'idle');
      const test = await aiFrame().executeJavaScript(
        "fetch('/api/hub-offline-check', {method:'POST'}).then(r=>r.json())"
      );
      assert.deepEqual(test, { ok: false, message: '离线自检' });
      assert.equal(await aiFrame().executeJavaScript("typeof window.hub"), "undefined");
      assert.equal(await aiFrame().executeJavaScript("document.documentElement.dataset.edition"), key);
      assert.equal(await aiFrame().executeJavaScript("getComputedStyle(document.querySelector('.brand')).display"), 'none');
      const expected = {41: 7, 39: 10, 38: 13, 82: 5, 81: 5}[key];
      for (let i = 0; i < 220; i++) {
        if (await aiFrame().executeJavaScript("document.querySelectorAll('#selModel option').length >= " + expected)) break;
        await pause(200);
      }
      const models = await aiFrame().executeJavaScript("Array.from(document.querySelectorAll('#selModel option'), o=>o.value)");
      console.log('Workbench models', models);
      if (models.length < expected) {
        console.log('Workbench errors', errors);
        console.log(await aiFrame().executeJavaScript('document.body.innerText.slice(0,480)'));
      }
      assert.ok(models.length >= expected);
      if (key === '41') {
        assert.ok(models.includes('uabq_gf_split') && models.includes('alphaark_v040'));
        assert.ok(await aiFrame().executeJavaScript("!!document.querySelector('#btnRoiEditor') && !!document.querySelector('#btnPerceptPacket')"));
        await shot('hub-ai-page', 1440, 960, 'light');
        {
          const inside = code => aiFrame().executeJavaScript(code);
          assert.ok(await inside(`document.querySelector('.monitor').getBoundingClientRect().left <
            document.querySelector('.rail').getBoundingClientRect().left`));
          await inside("if(!document.querySelector('.hub-preferences').open) document.querySelector('.hub-preferences summary').click()");
          assert.ok(await inside("!!document.querySelector('.hub-preferences[open] #chkAutoSellMuelsyse')"));
          await inside("document.querySelector('.hub-preferences summary').click()");
          await click('.ai-find');
          await click('.ai-scope button:nth-child(2)');
          assert.ok(await run(`[...document.querySelectorAll('.ai-result')].every(b=>b.innerText.includes('0.8.41'))`));
          await click('.ai-scope button:first-child');
          const marked = await run("document.querySelector('.ai-star').getAttribute('aria-pressed')==='true'");
          if (marked) await click('.ai-star');
          await click('.ai-match:first-child .ai-star');
          await click('.ai-scope button:last-child');
          assert.ok(await run("document.querySelector('.ai-result').innerText.includes('血狼破军')"));
          if (!marked) await click('.ai-star');
          await click('.ai-scope button:first-child');
          await shot('hub-ai-search', 1280, 850, 'light');
          await click('.ai-search button');
          await shot('hub-ai-dark', 1280, 850, 'dark');
          await aiFrame().executeJavaScript("document.querySelector('.hub-more').click()");
          await shot('hub-ai-tools', 1180, 805, 'light');
          await aiFrame().executeJavaScript("document.querySelector('#hub-tools').hidePopover()");
          await aiFrame().executeJavaScript("document.querySelector('#openSettings').click()");
          await shot('hub-ai-settings', 1280, 850, 'light');
          await aiFrame().executeJavaScript("document.querySelector('dialog[open]')?.close()");
        }
        await shot('hub-coop-small', 400, 800, 'dark');
        if (process.argv.includes('--all-workbenches')) {
          const session = await run("window.hub.workbench('detach')");
          assert.ok(session.detached);
          const panel = BrowserWindow.getAllWindows().find((w) => w !== win);
          await waitFor(() => panel.webContents.getURL() === session.url, 'detached workbench');
          await checkFrameColors(panel.webContents, 'detached workbench');
          assert.equal((await run("window.hub.workbench('embed')")).url, session.url);
          await waitFor(() => !!aiFrame(), 'embedded again');
        }
      }
      if (key === '39') assert.ok(models.includes('solo20') && models.includes('alphaark_bloodwolf'));
      if (key === '81') {
        assert.ok(models.includes('alphaark_damaztic'));
        await waitFor(() => aiFrame().executeJavaScript("document.querySelector('#selModel').value === 'alphaark_bloodwolf'"), 'select 8.1 Bloodwolf');
        await waitFor(() => run("document.querySelector('.ai-notice')?.innerText.includes('血狼破军')"), 'confirm Bloodwolf');
        assert.ok(await aiFrame().executeJavaScript("document.querySelector('#selModel').selectedOptions[0].textContent.includes('血狼破军')"));
        const config = await aiFrame().executeJavaScript("selectedBrainConfig()");
        assert.equal(config.brain, 'onnx');
        assert.equal(config.model_path, 'alphaark_bloodwolf');
        assert.equal(await run("window.hub.workbench('read').then(s => s.busy)"), false);
      }
      if (key !== '41') await shot('hub-ai-' + key, 1320, 885, 'light');
      if (key !== '41') assert.ok(await aiFrame().executeJavaScript(`(() => {
        const rail=document.querySelector('.layout > .rail').getBoundingClientRect();
        const stage=document.querySelector('.layout > :is(.monitor,.stage-col)').getBoundingClientRect();
        return stage.right<=rail.left && rail.right<=innerWidth+1;
      })()`), 'right-hand launch controls ' + key);
    }
    await run("window.hub.workbench('close')");
    await waitFor(() => run("window.hub.workbench('read').then(r=>r.phase==='off')"), 'workbench shutdown');
    win.setContentSize(1280,850);
    await pause(300);
  }
  await press('U', ['control']);
  await shows('自动倒转');
  await waitFor(() => run('document.querySelectorAll(".task-grid button").length>100'), 'roster ready');
  assert.ok(await run('!document.querySelector(".start-ai")'));
  assert.ok(
    await run(
      `(()=>{const a=document.querySelector('.page-nav .active').getBoundingClientRect(),p=document.querySelector('.tools-scroll').getBoundingClientRect();return a.bottom<=p.bottom+1&&a.top>=p.top-1})()`,
    ),
  );
  await click('.task-grid button:not(:disabled)');
  await shows('倒转名单 · 1');
  if (await run('!document.querySelector(".start-cycle").disabled')) {
    await click('.start-cycle');
    await shows('界面检查模式');
  }
  await shot('hub-auto-cycle', 1280, 850, 'dark');
  await shot('hub-auto-compact', 360, 740, 'light');
  await click('.task-tags button:last-child');
  await shows('倒转名单 · 0');
  win.setContentSize(1280, 850);
  await pause(300);
  if (await run('window.hub.cycle("read").then(s=>s.ready)')) await reviewAssistant();
  async function reviewAssistant() {
    const adminNote = () => run('document.querySelector(".cycle-admin-note")?.textContent');
    assert.equal(await adminNote(), '请用管理员方式启动');
    const modes = '.trade-mode button';
    assert.equal(await run('document.querySelectorAll(".trade-mode button").length'), 3);
    await click(modes + ':nth-child(2)');
    await shows('等待商店同步');
    await click(modes + ':last-child');
    await shows('画面识别');
    await click(modes + ':first-child');
    await shows('画面备用');
    await click('.open-workspace');
    assert.equal(await run('document.querySelectorAll(".trade-mode button:disabled").length'), 0);
    assert.equal(await adminNote(), '请用管理员方式启动');
    const workspace = () => wc.mainFrame.frames.find((f) => f.url.startsWith('hub-cycle://'));
    const inside = (code) => workspace()?.executeJavaScript(code);
    await waitFor(() => !!workspace(), 'assistant frame');
    const checkWidth = async () => {
      const overflow = await inside('document.documentElement.scrollWidth-innerWidth');
      assert.ok(overflow <= 1, 'workspace exceeds width by ' + overflow);
    };
    await waitFor(() => run('!!document.querySelector(".cycle-workspace:not([hidden])")'), 'assistant ready');
    const original = workspace().url;
    await checkFrameColors(workspace(), 'cycle');
    await waitFor(() => run(`!!document.querySelector('[data-group="13"][data-activity=assistant]')`), 'open cycle indicator');
    for (const [index, label] of [[2, '等待商店同步'], [3, '画面识别'], [1, '画面备用']]) {
      await click(modes + ':nth-child(' + index + ')');
      await shows(label);
      assert.equal(workspace().url, original);
    }
    onlyMain();
    assert.equal(await inside('typeof window.hub'), 'undefined');
    assert.equal(await inside('document.getElementById("start-btn").disabled'), true);
    assert.equal(await inside('document.querySelectorAll(".strategy-card").length'), 3);
    assert.equal(await inside('document.querySelectorAll("#bench-grid > *").length'), 10);
    assert.equal(await run('window.hub.workbench("read").then(r=>r.blocked)'), true);
    const action = (sel) => inside('document.querySelector(' + JSON.stringify(sel) + ').click()');
    await inside('document.getAnimations().forEach(a=>a.finish())');
    const initial = await inside(`(async()=>{
      const {state,renderDirty}=await import('/static/state.js');
      if (!state.offline) throw Error('Expected isolated offline assistant');
      const initial=JSON.stringify(state.config);
      Object.assign(state.config,{slots:[],initial:{},locks:{},gear_holders:{},gear_holder_items:{},targets:[],earn_mode:'off',beacon_enabled:false,buy_gear_enabled:false,limit:200});
      renderDirty({force:true});
      return initial;
    })()`);
    const value = (selector, prop = 'textContent') =>
      inside('document.querySelector(' + JSON.stringify(selector) + ').' + prop);
    const change = (selector, next) =>
      inside(
        `(()=>{const field=document.querySelector('${selector}');field.value='${next}';field.dispatchEvent(new Event('change',{bubbles:true}))})()`,
      );
    await shot('hub-full-cycle', 1280, 850, 'light');
    assert.equal(await inside(`(()=>{
      const cells = document.querySelectorAll('#bench-grid .slot-hit');
      cells[0].focus();
      cells[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
      return document.activeElement===cells[1];
    })()`),true);
    assert.equal(await value('#jump-slots strong'), '未选择');
    for (const slot of [1, 2, 3]) await action('#bench-grid > :nth-child(' + slot + ') .slot-hit');
    assert.equal(await value('#jump-slots strong'), '3 / 10');
    await action('#manage-slots');
    await action('#bench-grid > :nth-child(4) .slot-hit');
    assert.match(await value('#inspector-title'), /^4 号格/);
    assert.equal(await value('#jump-slots strong'), '3 / 10');
    await action('#manage-slots');
    assert.equal(await value('#slot-inspector', 'classList.contains("hidden")'), true);
    const occupied = async (on) =>
      inside(`(async()=>{
      const {state,renderDirty}=await import('/static/state.js');
      state.scannedBench=${on ? '{4:{state:"occupied",name:"诗怀雅"}}' : '{}'};
      state.selectedSlot=null;
      renderDirty({only:['board']});
    })()`);
    await occupied(true);
    await action('#bench-grid > :nth-child(4) .slot-hit');
    assert.equal(await value('#slot-inspector', 'classList.contains("hidden")'), false);
    assert.equal(await value('#jump-slots strong'), '3 / 10');
    await occupied(false);
    await action('.fast-pick:not(:disabled)');
    assert.equal(await value('#main-target-list select', 'value'), '凑精锐后卖');
    await change('#main-target-list select', '直接秒卖');
    assert.equal(await value('#main-target-list select', 'value'), '直接秒卖');
    assert.equal(await value('#jump-targets strong'), '1 人');
    assert.match(await value('#next-task'), /核对倒转名单/);
    await action('.list-tab:nth-child(2)');
    assert.equal(await value('.earn-panel', 'hidden'), false);
    assert.equal(await inside('document.querySelectorAll("#select-refill, #refill").length'), 1);
    await inside(`import('/static/state.js').then(m=>{
      m.state.config.balance=true;
      m.state.config.refill='已删除';
      m.renderDirty({force:true});
    })`);
    assert.equal(await value('#select-refill', 'value'), '');
    assert.match(await value('#select-refill'), /已失效/);
    assert.match(await value('#next-task'), /核对倒转名单/);
    await inside(`import('/static/state.js').then(m=>{
      Object.assign(m.state.config,{earn_mode:'auto',earn_targets:[]});
      m.renderDirty({force:true});
    })`);
    assert.match(await value('#next-task'), /补金币主目标/);
    await action('#next-task');
    assert.equal(await value('#select-refill', 'disabled'), false);
    await change('#select-refill', await value('#select-refill', 'options[1].value'));
    assert.equal(await inside("import('/static/state.js').then(m=>m.state.config.refill)"),
      await value('#select-refill', 'options[1].value'));
    await inside(`import('/static/state.js').then(m=>{
      Object.assign(m.state.config,{balance:false,refill:'',earn_mode:'off'});
      m.renderDirty({force:true});
    })`);
    await action('.list-tab:nth-child(3)');
    assert.equal(await value('#beacon-panel', 'hidden'), false);
    await action('#jump-targets');
    assert.equal(await value('.targets-panel', 'hidden'), false);
    await change('#plan-limit', 37);
    assert.equal(await value('#input-limit', 'value'), '37');
    await inside("import('/static/state.js').then(m=>m.scheduleSave(true))");
    await inside(
      "document.querySelectorAll('.toast').forEach(el=>el.remove());document.activeElement.blur();window.scrollTo({top:0,behavior:'instant'})",
    );
    await shot('hub-full-ready', 1280, 850, 'dark');
    await change('#plan-limit', -1);
    assert.equal(await value('#plan-limit', 'value'), '37');
    await inside(`(async()=>{
      const {state,renderDirty,scheduleSave}=await import('/static/state.js');
      state.config=JSON.parse(${JSON.stringify(initial)});
      renderDirty({force:true});
      await scheduleSave(true);
    })()`);
    await action('[data-strategy="stack_999"]');
    await shot('hub-full-strategy', 1280, 850, 'dark');
    await action('#strat-close');
    await action('#pick-main-btn');
    await waitFor(
      () =>
        inside('Array.from(document.querySelectorAll("#picker-hot-grid img")).every(i=>i.naturalWidth>0)'),
      'local portraits',
    );
    await shot('hub-full-picker', 1280, 850, 'dark');
    await action('.bond-drawer summary');
    await action('#picker-bond-bar .bond-btn:not(.active)');
    assert.equal(await value('#picker-reset', 'disabled'), false);
    await action('#picker-reset');
    assert.equal(await value('.bond-drawer', 'open'), false);
    assert.equal(await value('#picker-reset', 'disabled'), true);
    await action('#picker-close');
    await action('[data-tab="gear"]');
    await shot('hub-full-gear', 1280, 850, 'dark');
    await action('[data-tab="tools"]');
    await action('.extra-options summary');
    assert.equal(await inside('document.querySelector("#learn-floor").disabled'), true);
    await action('#tool-simulate');
    await waitFor(() => inside('document.body.innerText.includes("模拟报告已保存")'), 'offline simulation');
    await shot('hub-full-tools', 1280, 850, 'light');
    await action('[data-tab="cockpit"]');
    await shot('hub-full-small', 360, 740, 'light');
    await checkWidth();
    await action('#pick-main-btn');
    await shot('hub-full-small-picker', 360, 740, 'dark');
    await checkWidth();
    await action('#picker-close');
    await action('[data-tab="gear"]');
    await checkWidth();
    await action('[data-tab="tools"]');
    await checkWidth();
    await click('.cycle-title .task-stop');
    await waitFor(() => run('window.hub.workbench("read").then(r=>!r.blocked)'), 'assistant release');
    await waitFor(() => run('!document.querySelector(".page-nav [data-activity]")'), 'clear cycle indicator');
    win.setContentSize(1280, 850);
    await pause(300);
  }
  await page(1);
  // Screenshot capture sets the native theme directly. Wait for the renderer
  // to adopt the starting theme before testing the two user-driven changes.
  nativeTheme.themeSource = 'light';
  const themeButton = (label) =>
    run('document.querySelector(".appearance")?.title===' + JSON.stringify(label));
  await waitFor(() => themeButton('切换到深色'), 'start theme switch in light mode');
  await click('.appearance');
  await waitFor(() => nativeTheme.themeSource === 'dark', 'dark theme');
  await waitFor(() => run('matchMedia("(prefers-color-scheme:dark)").matches'), 'dark theme applied');
  await waitFor(() => themeButton('切换到浅色'), 'dark theme control');
  await click('.appearance');
  await waitFor(() => nativeTheme.themeSource === 'light', 'light theme');
  await waitFor(() => themeButton('切换到深色'), 'light theme control');
  for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'E', modifiers: ['control'] });
  await shows('本局牌库');
  assert.match(await run('document.querySelector(".target-op").innerText'), /风丸/);
  assert.equal(await run('document.querySelectorAll(".pool-list .pool-row").length'), 88);
  await shot('hub-market', 1280, 850, 'light');
  await scrollHint('.pool-list');
  await click('.hunt-summary button:first-child');
  assert.equal(await run('document.querySelectorAll(".hunt-rows button").length'), 9);
  assert.equal(await run('document.querySelectorAll(".hunt-rows button:enabled").length'), 5);
  await run('document.querySelector(".hunt-history").scrollIntoView({block:"center"})');
  await shot('hub-hunt', 1280, 850, 'light');
  win.setContentSize(360, 740);
  await pause(240);
  await run('document.querySelector(".hunt-history").scrollIntoView({block:"center"})');
  await shot('hub-hunt-compact', 360, 740, 'dark');
  assert.ok(
    await run(
      'document.querySelector(".hunt-rows").scrollWidth<=document.querySelector(".hunt-rows").clientWidth',
    ),
  );
  win.setContentSize(1280, 850);
  await pause(240);
  await click('.hunt-filter');
  assert.equal(await run('document.querySelectorAll(".hunt-rows button").length'), 5);
  await click('.hunt-rows button:nth-child(3)');
  assert.equal(await run('document.querySelector(".market-nav select").value'), '9');
  assert.match(await run('document.querySelector(".market-shop [aria-pressed=true]").innerText'), /风丸/);
  await waitFor(
    () => run('document.querySelector("main").scrollTop===0'),
    'market totals visible on arrival',
  );
  await shot('hub-hunt-jump', 1280, 850, 'dark');
  await click('.hunt-back');
  assert.equal(await run('document.querySelector(".market-nav select").value'), '8');
  assert.equal(await run('document.querySelectorAll(".market-shop [aria-pressed=true]").length'), 0);
  await click('.hunt-filter');
  await click('.hunt-summary button:first-child');
  await waitFor(
    () =>
      run(
        'document.querySelector("main").scrollTop===0 && !document.querySelector("main[data-scrolling],.tools-scroll[data-scrolling]")',
      ),
    'market scroll settles after restore',
  );
  const targetName = () => run('document.querySelector(".target-op b").innerText');
  const arrowX = () =>
    run('document.querySelector(".target-controls button:last-child").getBoundingClientRect().x');
  const startX = await arrowX();
  await click('[aria-label="下一名干员"]');
  assert.notEqual(await targetName(), '风丸');
  await click('[aria-label="上一名干员"]');
  assert.equal(await targetName(), '风丸');
  assert.equal(await arrowX(), startX);
  await run(
    `(()=>{const n=document.querySelector('#minimum');n.value='-5';n.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  );
  assert.equal(await run('document.querySelector("#minimum").value'), '0');
  await click('.market-guide summary');
  await click('.guide-rounds button:nth-child(8)');
  assert.equal(await run('document.querySelector(".guide-note input").getAttribute("aria-label")'),'第8回合计划');
  await click('.market-guide summary');
  await click('.market-shop button:nth-child(2)');
  await shows('将触发合成');
  await click('.market-shop button:first-child');
  await shows('目标已加入预算');
  await shows('预选后余 17');
  await page(1);
  await waitFor(()=>run('!!document.querySelector(".plan-shortcut")'),'budget link');
  await click('.plan-shortcut');
  await shows('预选后余 17');
  assert.equal(await run('document.querySelector(".chances")'), null);
  assert.equal(await run('document.querySelector(".balance b").innerText'), '9');
  await click('[aria-label="增加保留金币"]');
  assert.equal(await run('document.querySelector(".balance b").innerText'), '11');
  await click('[aria-label="减少保留金币"]');
  const checkReset = async () => {
    assert.equal(await run('document.querySelector(".balance b").innerText'), '12');
    assert.equal(await run('document.querySelectorAll(".market-shop [aria-pressed=true]").length'), 0);
  };
  await checkReset();
  await click('.market-shop button:first-child');
  for (const round of [7, 8]) {
    await run(
      `(()=>{const nav=document.querySelector('.market-nav select');nav.value='${round}';nav.dispatchEvent(new Event('change',{bubbles:true}))})()`,
    );
    assert.equal(await run('document.querySelector(".market-nav select").value'), String(round));
  }
  await checkReset();
  await run(
    'const hunt=document.querySelector(".market-search input");hunt.value="灵巧";hunt.dispatchEvent(new Event("input",{bubbles:true}))',
  );
  await click('.market-tiers button:nth-child(2)');
  await click('.pool-list button:first-child');
  await shows('留在 4 本找牌');
  await shot('hub-market-dark', 1130, 800, 'dark');
  await shot('hub-market-compact', 360, 720, 'light');
  await run('document.querySelector(".pool-browser").scrollIntoView()');
  await shot('hub-pool-compact', 360, 720, 'light');
  win.setContentSize(1280, 850);
  await pause(270);
  await click('.market-nav button');
  await shows('当前商店');
  await click('.shop button:nth-child(3)');
  await click('.shop-heading .text');
  assert.match(await run('document.querySelector(".target-op").innerText'), /渡桥/);
  await click('.market-nav button');
  const supportKey = 'hub.support.V3_1_1.v1';
  await run(`localStorage.removeItem('${supportKey}'); sessionStorage.removeItem('${supportKey}')`);
  for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'J', modifiers: ['control'] });
  await shows('点头像标记缺卡');
  const countSupport = () => run('document.querySelectorAll(".support-person").length');
  assert.equal(await countSupport(), 142);
  await click('.support-search button:first-of-type');
  assert.equal(await countSupport(), 88);
  await click('.support-search button:first-of-type');
  await click('.support-search button:last-child');
  assert.equal(await countSupport(), 75);
  for (const i of [1, 3, 5, 9, 10, 14, 17, 19, 20, 24])
    await click('.support-cell:nth-child(' + i + ') .support-person');
  assert.equal(await run(`localStorage.getItem('${supportKey}')`), null);
  await shot('hub-support', 1260, 850, 'light');
  assert.ok(
    await run(
      `(()=>{const a=document.querySelector('.page-nav .active'),p=getComputedStyle(a.parentElement,'::before');return Math.abs(new DOMMatrix(p.transform).m41-a.offsetLeft)<1})()`,
    ),
  );
  await click('.support-bond-list button:first-child');
  assert.ok((await countSupport()) < 75);
  await click('.support-heading .text');
  await click('.support-tabs button:nth-child(2)');
  assert.equal(await countSupport(), 10);
  await click('.support-heading .text');
  await shot('hub-support-dark', 1120, 800, 'dark');
  await click('.support-tabs button:last-child');
  assert.equal(await countSupport(), 10);
  await click('.support-person');
  assert.ok(await run('document.querySelector(".remove-support").disabled'));
  await click('.support-save');
  await shows('已保存');
  assert.equal(await run(`JSON.parse(localStorage.getItem('${supportKey}')).pinned.length`), 1);
  await click('.support-heading .text');
  assert.equal(await countSupport(), 1);
  await page(1);
  await page(11);
  await shows('点头像标记缺卡');
  await click('.support-tabs button:last-child');
  assert.equal(await countSupport(), 1);
  await click('.support-actions .text');
  assert.equal(await countSupport(), 10);
  await shot('hub-support-compact', 360, 720, 'light');
  await run('document.documentElement.style.fontSize="22px"');
  await shot('hub-support-large', 390, 750, 'dark');
  assert.ok(
    await run(
      'Array.from(document.querySelectorAll(".support-actions button")).every(b=>b.scrollWidth<=b.clientWidth && b.clientHeight<=50)',
    ),
  );
  await run('document.querySelector(".support-tabs button:last-child").focus()');
  for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'Left' });
  await waitFor(
    () => run('document.activeElement.matches(".support-tabs button:nth-child(2)[aria-pressed=true]")'),
    'support keyboard selection',
  );
  await run('document.documentElement.style.fontSize=""');
  await run(`localStorage.removeItem('${supportKey}'); sessionStorage.removeItem('${supportKey}')`);
  win.setContentSize(1250, 810);
  await pause(260);
  const cycleKey = 'hub.cycle.v2.V3_1_1';
  await run(`localStorage.removeItem('${cycleKey}');localStorage.removeItem('hub.cycle.v1.V3_1_1')`);
  for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'D', modifiers: ['control'] });
  await shows('倒转预览');
  await shows('回放货架');
  const original = await run('document.querySelector(".cycle-controls select").value');
  await click('.cycle-offers button:nth-child(2)');
  await shows('将触发合成');
  await click('.cycle-offers button:first-child');
  await click('.cycle-detail button');
  await shows('买入后保留干员');
  assert.equal(await run('document.querySelector(".cycle-math span:last-child b").innerText'), '9');
  await click('.cycle-offers button:last-child');
  await click('.cycle-detail button');
  await shows('买入后保留道具');
  await click('.basket-switch button');
  await shows('交易顺序');
  assert.equal(await run('document.querySelectorAll(".basket li").length'), 2);
  const basketBalance = () => run('document.querySelector(".basket-total .rolling")?.textContent');
  assert.equal(await basketBalance(), '7');
  await shot('hub-basket', 1250, 850, 'light');
  await click('.cycle-offers button:last-child');
  assert.equal(await basketBalance(), '9');
  await click('.basket-switch .text');
  assert.equal(await basketBalance(), '7');
  await shot('hub-basket-compact', 360, 720, 'dark');
  await run('document.querySelector(".basket").scrollIntoView({block:"center"})');
  await shot('hub-basket-items', 360, 720, 'dark');
  assert.ok(
    await run('Array.from(document.querySelectorAll(".basket li .face")).every(el=>el.offsetWidth<=36)'),
  );
  win.setContentSize(1250, 810);
  await pause(280);
  await click('.basket-switch button');
  await click('.cycle .segments button:last-child');
  assert.equal(await run('document.querySelectorAll(".cycle-list button").length'), 2);
  const opportunities = await run('document.querySelector(".cycle-controls select").options.length');
  await click('.cycle-only');
  assert.ok((await run('document.querySelector(".cycle-controls select").options.length')) < opportunities);
  await shot('hub-cycle-keep', 1250, 810, 'dark');
  const presetName = async (name) => {
    await run(
      `(()=>{const el=document.querySelector('.preset-form input');el.value=${JSON.stringify(name)};el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
    await click('.preset-form [type=submit]');
  };
  const readBook = () => run(`JSON.parse(localStorage.getItem('${cycleKey}'))`);
  const originalBook = await readBook();
  await click('.preset-exchange');
  const exported = await run('document.querySelector(".preset-transfer textarea").value');
  // Keep the OS clipboard untouched in the hidden test profile.
  await run(
    "Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__testCopy=text}}});void 0",
  );
  try {
    await click('.transfer-actions .primary');
    assert.equal(await run('window.__testCopy'), exported);
    await shows('已复制');
    await run("navigator.clipboard.writeText=async()=>{throw Error('denied')};void 0");
    await click('.transfer-actions .primary');
    await shows('请按 Ctrl+C');
  } finally {
    await run('delete navigator.clipboard;delete window.__testCopy');
  }
  assert.match(exported, /卫戍终端 保留方案 V3_1_1[\s\S]*干员 风丸[\s\S]*道具 /);
  await click('.transfer-top .segments button:last-child');
  const pastePreset = async (text) =>
    run(
      `(()=>{const el=document.querySelector('.preset-transfer textarea');el.value=${JSON.stringify(text)};el.dispatchEvent(new Event('input',{bubbles:true}))})()`,
    );
  await pastePreset(exported.replace('V3_1_1', 'V3_1'));
  assert.ok(await run('document.querySelector(".transfer-actions .primary").disabled'));
  assert.deepEqual(await readBook(), originalBook);
  await pastePreset(exported);
  await click('.transfer-actions .primary');
  await shows('已有同名方案');
  assert.deepEqual(await readBook(), originalBook);
  await run(
    `(()=>{const el=document.querySelector('.preset-transfer input');el.value='本地备份';el.dispatchEvent(new Event('input',{bubbles:true}));})()`,
  );
  win.setContentSize(360, 740);
  await pause(250);
  await run('document.querySelector(".preset-transfer").scrollIntoView({block:"center"})');
  await shot('hub-transfer', 360, 740, 'light');
  await click('.transfer-actions .primary');
  assert.deepEqual((await readBook()).entries[1], { name: '本地备份', keep: originalBook.entries[0].keep });
  await click('[aria-label="删除保留方案"]');
  await click('[aria-label="确认删除"]');
  assert.deepEqual(await readBook(), originalBook);
  win.setContentSize(1250, 810);
  await pause(240);
  await click('[aria-label="新建保留方案"]');
  await click('.preset-seed summary');
  await click('.seed-groups button:first-child');
  assert.equal(await run('document.querySelectorAll(".seed-items button[aria-pressed=true]").length'), 6);
  await click('.seed-items button[aria-label="场上 折桠"]');
  await click('.seed-groups button:nth-child(2)');
  win.setContentSize(360, 740);
  await pause(240);
  await run('document.querySelector(".preset-form").scrollIntoView({block:"center"})');
  await shot('hub-lineup-seed', 360, 740, 'dark');
  assert.ok(
    await run(
      'document.querySelector(".seed-items").scrollWidth<=document.querySelector(".seed-items").clientWidth',
    ),
  );
  await presetName('第八回合');
  const seedEntry = (await readBook()).entries[1];
  assert.equal(seedEntry.keep.length, 7);
  assert.ok(!seedEntry.keep.includes('char:12') && seedEntry.keep.includes('char:236'));
  assert.equal(await run('document.querySelectorAll(".cycle-list button").length'), 7);
  await click('[aria-label="删除保留方案"]');
  await click('[aria-label="确认删除"]');
  win.setContentSize(1250, 810);
  await pause(240);
  await click('[aria-label="复制保留方案"]');
  await presetName('默认方案');
  await shows('已有同名方案');
  await presetName('灵巧');
  assert.equal((await readBook()).active, 1);
  await click('.cycle-list button:first-child');
  assert.deepEqual(
    (await readBook()).entries.map((p) => p.keep.length),
    [2, 1],
  );
  await click('[aria-label="重命名保留方案"]');
  await presetName('灵巧过渡');
  await click('[aria-label="新建保留方案"]');
  await presetName('核心阵容');
  assert.equal((await readBook()).entries[2].keep.length, 0);
  await click('[aria-label="删除保留方案"]');
  await click('[aria-label="取消编辑"]');
  assert.equal((await readBook()).entries.length, 3);
  await click('[aria-label="删除保留方案"]');
  await click('[aria-label="确认删除"]');
  assert.equal((await readBook()).entries[1].name, '灵巧过渡');
  win.setContentSize(360, 740);
  await pause(260);
  await run('document.querySelector(".preset-tools").scrollIntoView({block:"center"})');
  await shot('hub-presets', 360, 740, 'light');
  await run(
    `(()=>{const s=document.querySelector('.preset-tools select');s.value='0';s.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  );
  assert.equal((await readBook()).active, 0);
  win.setContentSize(1250, 810);
  await pause(250);
  await page(1);
  await page(12);
  await click('.cycle .segments button:last-child');
  assert.equal(await run('document.querySelectorAll(".cycle-list button").length'), 2);
  for (let n = 0; n < 2; n++) await click('.cycle-list button:first-child');
  await click('.cycle .segments button:first-child');
  await click('[aria-label="下一个机会"]');
  await shows('灵巧 +2');
  await shot('hub-cycle', 1250, 850, 'light');
  await shot('hub-cycle-compact', 360, 720, 'dark');
  await run(
    `(()=>{const n=document.querySelector('#cycle-reserve');n.value='7';n.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  );
  await shows('超出可用金币');
  await run(
    `(()=>{const n=document.querySelector('#cycle-reserve');n.value='0';n.dispatchEvent(new Event('change',{bubbles:true}))})()`,
  );
  await run(`localStorage.removeItem('${cycleKey}')`);
  win.setContentSize(1250, 810);
  await pause(250);
  await page(1);
  await run(
    `(()=>{const n=document.querySelector('.timeline input');n.value='${original}';n.dispatchEvent(new Event('input',{bubbles:true}))})()`,
  );
  await shows('风丸');
  await click('.shop button:last-child');
  await click('.quick-save');
  assert.ok(await run('!document.querySelector(".shop-focus,.shop .picked")'));
  assert.deepEqual((await readBook()).entries[0].keep, ['item:400']);
  await shot('hub-quick-keep', 1250, 810, 'light');
  win.setContentSize(360, 740);
  await pause(230);
  await run('document.querySelector(".quick-keep").scrollIntoView({block:"center"})');
  await shot('hub-quick-keep-compact', 360, 740, 'dark');
  win.setContentSize(1250, 810);
  await pause(230);
  await click('.quick-plan');
  await shows('买入后保留道具');
  assert.equal(await run('document.querySelector(".cycle-detail h2").textContent'), '驱逐者警棍');
  await click('.kept-history');
  await searchFor('道具');
  assert.ok(await run('!!document.querySelector(".shelf-kept[aria-pressed=true]")'));
  assert.deepEqual(
    await run('[...document.querySelectorAll(".shelf-dialog .finder-name")].map(e=>e.textContent)'),
    ['驱逐者警棍'],
  );
  await shot('hub-kept-history', 360, 740, 'light');
  await accept();
  await press('Backspace');
  assert.equal(await run('document.querySelector(".finder-field input").value'), '道具');
  await click('.shelf-kept');
  assert.ok(await run('document.querySelectorAll(".shelf-dialog .finder-name").length>1'));
  await press('Escape');
  win.setContentSize(1250, 810);
  await pause(260);
  await page(1);
  await click('.shop button:last-child');
  await run(
    `localStorage.setItem('${cycleKey}',JSON.stringify({active:0,entries:[{name:'另一方案',keep:['item:400']}]}))`,
  );
  await click('.quick-save');
  await shows('方案已变化');
  assert.deepEqual((await readBook()).entries[0].keep, ['item:400']);
  await click('.quick-save');
  assert.deepEqual((await readBook()).entries[0].keep, []);
  await run(`localStorage.removeItem('${cycleKey}')`);
  await page(2);
  await shows('卡涅利安');
  assert.deepEqual(
    await run(
      '[...document.querySelectorAll(".roster:not(.retained) .tier-line > .rank")].map(e=>e.textContent)',
    ),
    ['I', 'II', 'III', 'IV', 'V', 'VI'],
  );
  await shot('hub-bans', 1250, 810, 'dark');
  await click('.retained .person');
  await shows('莱塔尼亚');
  await click('.recruit-actions .quick-save');
  assert.deepEqual((await readBook()).entries[0].keep, ['char:6']);
  await shot('hub-recruit', 1250, 810, 'dark');
  win.setContentSize(360, 740);
  await pause(270);
  await run('document.querySelector(".recruit-actions").scrollIntoView({block:"center"})');
  await shot('hub-recruit-compact', 360, 740, 'light');
  win.setContentSize(1250, 810);
  await pause(260);
  await click('.plan-recruit');
  await waitFor(
    () => run('document.querySelector(".target-op b")?.innerText==="卡涅利安"'),
    'confirmed recruit target',
  );
  await page(2);
  await click('.retained .person');
  assert.ok(await run('!!document.querySelector(".recruit-actions .quick-save[aria-pressed=true]")'));
  await click('.recruit-actions .quick-save');
  await run(`localStorage.removeItem('${cycleKey}')`);
  await click('.calc-recruit');
  await waitFor(() => run('!!document.querySelector(".lab-totals")'), 'recruit DPS');
  assert.equal(await run('document.querySelector(".op-choice .pick-value").innerText'), '卡涅利安');
  await page(2);
  await run(
    'document.querySelector(".filter input").value="卡涅利安";document.querySelector(".filter input").dispatchEvent(new Event("input",{bubbles:true}))',
  );
  assert.equal(await run('document.querySelector(".person mark").textContent'), '卡涅利安');
  await click('.page-controls button:last-child');
  await shows('赛前候选');
  assert.equal(await run('document.querySelector(".filter input").value'), '卡涅利安');
  if (await run('!!document.querySelector(".retained .person")')) {
    await click('.retained .person');
    assert.ok(
      await run(
        '!!document.querySelector(".calc-recruit")&&!document.querySelector(".quick-save,.plan-recruit")',
      ),
    );
  }
  await run(
    'const q=document.querySelector(".filter input");q.value="不存在";q.dispatchEvent(new Event("input",{bubbles:true}))',
  );
  await shows('没有匹配');
  await run('q.value="";q.dispatchEvent(new Event("input",{bubbles:true}))');
  await shot('hub-ban-compact', 360, 730, 'light');
  await page(3);
  await shows('渡桥');
  await click('.page-controls:nth-of-type(3) button:last-child');
  await shot('hub-phone', 1210, 810, 'light');
  await page(4);
  await click('.rounds button:last-child');
  await shows('第 15 回合');
  await shot('hub-waves', 1200, 820, 'dark');
  await page(5);
  await click('.layer-record summary');
  await shows('本轮增加');
  await shot('hub-layers', 1210, 810, 'light');
  await click('.layer-filter button:nth-child(2)');
  assert.ok(await run('!document.querySelector(".layer-record[data-active=false]")'));
  await shot('hub-layers-compact', 360, 740, 'dark');
  win.setContentSize(1210, 810);
  await pause(300);
  const seekLayer = async (index) =>
    run(
      `(()=>{const n=document.querySelector('.timeline input');n.value='${index}';n.dispatchEvent(new Event('input',{bubbles:true}))})()`,
    );
  await page(1);
  await seekLayer(351);
  await page(5);
  await click('.layer-filter button:last-child');
  await shows('休整结束');
  await shows('下轮开始');
  assert.equal(await run('document.querySelectorAll(".layer-forecast").length'), 2);
  await shot('hub-layers-next', 1210, 810, 'dark');
  await page(1);
  await seekLayer(initialAt);
  await page(6);
  await shot('hub-aura', 1150, 790, 'dark');
  await page(7);
  await click('.open-library');
  await waitFor(
    () => run('!!document.querySelector(\'.library .sample[title$="v3_1_1-multi-full.jsonl"]\')'),
    'load local cooperative records',
  );
  await click('.library .sample[title$="v3_1_1-multi-full.jsonl"]');
  await shows('协防顺序');
  await shot('hub-assist', 1150, 790, 'dark');
  await find('战报');
  await accept();
  await click('.trend-metrics button:last-child');
  await click('.audit-all');
  await click('[aria-label="查看下一回合"]');
  assert.equal(await run('document.querySelector(".audit-all").textContent'), '停止复核');
  for (
    let i = 0;
    i < 600 &&
    (await run(
      '!!document.querySelector(".audit-all")&&!document.querySelector(".battle-review [role=alert]")',
    ));
    i++
  )
    await pause(150);
  assert.equal(await run('document.querySelectorAll(".estimate-dot").length'), 13);
  await click('.audit-worst');
  const biggest = await run('document.querySelector(".audit-worst").innerText.match(/R(\\d+)/)[1]');
  assert.ok(
    await run('document.querySelector(".trend-position").innerText.includes("第 ' + biggest + ' 回合")'),
  );
  await run(
    '(()=>{const n=document.querySelector(".trend-control");n.value="7";n.dispatchEvent(new Event("input",{bubbles:true}))})()',
  );
  assert.match(await run('document.querySelector(".audit-legend").innerText'), /14[\s\S]*6\.75/);
  assert.match(await run('document.querySelector(".trend-detail").innerText'), /扣血\s*0/);
  assert.match(await run('document.querySelector(".battle-check").innerText'), /少漏 7\.25/);
  console.log('multi review', await run('document.querySelector(".audit-progress").innerText'));
  await shot('hub-audit-multi', 1150, 790, 'dark');
  await shot('hub-audit-multi-compact', 360, 740, 'light');
  assert.ok(
    await run(
      'document.querySelector(".trend-actions").getBoundingClientRect().bottom <= document.querySelector(".notes").getBoundingClientRect().bottom',
    ),
    'round navigation visible',
  );
  await press('Escape');
  win.setContentSize(1150, 790);
  await pause(240);
  await click('.open-library');
  await click('.library .sample[title="完整对局"]');
  await shows('本局暂无协防记录');
  await page(8);
  await shows('帕拉斯');
  await shot('hub-boss', 1150, 790, 'light');
  await page(1);
  await shot('hub-home', 1250, 798, 'dark');
  await click('.optimize');
  for (
    let n = 0;
    n < 320 && !(await run('!!document.querySelector(".forecast-results,.forecast-wait[role=alert]")'));
    n++
  )
    await pause(100);
  assert.equal(
    await run('document.querySelectorAll(".mini .moved").length'),
    2,
    await run('document.querySelector("dialog").innerText'),
  );
  assert.match(await run('document.querySelector(".forecast-lead").innerText'), /1\.25/);
  await shot('hub-layout', 1250, 850, 'dark');
  const dest = await run('document.querySelector(".destinations").textContent');
  await click('.original');
  assert.notEqual(await run('document.querySelector(".destinations").textContent'), dest);
  await click('.refine');
  await waitFor(
    () => run('document.querySelectorAll(".manual-board [data-adjusted=true]").length===2'),
    'refine recommended layout',
  );
  await click('[aria-label="撤销换位"]');
  assert.ok(await run('document.querySelector(".manual-actions .primary").disabled'));
  await click('dialog [aria-label="关闭"]');
  await click('.manual-open');
  const zhe = '.manual-board [title^="折桠"]',
    wei = '.manual-board [title^="维伊"]';
  const moved = () => run('document.querySelectorAll(".manual-board [data-adjusted=true]").length');
  await waitFor(() => run('!!document.querySelector(".manual-board")'), 'manual swaps');
  assert.ok(await run('document.querySelector(".manual-actions .primary").disabled'));
  await click(zhe);
  await click('.turn-picker button[aria-pressed=false]');
  assert.equal(await moved(), 1);
  assert.ok(await run('!document.querySelector(".manual-actions .primary").disabled'));
  await click('[aria-label="撤销换位"]');
  assert.equal(await moved(), 0);
  await click(zhe);
  await click(wei);
  assert.equal(await moved(), 2);
  await click('.layout-save');
  assert.ok(
    await run(
      'document.querySelector(".layout-pair button[aria-pressed=true]").innerText.includes("站位 A")',
    ),
  );
  await click('[aria-label="撤销换位"]');
  assert.equal(await moved(), 0);
  await click('[aria-label="重做换位"]');
  assert.equal(await moved(), 2);
  await click('.manual-actions .text');
  assert.equal(await moved(), 0);
  await click('.manual-actions .text');
  await click('[aria-label="重置站位"]');
  assert.equal(await moved(), 0);
  await click('.layout-pair button:first-child');
  assert.equal(await moved(), 2);
  await click('[aria-label="撤销换位"]');
  assert.equal(await moved(), 0);
  await run(`(()=>{
    const a=document.querySelector('${zhe}'),b=document.querySelector('${wei}');
    const dataTransfer=new DataTransfer();
    for(const [node,event] of [[a,'dragstart'],[b,'dragover'],[b,'drop'],[a,'dragend']]){
      node.dispatchEvent(new DragEvent(event,{bubbles:true,cancelable:true,dataTransfer}));
    }
  })()`);
  assert.equal(await moved(), 2);
  await click('.manual-actions .primary');
  await waitFor(() => run('!!document.querySelector(".manual .forecast-results")'), 'manual results');
  assert.match(await run('document.querySelector(".forecast-lead").textContent'), /换位后平均少扣\s*1\.25/);
  await shot('hub-manual', 1250, 850, 'light');
  await shot('hub-manual-compact', 360, 740, 'dark');
  assert.ok(
    await run('document.querySelector(".manual").scrollWidth<=document.querySelector(".manual").clientWidth'),
  );
  await click('[aria-label="撤销换位"]');
  assert.ok(await run('!document.querySelector(".manual .forecast-results")'));
  await press('Escape');
  await run(
    '(()=>{const n=document.querySelector(".timeline input");n.value="0";n.dispatchEvent(new Event("input",{bubbles:true}))})()',
  );
  await find('站位 A');
  await accept();
  await waitFor(
    () => run('!!document.querySelector(".layout-pair [aria-pressed=true]")'),
    'saved layout restored',
  );
  assert.equal(await moved(), 2);
  assert.equal(await run('document.querySelector(".timeline input").value'), initialAt);
  await click('[aria-label="删除站位 A"]');
  await click('.layout-remove');
  assert.ok(await run('!document.querySelector(".layout-pair")'));
  assert.equal(await moved(), 2);
  await press('Escape');
  win.setContentSize(1250, 850);
  await pause(240);
  await page(9);
  await waitFor(() => run('!!document.querySelector(".lab-totals")'), 'DPS worker');
  const dps = () => run('document.querySelector(".dps-num").textContent');
  const firstDps = await dps();
  await shot('hub-dps', 1250, 850, 'light');
  const picker = '.op-choice .pick-value';
  const nameBefore = await run('document.querySelector(".op-choice .pick-value").innerText');
  const popFits = async () => {
    assert.ok(
      await run(`(()=>{const el=document.querySelector('.pick-pop:popover-open');if(!el)return false;
      const r=el.getBoundingClientRect();return r.top>=0&&r.left>=0&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1&&el.scrollWidth===el.clientWidth})()`),
    );
  };
  await click(picker);
  await searchFor('');
  await shot('hub-picker', 1250, 850, 'light');
  await popFits();
  assert.equal(await run('document.querySelector(".pick-pop .current .finder-name").innerText'), nameBefore);
  await press('Escape');
  assert.ok(await run('document.activeElement.matches(".op-choice .pick-value")'));
  await click('.gear-choice .pick-value');
  await searchFor('强化');
  await shot('hub-gear', 1250, 850, 'dark');
  await popFits();
  await press('Escape');
  await run('document.querySelector(".lab-input select").focus()');
  await press('Down', ['alt']);
  await shot('hub-skill', 1250, 850, 'light');
  assert.ok(await run('document.querySelector(".lab-input select").matches(":open")'));
  await press('Escape');
  await click('.mechanics button');
  await waitFor(() => run('!!document.querySelector(".lab-totals")'), 'boss mechanic');
  assert.ok(Number(await dps()) < Number(firstDps));
  await click('.mechanics button');
  await waitFor(async () => (await dps()) === firstDps, 'revert boss mechanic');
  await click('.lab-report .text');
  await click('.lab-input .segments button:last-child');
  await waitFor(() => run('!!document.querySelector(".lab-totals")'), 'elite DPS');
  assert.notEqual(await dps(), firstDps);
  await click('.lab-input .text');
  await waitFor(
    () => run('!!document.querySelector(".lab-bond") && !!document.querySelector(".lab-totals")'),
    'covenants',
  );
  await shot('hub-dps-dark', 1120, 800, 'dark');
  await click('.lab-report .segments button:first-child');
  await waitFor(
    () => run('!document.querySelector(".pinned") && !!document.querySelector(".lab-totals")'),
    'duration',
  );
  await shot('hub-dps-compact', 360, 720, 'light');
  await click(picker);
  const nextName = nameBefore === '风丸' ? '陨星' : '风丸';
  await searchFor(nextName);
  await shot('hub-picker-compact', 360, 720, 'dark');
  await popFits();
  await accept();
  await waitFor(() => run('!!document.querySelector(".lab-totals")'), 'DPS after selecting operator');
  assert.equal(await run('document.querySelector(".op-choice .pick-value").innerText'), nextName);
  win.setContentSize(1250, 798);
  await pause(240);
  await page(1);
  await run(
    'document.querySelector(".bond").dispatchEvent(new PointerEvent("pointerenter",{pointerType:"mouse"}))',
  );
  assert.equal(await run('document.querySelectorAll(".piece.related").length'), 4);
  await run(
    'document.querySelector(".bond").dispatchEvent(new PointerEvent("pointerleave",{pointerType:"mouse"}))',
  );
  assert.equal(await run('document.querySelectorAll(".piece.related").length'), 0);
  await click('.bond');
  assert.equal(await run('document.querySelectorAll(".piece.related").length'), 4);
  await click('.shop button:first-child');
  await shows('不屈');
  await click('.compare');
  assert.equal(
    await run('document.querySelector(".simulated .piece.change").getAttribute("aria-label")'),
    '风丸 · 退出预览',
  );
  assert.equal(await run('document.querySelectorAll(".bench .rank").length'), 4);
  await shot('hub-preview', 1250, 798, 'dark');
  await click('.exit-preview');
  assert.ok(await run('!document.querySelector(".simulated")'));
  await click('.compare');
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  await waitFor(() => run('!document.querySelector(".simulated")'), 'escape from preview');
  for (const [keyCode, title] of [
    ['2', 'Ban 位检测'],
    ['1', '第 8 回合'],
  ]) {
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode, modifiers: ['control'] });
    await waitFor(async () => (await state()) === title, 'keyboard navigation ' + keyCode);
  }
  await click('.rate');
  assert.equal(await run('document.querySelector(".rate").innerText'), '2×');
  await run(
    'document.querySelector(".timeline input").dispatchEvent(new PointerEvent("pointermove",{bubbles:true,clientX:520}))',
  );
  assert.ok(await run('document.querySelector(".ticks output").textContent.includes("R")'));
  await click('.segments button:last-child');
  assert.match(await run('document.querySelector(".exchange").innerText'), /青枳/);
  await click('.compare');
  await click('.piece.change');
  assert.equal(await run('document.querySelectorAll(".piece:not(:disabled)[aria-pressed=true]").length'), 1);
  await click('[aria-label="下一回合"]');
  assert.equal(await state(), '第 9 回合');
  await click('[aria-label="上一回合"]');
  await click('.open-library');
  await click('.sample[aria-current="true"]');
  await pause(1200);
  await shot('hub-dark', 1120, 750, 'dark');
  await click('[aria-label="设置"]');
  await waitFor(
    () =>
      run(
        'document.querySelector("dialog").open && document.querySelector("#heading").innerText==="设置"',
      ),
    'open strategy preferences',
  );
  await click('.theme-modes [data-mode=system]');
  await waitFor(() => nativeTheme.themeSource === 'system', 'follow system');
  assert.equal(await run('localStorage.getItem("appearance")'), 'system');
  await shot('hub-settings', 850, 695, 'light');
  await click('.settings-nav button:last-child');
  await click('.settings-links button');
  await waitFor(()=>run('document.querySelector(".settings-links").innerText.includes("检查失败")'),'offline update notice');
  await click('.settings-nav button:first-child');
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
  await checkCollapsedFocus();
  await click('[aria-label="切换侧栏"]');
  await click('nav button:first-child');
  assert.match(await run('document.querySelector("dialog").innerText'), /开始监听/);
  await waitFor(() => run('!document.querySelector(".probe button").disabled'), 'window probe');
  await shot('hub-connection', 750, 730, 'light');
  const replace = (channel, callback) => {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, callback);
  };
  let game = null;
  replace('hub:probe', () => ({ game, npcap: true, etw: false, helper: true }));
  await click('.probe button');
  await waitFor(
    () => run('document.querySelector(".probe").innerText.includes("未找到游戏")'),
    'absent game',
  );
  assert.ok(await run('document.querySelector("dialog .primary").disabled'));
  game = '明日方舟 · PC 客户端';
  await click('.probe button');
  await waitFor(() => run('!document.querySelector("dialog .primary").disabled'), 'probe recovered');
  await click('dialog [aria-label="关闭"]');
  await waitFor(() => run('!document.querySelector("dialog").open'), 'close dialog');
  await click('.open-library');
  await waitFor(
    () => run('!!document.querySelector(\'.library .sample[title$="single-full.jsonl"]\')'),
    'load local single records',
  );
  await click('.sample[title$="single-full.jsonl"]');
  await waitFor(
    () => run('document.querySelector("input[type=range]")?.valueAsNumber > 500'),
    'local record loaded',
  );
  assert.ok(
    await run('(()=>{const s=document.querySelector("input[type=range]");return s.value===s.max})()'),
  );
  const { steps, analysis, market, cycle } = require('../dist/hub/replay').analyze(
    process.cwd(),
    'scripts/fixtures/records/fixture-v3_1_1-single-full.jsonl',
  );
  const eight = steps.find((s) => s.state.round === 8).state;
  let current = {
    listening: true,
    state: null,
    frames: 1,
    age: null,
    message: '已识别赛前 Ban 位',
    analysis: { ...analysis, groups: analysis.groups.slice(1) },
  };
  replace('hub:live', () => current);
  replace('live:start', (_, opts) => {
    assert.deepEqual(opts, { recordVideo: false, continuous: true });
    return true;
  });
  replace('live:stop', () => {
    current = { listening: false, state: null };
  });
  await click('[aria-label="切换侧栏"]');
  await click('nav button:first-child');
  await waitFor(
    () => run('document.querySelector("dialog").open && !document.querySelector("dialog .primary").disabled'),
    'simulated session',
  );
  await click('dialog .primary');
  await shows('查看赛前 Ban 位');
  await click('main .empty button');
  await shows('赛前候选');
  current = {
    listening: true,
    state: eight,
    market,
    cycle,
    revision: 101,
    frames: 10,
    age: 0,
    message: '已同步',
    analysis: { ...analysis, groups: analysis.groups.slice(0, 1) },
  };
  await shows('开局已确认');
  await page(1);
  await shows('风丸');
  await waitFor(() => run('document.querySelector(".shell").dataset.source==="live"'), 'live view');
  onlyMain();
  await shot('hub-live', 360, 720, 'dark');
  await press('G', ['control']);
  assert.ok(await run('!document.querySelector("dialog").open&&!document.querySelector(".event-open")'));
  await press('M', ['control']);
  assert.ok(
    await run('!document.querySelector("dialog").open && !document.querySelector(".marks-open,.shelf-open")'),
  );
  await page(12);
  await shows('实时货架');
  assert.ok(await run('!document.querySelector(".cycle-controls select, .cycle-only")'));
  await click('.cycle-offers button:last-child');
  await click('.cycle-detail button');
  await shows('买入后保留道具');
  await click('.cycle-detail button');
  const { opportunities: cycleHits } = require('../dist/hub/cycle');
  await click('.basket-switch button');
  await click('.cycle-offers button:nth-child(3)');
  assert.ok(await run('!!document.querySelector(".cycle-offers .omitted")'));
  const firstCycle = cycleHits(steps, market, cycle, { keep: [], locks: [], reserve: 0 }).find(
    (h) => h.index > steps.findIndex((s) => s.state === eight),
  );
  const frost = steps[firstCycle.index].state;
  current = { ...current, state: frost };
  await waitFor(async () => (await basketBalance()) === '6', 'new shop clears exclusions');
  assert.ok(await run('!document.querySelector(".cycle-offers .omitted")'));
  await click('.basket-switch button');
  await shows('灵巧 +2');
  assert.equal(await run('document.querySelector(".cycle-math span:last-child b").innerText'), '6');
  await shot('hub-cycle-live-compact', 360, 720, 'dark');
  await shot('hub-cycle-live', 1250, 810, 'light');
  const listThumb = () =>
    run(
      'getComputedStyle(document.querySelector(".cycle-list"), "::-webkit-scrollbar-thumb").backgroundColor',
    );
  assert.equal(await listThumb(), clear);
  await run('document.querySelector(".cycle-list").scrollTop = 72');
  await waitFor(async () => (await listThumb()) !== clear, 'retention list scroll hint');
  await waitFor(async () => (await listThumb()) === clear, 'retention list auto hide');
  assert.ok((await paneState()).every((pane) => pane.thumb === clear));
  await click('.cycle-detail button');
  await shows('买入后保留干员');
  assert.equal(await run('document.querySelector(".cycle-math span:last-child b").innerText'), '5');
  await click('.cycle-detail button');
  for (const [patch, reason] of [
    [{ state: { ...frost, viewingSeat: 9 } }, '请切回本机视角'],
    [{ state: { ...frost, phase: 'battle' } }, '等待可调整的休整阶段'],
    [{ state: { ...frost, pendingCommand: true } }, '等待选择完成'],
    [{ state: frost, stale: true }, '等待实时货架同步'],
    [{ state: frost, stale: false, cycle: null }, '等待本局倒转规则同步'],
  ]) {
    current = { ...current, ...patch };
    await shows(reason);
    assert.ok(await run('!document.querySelector(".cycle-offers, .cycle-math, .cycle-list")'));
  }
  current = { ...current, state: eight, cycle };
  await shows('实时货架');
  await shows('风丸');
  assert.ok(await run('!document.querySelector(".cycle-math")'));
  await run(`localStorage.removeItem('${cycleKey}')`);
  win.setContentSize(360, 720);
  await pause(300);
  await page(1);
  await click('.shop-heading .text');
  await shows('本局牌库');
  await click('.market-shop button:first-child');
  await shows('目标已加入预算');
  current = { ...current, state: { ...eight, gold: 8 } };
  await waitFor(() => run('document.querySelector(".balance b")?.innerText==="8"'), 'new shop snapshot');
  current = { ...current, state: eight };
  await waitFor(
    () => run('document.querySelector(".balance b")?.innerText==="12"'),
    'original funds restored',
  );
  await click('.market-nav button');
  await shows('当前商店');
  replace(
    'hub:simulate',
    () => new Promise((resolve) => setTimeout(() => resolve({ error: 'stale result' }), 1000)),
  );
  await click('.simulate');
  await waitFor(() => run('!!document.querySelector(".forecast-wait")'), 'forecast pending');
  current = { ...current, revision: 102, state: { ...eight, viewingSeat: 9 } };
  await shows('观战 9P');
  await waitFor(() => run('!document.querySelector("dialog").open'), 'discard stale simulation');
  assert.ok(
    await run('!document.querySelector(".exchange") && !document.querySelector(".piece:not(:disabled)")'),
  );
  current = { ...current, age: 16, stale: true, state: null, message: '等待新的对局数据，建议已暂停' };
  await shows('建议已暂停');
  assert.ok(await run('!document.querySelector(".board")'));
  current = {
    ...current,
    age: 0,
    stale: false,
    state: { ...eight, modeId: null, mapId: null },
    message: '已同步 · 缺少开局信息',
  };
  await shows('基础盟约试算');
  assert.ok(await run('!document.querySelector(".simulate")'));
  await shot('hub-limited', 760, 750, 'light');
  await click('.stop-live');
  await click('dialog .primary');
  await waitFor(
    () =>
      run('!!document.querySelector(".board") && document.querySelector(".shell").dataset.source==="replay"'),
    'replay restored',
  );
  await reviewStartup();
  onlyMain();
  console.log('Renderer errors', errors);

  async function reviewStartup() {
    // Exercise the real startup decision on renderer loads, with no device access.
    const { startupListener } = require('../dist/hub/startup');
    let active = false,
      attempts = 0,
      enabled,
      message = '等待进入卫戍协议对局';
    let failure = false;
    const create = () =>
      startupListener(
        false,
        () => active,
        (options) => {
          attempts++;
          assert.deepEqual(options, { recordVideo: false, continuous: true });
          active = true;
        },
      );
    let onStartup = create();
    const mock = (channel, callback) => {
      ipcMain.removeHandler(channel);
      ipcMain.handle(channel, callback);
    };
    mock('hub:startup', (_event, pref) => onStartup((enabled = pref)));
    mock('hub:live', () => ({
      listening: active,
      error: failure,
      message,
      state: null,
      frames: 0,
      age: null,
    }));
    mock('live:stop', () => {
      active = false;
    });
    const reload = async () => {
      const loaded = new Promise((resolve) => wc.once('did-finish-load', resolve));
      wc.reload();
      await loaded;
    };
    win.setContentSize(1280, 850);
    await run("localStorage.removeItem('hub.autoListen')");
    await reload();
    await shows(message);
    assert.equal(enabled, true);
    assert.equal(attempts, 1);
    assert.equal(await run('!!document.querySelector(".board")'), false);
    assert.equal(await run("document.querySelector('.sidebar').innerText.includes('同步详情')"), false);
    await shot('hub-autostart', 1280, 850, 'light');
    await click('.waiting-patrol');
    await waitFor(()=>run("!!document.querySelector('.patrol-empty')"),'offline Boss catalog');
    await run(`(()=>{const map=document.querySelector('[aria-label=路线地图]');map.value='m04';
      map.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    await click('[data-boss="boss_2"]');
    assert.equal(await run("document.querySelectorAll('.patrol-node').length"),3);
    assert.ok(await run("!document.querySelector('.patrol-pin')"));
    await click('[aria-label="关闭路线"]');
    assert.ok(active);
    await checkToolbar();
    const livePositions = await navPositions();
    assert.equal(await run('document.querySelector(".open-library").getClientRects().length'),0);
    assert.ok(await run('document.querySelector(".stop-live").getClientRects().length'));
    await click('.page-nav button:last-child');
    await waitFor(()=>run('!!document.querySelector(".library .sample")'),'browse history from live');
    assert.equal(await run('document.querySelector(".shell").dataset.source'),'live');
    await click('dialog [aria-label="关闭"]');
    await shows(message);
    assert.ok(active);
    await click('.waiting-actions button:first-child');
    await shows('第 8 回合');
    assert.ok(active);
    assert.deepEqual(await navPositions(), livePositions, 'going to replay leaves the toolbar in place');
    await click('.source-nav button:first-child');
    await shows(message);
    assert.deepEqual(await navPositions(), livePositions, 'going live leaves the toolbar in place');
    await click('.page-nav button:last-child');
    await click('.library .sample[title="完整对局"]');
    await shows('第 8 回合');
    assert.ok(active);
    await click('.source-nav button:first-child');
    await shows(message);
    await click('.source-nav button:last-child');
    await shows('第 8 回合');
    assert.deepEqual(await navPositions(), livePositions);
    await click('.source-nav button:first-child');
    await shows(message);
    assert.ok(active);
    assert.equal(attempts, 1);
    await reload();
    await shows(message);
    assert.equal(attempts, 1);
    message = '已识别赛前 Ban 位';
    await shows(message);
    message = '等待进入卫戍协议对局';
    await shows(message);
    await click('.stop-live');
    await click('dialog .primary');
    await shows('第 8 回合');
    await reload();
    await shows('第 8 回合');
    assert.equal(attempts, 1);
    await click('[aria-label="设置"]');
    await waitFor(() => run('!!document.querySelector(".listen-switch")'), 'startup setting');
    await shot('hub-startup-setting', 1280, 850, 'light');
    assert.ok(
      await run(`(()=>{const s=document.querySelector('.listen-switch');
      const r=s.getBoundingClientRect(),k=s.firstChild.getBoundingClientRect();
      return k.right<=r.right-2 && k.left>r.left+16;})()`),
    );
    await click('.listen-switch');
    assert.equal(await run("localStorage.getItem('hub.autoListen')"), 'off');
    onStartup = create();
    await reload();
    await shows('第 8 回合');
    assert.equal(enabled, false);
    assert.equal(attempts, 1);
    await run("localStorage.removeItem('hub.autoListen')");
    onStartup = create();
    await reload();
    await shows(message);
    assert.equal(attempts, 2);
    failure = true;
    active = false;
    await shows('监听中断');
    await shows('第 8 回合');
    await reload();
    await shows('第 8 回合');
    assert.equal(attempts, 2);
    console.log('PASS continuous startup, reload, manual stop, opt-out and permission failure');
  }
  assert.equal(errors.length, 0);
  console.log('PASS hub offline UI');
};
