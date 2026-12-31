import { useLayoutEffect, useRef } from 'preact/hooks';
import './motion.css';

// Keep the native thumb draggable without rendering the whole page on every scroll.
export function useScrollHints() {
  useLayoutEffect(() => {
    const timers = new Map<HTMLElement, number>();
    const reveal = (event: Event) => {
      const pane = event.target;
      if (!(pane instanceof HTMLElement) || !pane.hasAttribute('data-scroll-pane')) return;
      pane.setAttribute('data-scrolling', '');
      window.clearTimeout(timers.get(pane));
      timers.set(
        pane,
        window.setTimeout(() => {
          pane.removeAttribute('data-scrolling');
          timers.delete(pane);
        }, 650),
      );
    };
    // Scroll does not bubble. Capture nested lists and top-layer panels independently.
    document.addEventListener('scroll', reveal, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', reveal, true);
      for (const [pane, timer] of timers) {
        window.clearTimeout(timer);
        pane.removeAttribute('data-scrolling');
      }
    };
  }, []);
}

// Measure real button boxes, including nonuniform labels, zoom and wrapped layouts.
export function useRail<T extends HTMLElement>(active: number, hidden = false) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const rail = ref.current;
    if (!rail) return;
    const button = rail.querySelector<HTMLElement>(
      ':scope > button[aria-current="page"], :scope > button[aria-pressed="true"]',
    );
    if (!button) return;
    rail.classList.add('moving-rail');
    const measure = () => {
      const style = rail.style;
      style.setProperty('--rx', button.offsetLeft + 'px');
      style.setProperty('--ry', button.offsetTop + 'px');
      style.setProperty('--rw', button.offsetWidth + 'px');
      style.setProperty('--rh', button.offsetHeight + 'px');
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(rail);
    observer.observe(button);
    return () => observer.disconnect();
  }, [active, hidden]);
  return ref;
}

// Right-align place values. A changed glyph replaces only its own animation.
function Digit({ value, up }: { value: string; up: boolean }) {
  const previous = useRef(value),
    el = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const node = el.current!;
    if (previous.current !== value && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      node.dataset.from = previous.current;
      node.className = up ? 'digit up' : 'digit down';
      node.getAnimations().forEach((a) => {
        a.currentTime = 0;
        a.play();
      });
    }
    previous.current = value;
  }, [value]);
  return (
    <i class="digit" ref={el}>
      {value}
    </i>
  );
}
export function Roll({ value }: { value: number }) {
  const old = useRef(value);
  const text = String(value);
  useLayoutEffect(() => {
    old.current = value;
  }, [value]);
  return (
    <i class="rolling" role="img" aria-label={text}>
      {[...text].map((c, i) => (
        <Digit key={text.length - i} value={c} up={value > old.current} />
      ))}
    </i>
  );
}

// Move focus without activating a purchase preview, a page, or a filter.
export function browseRow(e: KeyboardEvent) {
  if (!(e.currentTarget instanceof HTMLElement) || e.defaultPrevented) return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button:enabled'))
    .filter(button => button.getClientRects().length);
  const i = buttons.indexOf(e.target as HTMLButtonElement);
  if (i < 0) return;
  const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1
    : e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : null;
  if (next === null) return;
  e.preventDefault();
  buttons[(next + buttons.length) % buttons.length].focus();
}
