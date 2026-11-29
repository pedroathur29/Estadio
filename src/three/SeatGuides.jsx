// Signs around the block of seats on screen, so the close view can be read: row letters at both
// ends of each row, seat numbers along the front row and the side where the pitch is.
import { useEffect, useMemo } from 'react';
import { SECTOR_BY_ID, ROW_LETTERS, seatLayout } from '../data/sectors';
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

/** Point `distance` metres from a seat towards the pitch (seats face it). */
const ahead = (seat, distance) => [seat.x - Math.sin(seat.rot) * distance, seat.y + 0.4, seat.z - Math.cos(seat.rot) * distance];

function signsFor(sector, from, size) {
  const { rows } = seatLayout(sector);
  const signs = [];
  rows.forEach((row, r) => {
    const part = row.seats.slice(from, from + size);
    if (part.length < 2) return;
    const last = part.length - 1;
    const letter = ROW_LETTERS[r];
    signs.push({ id: `l${r}`, text: letter, position: beyond(part[0], part[1], 1.05), width: 0.8 });
    signs.push({ id: `r${r}`, text: letter, position: beyond(part[last], part[last - 1], 1.05), width: 0.8 });
  });

  const front = rows[0].seats.slice(from, from + size);
  if (!front.length) return signs;
  // numbers line up as columns only where every row is the same length (straight stands);
  // on curves just the two ends of row A are labelled, which is exact for that row
  const aligned = rows.every((row) => row.seats.length === rows[0].seats.length);
  front.forEach((seat, i) => {
    if (!aligned && i !== 0 && i !== front.length - 1) return;
    signs.push({ id: `n${i}`, text: String(from + i + 1), position: ahead(seat, NUMBERS_AHEAD), width: 0.85 });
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
