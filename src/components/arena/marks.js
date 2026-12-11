// Where on the track each part of the journey happens. No three.js here: the page uses this before the 3D.
import { SECTOR_BY_ID, viewpoint } from '../../data/sectors';

export const clamp = (v) => Math.min(1, Math.max(0, v));
/** Eased progress of `p` between two marks. */
export const span = (p, a, b) => {
  const t = clamp((p - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = (a, b, k) => a + (b - a) * k;

/** The part of the track the poster-to-plan passage takes; the rest are marks on the whole track. */
export const PASSAGE = 0.32;
export const TO_SECTOR = [0.38, 0.52];
export const TO_SEAT = [0.6, 0.76];
export const TO_TICKET = [0.84, 0.96];

/** A rectangle relative to the stage. */
export const box = (stage, name) => {
  const s = stage.getBoundingClientRect();
  const r = stage.querySelector(name).getBoundingClientRect();
  return { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height };
};

export const progress = (track, stage) => clamp(-track.getBoundingClientRect().top / (track.offsetHeight - stage.offsetHeight));

export const POSTER = { position: [150, 105, 130], target: [0, 0, 0], fov: 34, fit: [104, 66] };
// north is wherever the stand behind the north goal is
const [nx, nz] = viewpoint(SECTOR_BY_ID['norte-inf']).edge;
const NORTH = [nx / Math.hypot(nx, nz), 0, nz / Math.hypot(nx, nz)];
export const PLAN = { position: [-NORTH[0] * 0.001, 1, -NORTH[2] * 0.001], target: [0, 0, 0], up: NORTH, fov: 24, fit: [78, 98] };
// from across the pitch, a little above, so the stand's roof does not hide the seats
export const sectorShot = (sector) => {
  const [x, z] = viewpoint(sector).edge;
  const length = Math.hypot(x, z);
  return { target: [x * 0.45, 4, z * 0.45], from: [(-x / length) * 0.82, 0.57, (-z / length) * 0.82], fov: 30, fit: [84, 60] };
};
export const seatShot = (sector) => {
  const { eye, edge } = viewpoint(sector);
  return { eye, target: [edge[0] * 0.12, 0, edge[1] * 0.12], fov: 52, tallFov: 68 };
};
