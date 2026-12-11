// Signs around the block of seats on screen, so the close view can be read: row letters at both
// ends of each row, seat numbers along the front row and the side where the pitch is.
import { useEffect, useMemo } from 'react';
import { SECTOR_BY_ID, ROW_LETTERS, seatLayout } from '../data/sectors';
import { seatBlocks } from '../lib/blocks';
import { useStore } from '../store';
import { makeSignTexture } from './textures';

/** Metres in front of row A where the numbers and the pitch sign stand; the camera leaves this room. */
export const NUMBERS_AHEAD = 1.1;
export const PITCH_AHEAD = 2.3;

const noRaycast = () => null;

/** Point next to `a`, on the opposite side of `b`, `distance` metres away. */
function beyond(a, b, distance) {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  const length = Math.hypot(dx, dz) || 1;
  return [a.x + (dx / length) * distance, a.y + 0.6, a.z + (dz / length) * distance];
}

/** The point as far from `centre` as `point`, on the other side. */
const mirror = (point, centre) => ({ x: 2 * centre.x - point.x, z: 2 * centre.z - point.z });

/** Point `distance` metres from a seat towards the pitch (seats face it). */
const ahead = (seat, distance) => [seat.x - Math.sin(seat.rot) * distance, seat.y + 0.4, seat.z - Math.cos(seat.rot) * distance];

export function signsFor(sector, position, size) {
  const { rows } = seatLayout(sector);
  const cut = seatBlocks(sector, size);
  const block = Math.min(cut.count - 1, Math.floor(position / size));
  const signs = [];
  rows.forEach(({ seats }, r) => {
    const [from, to] = cut.range(r, block);
    if (to <= from || seats.length < 2) return;
    // the direction of the row comes from the neighbouring seat, even if it is in the next block
    const first = seats[from];
    const last = seats[to - 1];
    const letter = ROW_LETTERS[r];
    signs.push({ id: `l${r}`, text: letter, position: beyond(first, seats[from + 1] ?? mirror(seats[from - 1], first), 1.05), width: 0.8 });
    signs.push({ id: `r${r}`, text: letter, position: beyond(last, seats[to - 2] ?? mirror(seats[to], last), 1.05), width: 0.8 });
  });

  const [start, end] = cut.range(0, block);
  const front = rows[0].seats.slice(start, end);
  if (!front.length) return signs;
  // numbers line up as columns only where every row is the same length (straight stands);
  // on curves just the two ends of row A are labelled, which is exact for that row
  const aligned = rows.every((row) => row.seats.length === rows[0].seats.length);
  front.forEach((seat, i) => {
    if (!aligned && i !== 0 && i !== front.length - 1) return;
    signs.push({ id: `n${i}`, text: String(start + i + 1), position: ahead(seat, NUMBERS_AHEAD), width: 0.85 });
  });
  const middle = front[Math.floor(front.length / 2)];
  signs.push({ id: 'pitch', text: 'CAMPO', position: ahead(middle, PITCH_AHEAD), width: 3.4 });
  return signs;
}

function Sign({ text, position, width }) {
  const height = 0.66;
  const texture = useMemo(() => makeSignTexture(text, width / height), [text, width]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <sprite position={position} scale={[width, height, 1]} raycast={noRaycast} renderOrder={4}>
      <spriteMaterial map={texture} transparent depthTest={false} toneMapped={false} />
    </sprite>
  );
}

export default function SeatGuides({ sectorId }) {
  const from = useStore((s) => s.seatBlock);
  const size = useStore((s) => s.seatBlockSize);
  const hidden = useStore((s) => s.cameraMode === 'pov');
  const signs = useMemo(() => (from == null ? [] : signsFor(SECTOR_BY_ID[sectorId], from, size)), [sectorId, from, size]);
  if (hidden) return null;
  return signs.map(({ id, ...sign }) => <Sign key={id} {...sign} />);
}
