// Going from one 3D screen to the other builds a new canvas. The last picture of the old one covers
// the stage until the new one has drawn, so there is no dark gap between them. No three.js here:
// the pages import this without pulling the 3D chunk into the first download.
import { useStore } from '../store';

const FRESH_MS = 1500;
let grabber = null;
let shot = null;

const is3d = (s) => s.view === 'stadium' || (s.view === 'seats' && s.seatView === '3d');

/** The mounted canvas says how to take its picture; returns the function that withdraws it. */
export function setGrabber(fn) {
  grabber = fn;
  return () => {
    if (grabber === fn) grabber = null;
  };
}

// store listeners run before React redraws, so the old canvas is still there
useStore.subscribe((s, prev) => {
  if (!grabber || (s.view === prev.view && s.seatView === prev.seatView)) return;
  if (!is3d(s) || !is3d(prev)) return;
  try {
    shot = { url: grabber(), at: performance.now() };
  } catch {
    shot = null;
  }
});

export const lastFrame = () => (shot && performance.now() - shot.at < FRESH_MS ? shot.url : null);
