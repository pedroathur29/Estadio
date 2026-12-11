// What every screen shares with the home: a night heading closed by a tape, a tape that sweeps
// across the page when the screen changes, and a burst of stubs for a confirmed order.
import { useEffect, useRef, useState } from 'react';
import Kinetic from './arena/Kinetic';
import { Boards, PAGE_BOARDS } from './Tapes';
import { prefersReducedMotion } from '../lib/motion';

/** A tilted yellow tape that closes a night heading and overlaps the page below. */
export const Strip = () => (
  <div className="arena id-tape">
    <Boards items={PAGE_BOARDS} />
  </div>
);

export function PageHead({ eyebrow, title, sub }) {
  return (
    <section className="id-head night">
      <div className="wrap">
        <p className="id-eyebrow">
          <i aria-hidden="true" />
          {eyebrow}
        </p>
        <h1>
          <Kinetic text={title} now />
        </h1>
        {sub && <p className="page-sub">{sub}</p>}
      </div>
      <Strip />
    </section>
  );
}

/** Sweeps a tape across the window each time the screen changes (not on the first load). */
export function Wipe({ screen, quiet }) {
  const before = useRef(screen);
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (before.current === screen) return;
    before.current = screen;
    if (!quiet && !prefersReducedMotion()) setRun((n) => n + 1);
  }, [screen, quiet]);
  if (!run) return null;
  return (
    <div className="wipe" key={run} aria-hidden="true">
      <div className="arena wipe-band">
        <Boards items={PAGE_BOARDS} />
      </div>
    </div>
  );
}

/** Small yellow and dark stubs thrown up from the check mark, once. */
export function Burst() {
  return (
    <div className="burst" aria-hidden="true">
      {Array.from({ length: 20 }, (_, i) => (
        <i key={i} style={{ '--a': `${(i / 20) * 360 + (i % 3) * 6}deg`, '--d': `${70 + ((i * 37) % 90)}px`, '--r': `${(i * 83) % 360}deg`, '--t': `${(i % 5) * 45}ms` }} />
      ))}
    </div>
  );
}
