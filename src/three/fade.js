// Materials change over a few frames instead of at once, like the seat colours already do. The first
// call only sets the value; each returns true while there is still a way to go.
import * as THREE from 'three';
import { prefersReducedMotion } from '../lib/motion';

const to = new THREE.Color();

export const fadeStep = (dt) => (prefersReducedMotion() ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 9));

export function fadeColor(material, hex, k) {
  if (!material) return false;
  const c = material.color;
  to.set(hex);
  const far = Math.abs(c.r - to.r) + Math.abs(c.g - to.g) + Math.abs(c.b - to.b) > 0.006;
  if (!material.userData.colorSet || !far) {
    material.userData.colorSet = true;
    c.copy(to);
    return false;
  }
  c.lerp(to, k);
  return true;
}

export function fadeOpacity(material, value, k) {
  if (!material) return false;
  if (!material.userData.opacitySet || Math.abs(material.opacity - value) <= 0.006) {
    material.userData.opacitySet = true;
    material.opacity = value;
    return false;
  }
  material.opacity += (value - material.opacity) * k;
  return true;
}
