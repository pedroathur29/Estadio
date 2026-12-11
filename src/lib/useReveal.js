// One short entrance, the first time a block is scrolled into view. The block is only held back
// when it starts below the screen, so nothing ever depends on the animation to be readable.
import { useLayoutEffect, useRef } from 'react';
import { prefersReducedMotion } from './motion';

export function useReveal() {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !window.IntersectionObserver || prefersReducedMotion()) return undefined;
    if (el.getBoundingClientRect().top < window.innerHeight) return undefined;
    let timer = 0;
    el.dataset.reveal = 'wait';
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        el.dataset.reveal = 'in';
        // gone once played, so rows filtered in later do not repeat the entrance
        timer = setTimeout(() => delete el.dataset.reveal, 1600);
      },
      { rootMargin: '0px 0px -15% 0px' },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      delete el.dataset.reveal;
    };
  }, []);
  return ref;
}
