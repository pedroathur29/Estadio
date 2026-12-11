import { useLayoutEffect, useRef } from 'react';
import { prefersReducedMotion } from './motion';

/**
 * A bottom sheet that grows slides up to its new height. Only `transform` moves, so what measures
 * the sheet (the camera) sees the final size at once. Closing is immediate: sliding down would open
 * a gap under the sheet.
 */
export function useSheetRise(open, ref) {
  const own = useRef(null);
  const target = ref ?? own;
  const height = useRef(0);
  const was = useRef(open);
  useLayoutEffect(() => {
    const el = target.current;
    if (!el) return;
    const now = el.offsetHeight;
    const grew = now - height.current;
    if (open && !was.current && height.current && grew > 0 && window.innerWidth <= 860 && !prefersReducedMotion()) {
      el.animate?.([{ transform: `translateY(${grew}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
    }
    was.current = open;
    height.current = now;
  });
  return target;
}
