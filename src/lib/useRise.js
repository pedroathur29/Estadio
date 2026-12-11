// Blocks rise into place, one after the other, the first time they are scrolled into view. Only
// blocks that start below the screen are held back, so nothing depends on the animation to be read.
import { useLayoutEffect } from 'react';
import { prefersReducedMotion } from './motion';

export function useRise(selector) {
  useLayoutEffect(() => {
    if (!window.IntersectionObserver || prefersReducedMotion()) return undefined;
    const waiting = [...document.querySelectorAll(selector)].filter((el) => el.getBoundingClientRect().top > innerHeight);
    const timers = [];
    const observer = new IntersectionObserver(
      (entries) => {
        entries
          .filter((e) => e.isIntersecting)
          .forEach(({ target }, i) => {
            observer.unobserve(target);
            target.style.setProperty('--delay', `${Math.min(i, 5) * 90}ms`);
            target.dataset.rise = 'in';
            // gone once played, so hover and filtering are not held by its transition
            timers.push(setTimeout(() => delete target.dataset.rise, 1800));
          });
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    waiting.forEach((el) => {
      el.dataset.rise = 'wait';
      observer.observe(el);
    });
    return () => {
      observer.disconnect();
      timers.forEach(clearTimeout);
      waiting.forEach((el) => delete el.dataset.rise);
    };
  }, [selector]);
}
