import { useEffect, useState } from 'react';
import { prefersReducedMotion } from './motion';

/** Keeps the last value on screen for `ms` after it goes away, so it can leave instead of vanishing. */
export function useExit(value, ms) {
  const [kept, setKept] = useState(value);
  // adopt a new value during render, so there is never a frame without it
  if (value && value !== kept) setKept(value);
  useEffect(() => {
    if (value || !kept) return undefined;
    const t = setTimeout(() => setKept(null), prefersReducedMotion() ? 0 : ms);
    return () => clearTimeout(t);
  }, [value, kept, ms]);
  const shown = value || kept;
  return [shown, !value && !!shown];
}
