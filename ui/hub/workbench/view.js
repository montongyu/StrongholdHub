// Presentation only. Leave the original mode, model handlers and task controller in charge.
(() => {
  const edition = document.currentScript.dataset.edition;
  const byId = (id) => document.getElementById(id);
  const model = byId('selModel');
  // Give an empty model list a visible recovery action without interrupting a task.
  if (model) {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'link hub-retry';
    retry.textContent = '模型列表未载入，重新加载';
    retry.addEventListener('click', () => location.reload());
    const timer = setInterval(() => {
      if (Array.from(model.options).some((option) => option.value)) {
        retry.remove();
        clearInterval(timer);
      } else if (!byId('topStop')?.getClientRects().length) {
        if (!retry.isConnected) document.querySelector('.top-right')?.prepend(retry);
      } else retry.remove();
    }, 12000);
    new MutationObserver(() => {
      if (model.value) {
        clearInterval(timer);
        retry.remove();
      }
    }).observe(model, { childList: true });
  }
  const names = {
    '81': { alphaark_bloodwolf: '血狼破军 · 单人', alphaark_damaztic: '变形者集群专精 · 单人' },
    '82': { alphaark_bloodwolf: '血狼 P2 超叠' },
    '39': { alphaark_bloodwolf: '血狼 P2' },
  }[edition];
  document.documentElement.dataset.edition = edition;
  if (names && model) {
    // The upstream menu is rebuilt on device and solo/coop changes.
    const rename = () => {
      let changed = false;
      for (const option of model.options) {
        const alias = Object.hasOwn(names, option.value) && names[option.value];
        if (alias && option.textContent !== alias) {
          option.textContent = alias;
          changed = true;
        }
      }
      if (changed) window.syncCustomSelect?.(model);
    };
    new MutationObserver(rename).observe(model, { childList: true, subtree: true });
    rename();
  }

  // Keep low-frequency utilities available without a second app header.
  const right = document.querySelector('.top-right');
  const tools = ['btnOverlayToggle', 'openProgramUpdates', 'btnBuildInfo'].map(byId).filter(Boolean);
  if (right && tools.length) {
    const menu = document.createElement('div');
    menu.id = 'hub-tools';
    menu.popover = 'auto';
    const more = document.createElement('button');
    more.className = 'icon-btn hub-more';
    more.type = 'button';
    more.textContent = '•••';
    more.title = '更多选项';
    more.setAttribute('aria-label', '更多选项');
    more.popoverTargetElement = menu;
    menu.append(...tools);
    right.append(more, menu);
    menu.addEventListener('click', (event) => {
      if (event.target.closest('button:enabled')) menu.hidePopover();
    });
  }
  for (const button of document.querySelectorAll('.mode-opt')) {
    button.title ||= button.querySelector('small')?.textContent || '';
    const update = () => button.setAttribute('aria-pressed', String(button.classList.contains('active')));
    new MutationObserver(update).observe(button, { attributes: true, attributeFilter: ['class'] });
    update();
  }
  // Keep the original controls and listeners. Only group optional preferences
  // where the edition provides a separate manual settings section.
  const prefs = byId('chkAutoSellMuelsyse')?.closest('#launchSettings .launch-options');
  const heading = prefs?.querySelector(':scope > .section-title');
  if (heading && !prefs.querySelector('#modeGrid, #brainZoneSwitch, #selModel, .action-bar')) {
    const fold = document.createElement('details');
    fold.className = 'hub-preferences';
    const roomy = matchMedia('(min-width: 861px) and (min-height: 810px)');
    const fit = () => { fold.open = roomy.matches; };
    fit();
    roomy.addEventListener('change', fit);
    const summary = document.createElement('summary');
    summary.textContent = heading.textContent.trim();
    summary.addEventListener('click', () => roomy.removeEventListener('change', fit), { once: true });
    heading.replaceWith(fold);
    fold.append(summary, ...Array.from(prefs.children).filter(child => child !== fold));
    prefs.classList.add('hub-options');
    fold.addEventListener('toggle', () => {
      if (fold.open && fold.matches(':focus-within')) fold.scrollIntoView({block: 'nearest'});
    });
  }

  const scrolling = new WeakMap();
  document.addEventListener('scroll', (event) => {
    const el = event.target === document ? document.documentElement : event.target;
    el.classList.add('hub-scrolling');
    clearTimeout(scrolling.get(el));
    scrolling.set(el, setTimeout(() => el.classList.remove('hub-scrolling'), 740));
  }, { capture: true, passive: true });

  if (window === window.parent || !model) return;
  // Only an explicit choice from the embedding page can change the selector.
  // The message carries no command, launch parameters, or executable content.
  window.addEventListener('message', (event) => {
    const data = event.data;
    if (event.source !== window.parent || data?.type !== 'hub-pick-model' ||
        data.edition !== edition || typeof data.id !== 'string') return;
    const report = (ok) => window.parent.postMessage({
      type: 'hub-picked-model', edition, id: data.id, ok,
    }, '*');
    let tries = 0;
    const pick = () => {
      const option = Array.from(model.options).find((item) => item.value === data.id);
      if (!option && ++tries < 75) return setTimeout(pick, 100);
      if (!option || option.disabled || model.disabled || byId('topStop')?.hidden === false &&
          byId('topStop').getClientRects().length) return report(false);
      const engine = byId('selBrain');
      if (engine && engine.value !== 'onnx' && engine.querySelector('option[value="onnx"]')) {
        if (engine.disabled) return report(false);
        engine.value = 'onnx';
        window.syncCustomSelect?.(engine);
        engine.dispatchEvent(new Event('change', { bubbles: true }));
      }
      model.value = data.id;
      if (model.value !== data.id) return report(false);
      window.syncCustomSelect?.(model);
      model.dispatchEvent(new Event('change', { bubbles: true }));
      byId('tabMain')?.click();
      const toggle = byId('toggleSetup');
      if (toggle?.offsetWidth && toggle.getAttribute('aria-expanded') === 'false') toggle.click();
      requestAnimationFrame(() => {
        const field = model._cselect?.trigger || model;
        field.scrollIntoView({ block: 'nearest' });
        field.focus({ preventScroll: true });
        report(model.value === data.id);
      });
    };
    pick();
  });
})();
