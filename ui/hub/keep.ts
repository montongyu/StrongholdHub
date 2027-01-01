import { useState, useEffect } from 'preact/hooks';
import { editBook, presetKey, readBook, type Action } from '../../src/hub/presets';

function load(version: string) {
  try {
    return readBook(
      localStorage.getItem(presetKey(version)),
      localStorage.getItem('hub.cycle.v1.' + version),
    );
  } catch {
    return null;
  }
}
export function currentPreset(version: string) {
  const book = load(version);
  return book?.entries[book.active];
}
// Scope each mounted editor to one version. Refuse stale writes across app windows.
export function useBook(version: string, onConflict?: () => void) {
  const [book, update] = useState(() => load(version));
  useEffect(()=>{
    const changed=()=>update(load(version));
    window.addEventListener('hub-keep:'+version,changed);
    return ()=>window.removeEventListener('hub-keep:'+version,changed);
  },[version]);
  const active = book?.entries[book.active];
  function apply(action: Action) {
    if (!book) return '保留名单无法读取，原数据已保留。';
    let next;
    try {
      next = editBook(book, action);
    } catch (e) {
      return e instanceof Error ? e.message : '请检查方案名称';
    }
    try {
      const latest = load(version);
      if (!latest) return '保留名单无法读取，原数据已保留。';
      if (JSON.stringify(latest) !== JSON.stringify(book)) {
        update(latest);
        onConflict?.();
        return '方案已变化，请核对后重试。';
      }
      localStorage.setItem(presetKey(version), JSON.stringify(next));
      update(next);
      window.dispatchEvent(new Event('hub-keep:'+version));
      return next;
    } catch {
      return '无法保存保留名单，本次修改未生效。';
    }
  }
  return { book, active, apply };
}
