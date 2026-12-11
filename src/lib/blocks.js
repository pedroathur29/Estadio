// How a sector is cut into the blocks shown one at a time. This is the only definition of a block:
// the 3D view, the flat map, the free-seat counts and the suggestion all read it from here.
import { seatLayout } from '../data/sectors';

const cache = new Map();

/** Seats per row in one block: fewer on narrow screens, so each one stays big enough to tap. */
export const blockSizeFor = () => (window.innerWidth <= 700 ? 10 : 20);

/**
 * Blocks of about `size` seats per row. On straight stands every row is cut at the same seat
 * positions. On curved ones rows have different lengths, so a block is a wedge: the seats that share
 * a stretch of the pitch edge, with the cuts taken from the longest row.
 */
export function seatBlocks(sector, size) {
  const id = `${sector.id}:${size}`;
  if (cache.has(id)) return cache.get(id);
  const { rows } = seatLayout(sector);
  const longest = rows.reduce((a, b) => (b.seats.length > a.seats.length ? b : a)).seats;
  const count = Math.max(1, Math.ceil(longest.length / size));
  const wedges = rows.some((r) => r.seats.length !== rows[0].seats.length);
  // where each block starts along the pitch edge, measured on the longest row
  const cuts = Array.from({ length: count - 1 }, (_, k) => {
    const i = Math.round(((k + 1) * longest.length) / count);
    return (longest[i - 1].u + longest[i].u) / 2;
  });
  const of = (u) => cuts.filter((cut) => u >= cut).length;

  // ranges[row][block] = [first seat, one past the last]
  const ranges = rows.map(({ seats }) =>
    Array.from({ length: count }, (_, b) => {
      if (!wedges) return [Math.min(seats.length, b * size), Math.min(seats.length, (b + 1) * size)];
      // seats are ordered along the edge: the block starts after every seat of the blocks before it
      const from = seats.filter((s) => of(s.u) < b).length;
      return [from, from + seats.filter((s) => of(s.u) === b).length];
    }),
  );

  const result = {
    count,
    wedges,
    /** Widest row of any block, in seats. */
    width: Math.max(...ranges.flat().map(([from, to]) => to - from)),
    range: (r, b) => ranges[r][b],
    blockOf: (r, i) => ranges[r].findIndex(([from, to]) => i >= from && i < to),
  };
  cache.set(id, result);
  return result;
}
