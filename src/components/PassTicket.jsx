import { useMemo } from 'react';
import { IssuedTicket } from './LiveTicket';
import { seeded } from '../lib/rng';

/** Decorative QR-like pattern (not a real, scannable code). */
function FakeCode({ seed }) {
  const cells = useMemo(() => {
    const r = seeded(seed);
    const n = 21;
    const out = [];
    const finder = (x, y) =>
      [[0, 0], [n - 7, 0], [0, n - 7]].some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) if (!finder(x, y) && r() > 0.52) out.push([x, y]);
    return out;
  }, [seed]);
  const finder = (x, y) => (
    <g transform={`translate(${x} ${y})`}>
      <rect width="7" height="7" fill="#101a33" />
      <rect x="1" y="1" width="5" height="5" fill="#fff" />
      <rect x="2" y="2" width="3" height="3" fill="#101a33" />
    </g>
  );
  return (
    <svg viewBox="-1 -1 23 23" className="fakecode" role="img" aria-label="Código ilustrativo do ingresso (não válido)">
      <rect x="-1" y="-1" width="23" height="23" fill="#fff" />
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#101a33" />
      ))}
      {finder(0, 0)}
      {finder(14, 0)}
      {finder(0, 14)}
    </svg>
  );
}

/** One issued (demonstration) ticket of an order. */
export default function PassTicket({ order, line }) {
  return <IssuedTicket order={order} line={line} code={<FakeCode seed={`${order.code}-${line.key}`} />} />;
}
