// "Just chosen" feedback. The moment of each change is taken from the purchase state itself, so a
// screen or panel that merely shows up again does not replay what the buyer has already seen.
import { useLayoutEffect, useRef } from 'react';
import { useStore } from '../store';
import { prefersReducedMotion } from './motion';

const WINDOW_MS = 700;
const changedAt = new Map();

useStore.subscribe((s, prev) => {
  const now = performance.now();
  const mark = (id) => changedAt.set(id, now);
  if (s.sectorId !== prev.sectorId) mark('sector');
  if (s.seats !== prev.seats) {
    s.seats.filter((x) => !prev.seats.some((p) => p.key === x.key)).forEach((x) => mark(`seat:${x.key}`));
    if (s.seats.length < prev.seats.length) mark('removed');
  }
  if (s.ticketTypes !== prev.ticketTypes) {
    s.seats.forEach((x) => s.ticketTypes[x.key] !== prev.ticketTypes[x.key] && mark(`seat:${x.key}`));
  }
  if (s.seats !== prev.seats || s.ticketTypes !== prev.ticketTypes) mark('total');
});

export const justChanged = (id) => performance.now() - (changedAt.get(id) ?? -Infinity) < WINDOW_MS;

// "mark" is colour only; "enter" also rises, unless motion is reduced
const EFFECTS = {
  mark: () => [[{ backgroundColor: 'rgba(255, 194, 26, 0.55)' }, { backgroundColor: 'rgba(255, 194, 26, 0)' }], 1200],
  enter: () => [
    prefersReducedMotion()
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }],
    320,
  ],
};

/** Ref for an element that reacts when `id` has just changed. `version` replays it in place. */
export function useFlash(id, effect = 'enter', version) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (!ref.current?.animate || !justChanged(id)) return;
    const [frames, duration] = EFFECTS[effect]();
    ref.current.animate(frames, { duration, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
  }, [id, effect, version]);
  return ref;
}
