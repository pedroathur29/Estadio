// A mouse wheel moves in steps, which shows as jumps in anything tied to the scroll. While the
// calling page is mounted, each step becomes a target the page eases towards. Touch screens and
// touchpads already scroll with momentum, and reduced motion keeps the plain scroll.
import { useEffect } from 'react';
import { prefersReducedMotion } from './motion';

// time constant of the approach, in ms: one flick of the wheel settles in about half a second
const EASE = 120;

/** A panel with a scroll of its own (a list, a drawer) keeps the wheel. */
const insideScroller = (el) => {
  for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    const { overflowY } = getComputedStyle(n);
    if ((overflowY === 'auto' || overflowY === 'scroll') && n.scrollHeight > n.clientHeight + 1) return true;
  }
  return false;
};

export function useGlide(enabled = true) {
  useEffect(() => {
    if (!enabled || prefersReducedMotion() || !matchMedia('(pointer: fine)').matches) return undefined;
    let target = 0;
    let at = 0;
    let seen = 0;
    let frame = 0;
    let then = 0;
    let touchpad = false;

    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };
    const step = (now) => {
      // something else moved the page (keyboard, scrollbar, a link): leave it be
      if (Math.abs(scrollY - seen) > 2) return stop();
      at += (target - at) * (1 - Math.exp(-Math.min(now - then, 64) / EASE));
      then = now;
      if (Math.abs(target - at) < 0.5) at = target;
      scrollTo({ top: at, behavior: 'instant' });
      seen = scrollY;
      frame = at === target ? 0 : requestAnimationFrame(step);
    };
    const wheel = (e) => {
      // a wheel moves in whole notches (a hundred or so); a touchpad sends many small steps
      if (e.deltaMode === 0 && Math.abs(e.deltaY) < 40) touchpad = true;
      if (touchpad) return stop();
      if (e.defaultPrevented || e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (e.target.closest?.('select, textarea, [data-own-scroll]') || insideScroller(e.target)) return;
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1);
      const running = frame && Math.abs(scrollY - seen) <= 2;
      if (!running) at = seen = target = scrollY;
      target = Math.min(document.documentElement.scrollHeight - innerHeight, Math.max(0, target + delta));
      if (!running) {
        stop();
        then = performance.now();
        frame = requestAnimationFrame(step);
      }
    };
    addEventListener('wheel', wheel, { passive: false });
    return () => {
      removeEventListener('wheel', wheel);
      stop();
    };
  }, [enabled]);
}
