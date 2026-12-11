// The faster the page is scrolled, the faster the tapes run and the more the lists lean. The cards
// also lean towards the pointer. Nothing runs while the page is still.
import { useEffect } from 'react';
import { prefersReducedMotion } from './motion';

export function useSpeed({ lean, tilt }) {
  useEffect(() => {
    if (prefersReducedMotion()) return undefined;
    let frame = 0;
    let last = scrollY;
    let then = 0;
    let speed = 0; // -1 to 1, eased

    const apply = () => {
      document.querySelectorAll('.boards-run').forEach((el) => el.getAnimations?.()[0]?.updatePlaybackRate(1 + Math.abs(speed) * 9));
      if (lean) document.querySelectorAll(lean).forEach((el) => el.style.setProperty('--speed', speed.toFixed(3)));
    };
    const step = (now) => {
      const dt = Math.min(now - then, 64) || 16;
      then = now;
      const raw = Math.max(-1, Math.min(1, (scrollY - last) / dt / 3));
      last = scrollY;
      speed += (raw - speed) * (1 - Math.exp(-dt / 140));
      if (Math.abs(speed) < 0.004 && !raw) {
        speed = 0;
        frame = 0;
      } else frame = requestAnimationFrame(step);
      apply();
    };
    const scroll = () => {
      if (frame) return;
      then = performance.now();
      frame = requestAnimationFrame(step);
    };

    const fine = matchMedia('(pointer: fine)').matches;
    let card = null;
    const level = () => {
      card?.style.removeProperty('--rx');
      card?.style.removeProperty('--ry');
      card = null;
    };
    const move = (e) => {
      const over = tilt && e.target.closest?.(tilt);
      if (over !== card) level();
      if (!over) return;
      card = over;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 16}deg`);
      card.style.setProperty('--rx', `${(0.5 - (e.clientY - r.top) / r.height) * 12}deg`);
    };

    addEventListener('scroll', scroll, { passive: true });
    if (fine) addEventListener('pointermove', move, { passive: true });
    return () => {
      removeEventListener('scroll', scroll);
      removeEventListener('pointermove', move);
      cancelAnimationFrame(frame);
      level();
    };
  }, [lean, tilt]);
}
