import { Suspense, memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import Stadium, { CLEAR_GLASS, COMPASS } from './Stadium';
import SeatPicker from './SeatPicker';
import SeatGuides, { PITCH_AHEAD, signsFor } from './SeatGuides';
import { setGrabber } from './handoff';
import { useStore } from '../store';
import { SECTOR_BY_ID, framing, seatLayout, viewpoint } from '../data/sectors';
import { prefersReducedMotion } from '../lib/motion';
import { PERIMETER, OUTER_D, ROOF_H, edgeAt } from '../lib/geometry';
import { lowEndDevice } from '../lib/webgl';
import { seatBlocks } from '../lib/blocks';

// modest devices (few cores / little memory) trade edge smoothing and resolution for fluidity
const glProps = { antialias: !lowEndDevice(), powerPreference: 'high-performance' };
const maxDpr = (dpr) => (lowEndDevice() ? Math.min(dpr, 1.25) : dpr);

function tuneRenderer(gl) {
  // reading shader logs forces a synchronous compile; only worth it while developing
  gl.debug.checkShaderErrors = import.meta.env.DEV;
}

/** Part of the screen the panels leave free, as the half-angle tangents the camera has there. */
function freeArea(size, insets, fov) {
  const i = insets ?? { top: 0, right: 0, bottom: 0, left: 0 };
  const width = Math.max(160, size.width - i.left - i.right - 16);
  const height = Math.max(160, size.height - i.top - i.bottom - 12);
  const t = Math.tan(THREE.MathUtils.degToRad(fov) / 2) / size.height;
  return { tanX: t * width, tanY: t * height, portrait: width / height < 0.95 };
}

/**
 * Camera that shows every point of `points` inside the free area, looking from the direction `dir`
 * (target → camera). Distance and centre depend on each other, so a few passes settle them.
 */
function fitCamera(points, dir, { tanX, tanY }) {
  const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
  const up = dir.clone().cross(right);
  const target = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
  let distance = 0;
  const p = new THREE.Vector3();
  for (let pass = 0; pass < 5; pass++) {
    distance = 0;
    for (const point of points) {
      p.copy(point).sub(target);
      const z = p.dot(dir);
      distance = Math.max(distance, z + Math.abs(p.dot(right)) / tanX, z + Math.abs(p.dot(up)) / tanY);
    }
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const point of points) {
      p.copy(point).sub(target);
      const depth = distance - p.dot(dir);
      const x = p.dot(right) / depth;
      const y = p.dot(up) / depth;
      [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
    }
    if (pass < 4) target.addScaledVector(right, ((x0 + x1) / 2) * distance).addScaledVector(up, ((y0 + y1) / 2) * distance);
  }
  return { target: target.toArray(), position: dir.clone().multiplyScalar(distance).add(target).toArray() };
}

// outline of the whole building (top of the roof and the ground) plus the compass letters
let bowl;
const bowlPoints = () =>
  (bowl ??= [
    ...Array.from({ length: 72 }, (_, k) => edgeAt((k / 72) * PERIMETER)).flatMap((e) =>
      [0, ROOF_H + 1.6].map((h) => new THREE.Vector3(e.x + e.nx * (OUTER_D + 1.8), h, e.z + e.nz * (OUTER_D + 1.8))),
    ),
    ...COMPASS.map((c) => new THREE.Vector3(...c.p)),
  ]);

function overviewGoal(size, insets) {
  const area = freeArea(size, insets, 42);
  // portrait: look along the pitch so the long axis runs up the screen
  const elevation = THREE.MathUtils.degToRad(area.portrait ? 62 : 44);
  const flat = Math.cos(elevation);
  const dir = area.portrait ? new THREE.Vector3(flat, Math.sin(elevation), 0) : new THREE.Vector3(0, Math.sin(elevation), flat);
  return fitCamera(bowlPoints(), dir, area);
}

// how steeply a sector is looked at; boxes sit under the upper tier, so almost level
const SECTOR_ELEVATION = { lower: 0.68, upper: 0.78, box: 0.3 };

function sectorGoal(sector, size, insets) {
  const rows = seatLayout(sector).rows;
  const points = rows.flatMap((r) =>
    [r.seats[0], r.seats[Math.floor(r.seats.length / 2)], r.seats[r.seats.length - 1]].map((s) => new THREE.Vector3(s.x, s.y + 1, s.z)),
  );
  const f = framing(sector);
  const back = new THREE.Vector3(f.position[0] - f.target[0], 0, f.position[2] - f.target[2]).normalize();
  const elevation = SECTOR_ELEVATION[sector.tier];
  const dir = back.multiplyScalar(Math.cos(elevation)).setY(Math.sin(elevation));
  const area = freeArea(size, insets, 42);
  // a little air around the sector, so its neighbours say where it is; boxes are only two rows,
  // so they get the whole width to keep the chairs readable
  const air = sector.tier === 'box' ? 0.96 : 0.78;
  return fitCamera(points, dir, { tanX: area.tanX * air, tanY: area.tanY * air });
}

// how steeply each level is seen while choosing seats; above the boxes the upper tier is cut away
const SEAT_ELEVATION = { lower: 0.74, upper: 0.66, box: 0.95 };

/** Lowest and highest position of `points` along `axis`, measured from `origin`. */
function extent(points, origin, axis) {
  const at = points.map((p) => p.clone().sub(origin).dot(axis));
  return [Math.min(...at), Math.max(...at)];
}

/** Camera that fits one block of seats in the part of the screen the panels leave free. */
export function blockFraming(sector, position, count, size, fov, insets) {
  const cut = seatBlocks(sector, count);
  const block = Math.min(cut.count - 1, Math.floor(position / count));
  const rows = seatLayout(sector).rows.map((row, r) => row.seats.slice(...cut.range(r, block))).filter((r) => r.length);
  if (!rows.length) return framing(sector);
  const seats = rows.flat().map((s) => new THREE.Vector3(s.x, s.y + 0.6, s.z));
  const centre = new THREE.Box3().setFromPoints(seats).getCenter(new THREE.Vector3());
  const middle = rows[Math.floor(rows.length / 2)];
  const { rot } = middle[Math.floor(middle.length / 2)];
  const elevation = SEAT_ELEVATION[sector.tier];
  // the screen's vertical axis, in the world: up the stand and away from the pitch side
  const up = new THREE.Vector3(Math.sin(rot) * Math.sin(elevation), Math.cos(elevation), Math.cos(rot) * Math.sin(elevation));
  // what has to fit from bottom to top: every seat (curved stands dip at the ends) plus the room in
  // front of row A for the seat numbers and the pitch sign
  const row = rows[0];
  const signs = [row[0], row[Math.floor(row.length / 2)], row[row.length - 1]].map(
    (s) => new THREE.Vector3(s.x - Math.sin(s.rot) * PITCH_AHEAD, s.y + 0.4, s.z - Math.cos(s.rot) * PITCH_AHEAD),
  );
  const levels = [...seats, ...signs].map((p) => p.clone().sub(centre).dot(up));
  const low = Math.min(...levels);
  const high = Math.max(...levels);
  const height = high - low + 3;
  centre.addScaledVector(up, (low + high) / 2);
  const mobile = size.width <= 860;
  const freeW = size.width - (mobile ? 20 : 400);
  // on small screens the page says how much the top bar and the order sheet really cover
  const freeH = mobile ? (insets ? size.height - insets.top - insets.bottom - 28 : size.height * 0.32) : size.height - 230;
  const focal = size.height / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));

  // across, what must fit are the row letters at both ends of every row. Measured point by point,
  // because the front rows are nearer to the camera and so spread wider on the screen
  const right = new THREE.Vector3(-Math.cos(rot), 0, Math.sin(rot));
  const back = new THREE.Vector3(-Math.sin(rot) * Math.cos(elevation), Math.sin(elevation), -Math.cos(rot) * Math.cos(elevation));
  const letters = signsFor(sector, position, count)
    .filter((sign) => /^[lr]/.test(sign.id))
    .map((sign) => new THREE.Vector3(...sign.position));
  const [left, end] = extent(letters, centre, right);
  centre.addScaledVector(right, (left + end) / 2);
  const across = letters.map((p) => {
    const from = p.clone().sub(centre);
    return from.dot(back) + ((Math.abs(from.dot(right)) + 0.55) * focal) / (freeW / 2);
  });
  const distance = Math.max(12, ...across, (height * focal) / Math.max(200, freeH));
  const flat = distance * Math.cos(elevation);
  return {
    target: centre.toArray(),
    // the seats face the pitch, so the camera stands on the pitch side of them
    position: [centre.x - Math.sin(rot) * flat, centre.y + distance * Math.sin(elevation), centre.z - Math.cos(rot) * flat],
  };
}

/** Eye position of a person sitting on one seat. */
function seatEye(sector, key) {
  const [r, i] = key.split('-').map(Number);
  const seat = seatLayout(sector).rows[r]?.seats[i];
  return seat && [seat.x - Math.sin(seat.rot) * 0.15, seat.y + 1.25, seat.z - Math.cos(seat.rot) * 0.15];
}

/**
 * Depth-buffer precision falls with the square of the distance and rises with the near plane. A fixed
 * near plane of 0.1 left the stacked ground layers (centimetres apart) fighting at overview distances,
 * so the near plane follows the viewing distance and only gets very close for the seat view.
 */
function fitNearPlane(camera, controls, goal) {
  const pov = useStore.getState().cameraMode === 'pov';
  const near = pov
    ? THREE.MathUtils.clamp(goal.active ? camera.position.distanceTo(goal.pos) * 0.02 : 0, 0.1, 5)
    : THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.02, 0.3, 5);
  if (Math.abs(camera.near - near) <= near * 0.02) return;
  camera.near = near;
  camera.updateProjectionMatrix();
}

// where the camera was when the last 3D screen went away, for the next one to start from
const lastPose = { saved: false, sectorId: null, position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 42, x: 0, y: 0 };

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Moves the camera along an arc around what it looks at, so a flight never cuts through the bowl. */
const arcFrom = new THREE.Spherical();
const arcTo = new THREE.Spherical();
const offset = new THREE.Vector3();
function arc(camera, controls, g, e) {
  arcFrom.setFromVector3(offset.copy(g.from).sub(g.fromTarget));
  arcTo.setFromVector3(offset.copy(g.pos).sub(g.target));
  const turn = THREE.MathUtils.euclideanModulo(arcTo.theta - arcFrom.theta + Math.PI, Math.PI * 2) - Math.PI;
  arcFrom.set(
    THREE.MathUtils.lerp(arcFrom.radius, arcTo.radius, e),
    THREE.MathUtils.lerp(arcFrom.phi, arcTo.phi, e),
    arcFrom.theta + turn * e,
  );
  camera.position.setFromSpherical(arcFrom).add(controls.target);
}

function CameraRig() {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const cameraMode = useStore((s) => s.cameraMode);
  const sectorId = useStore((s) => s.sectorId);
  const resetTick = useStore((s) => s.resetTick);
  const zoomTick = useStore((s) => s.zoomTick);
  const seatBlock = useStore((s) => s.seatBlock);
  const blockSize = useStore((s) => s.seatBlockSize);
  const povSeat = useStore((s) => s.povSeat);
  const insets = useStore((s) => s.seatInsets);
  // the seat view is fitted to the screen, so it is framed again when the free area changes
  const stage = useStore((s) => s.stageInsets);
  const screenKey =
    cameraMode === 'seats'
      ? `${size.width}x${size.height}:${insets?.top}:${insets?.bottom}`
      : cameraMode === 'pov'
        ? ''
        : `${size.width}x${size.height}:${stage?.top}:${stage?.right}:${stage?.bottom}:${stage?.left}`;
  const goal = useRef({
    pos: new THREE.Vector3(),
    target: new THREE.Vector3(),
    fov: 42,
    active: false,
    from: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    fromFov: 42,
    t: 0,
    duration: 0.9,
  });

  // Configure OrbitControls for each mode
  const configure = (mode, flying) => {
    if (!controls) return;
    controls.enablePan = mode !== 'pov';
    controls.enableZoom = mode !== 'pov';
    controls.rotateSpeed = mode === 'pov' ? -0.32 : 0.6;
    if (flying) {
      controls.minDistance = 0;
      controls.maxDistance = Infinity;
      controls.minPolarAngle = 0;
      controls.maxPolarAngle = Math.PI;
    } else if (mode === 'pov') {
      const d = camera.position.distanceTo(controls.target);
      controls.minDistance = d;
      controls.maxDistance = d;
      controls.minPolarAngle = Math.PI * 0.22;
      controls.maxPolarAngle = Math.PI * 0.6;
    } else {
      controls.minDistance = mode === 'seats' ? 5 : 18;
      controls.maxDistance = mode === 'seats' ? 110 : 760;
      controls.minPolarAngle = 0.05;
      controls.maxPolarAngle = Math.PI / 2 - 0.04;
    }
  };

  const depart = (duration) => {
    const g = goal.current;
    g.from.copy(camera.position);
    g.fromTarget.copy(controls ? controls.target : g.target);
    g.fromFov = camera.fov;
    g.t = 0;
    g.duration = duration;
    g.active = true;
  };

  const flyTo = (position, target, fov, seconds = 0.9) => {
    const g = goal.current;
    g.pos.set(...position);
    g.target.set(...target);
    g.fov = fov;
    depart(seconds);
    configure(useStore.getState().cameraMode, true);
  };

  const wasPov = useRef(false);
  const resume = useRef(lastPose.saved && lastPose.sectorId === sectorId);
  useLayoutEffect(() => {
    if (!resume.current) return;
    camera.position.copy(lastPose.position);
    camera.fov = lastPose.fov;
    camera.lookAt(lastPose.target);
    shift.current = { x: lastPose.x, y: lastPose.y };
    if (lastPose.x || lastPose.y) camera.setViewOffset(size.width, size.height, lastPose.x, lastPose.y, size.width, size.height);
    camera.updateProjectionMatrix();
    if (!controls) return;
    controls.target.copy(lastPose.target);
    resume.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, controls]);

  useEffect(() => {
    const sector = sectorId ? SECTOR_BY_ID[sectorId] : null;
    if (cameraMode === 'pov' && sector) {
      const from = (povSeat && seatEye(sector, povSeat)) || viewpoint(sector).eye;
      const eye = new THREE.Vector3(...from);
      const dir = new THREE.Vector3(0, 0, 0).sub(eye).normalize();
      const target = eye.clone().add(dir.multiplyScalar(0.6));
      // going down into the seat is the long, slow flight of the whole flow
      flyTo(from, target.toArray(), 62, wasPov.current ? 1.2 : 2.6);
    } else if (cameraMode === 'seats' && sector) {
      const f = blockFraming(sector, seatBlock ?? 0, blockSize, size, 42, insets);
      flyTo(f.position, f.target, 42);
    } else if (cameraMode === 'sector' && sector) {
      const f = sectorGoal(sector, size, stage);
      flyTo(f.position, f.target, 42);
    } else {
      const o = overviewGoal(size, stage);
      flyTo(o.position, o.target, 42);
    }
    wasPov.current = cameraMode === 'pov';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraMode, sectorId, resetTick, controls, seatBlock, blockSize, povSeat, screenKey]);

  // keep the subject clear of the side panel (desktop) or bottom sheet (mobile)
  const shift = useRef({ x: 0, y: 0 });
  const shiftGoal = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const mobile = size.width <= 860;
    if (cameraMode === 'seats') {
      const seatsY = insets ? (insets.bottom - insets.top) / 2 : size.height * 0.18;
      // on large screens the order panel is on the right, and the block picker takes room below
      shiftGoal.current = mobile ? { x: 0, y: seatsY } : { x: 180, y: 36 };
    } else if (cameraMode === 'pov' || !stage) {
      shiftGoal.current = { x: 0, y: 0 };
    } else {
      // put the centre of the picture in the middle of the area the panels leave free
      shiftGoal.current = { x: (stage.right - stage.left) / 2, y: (stage.bottom - stage.top) / 2 };
    }
  }, [cameraMode, size, insets, stage]);

  // zoom buttons
  useEffect(() => {
    if (!zoomTick.n || !controls) return;
    const mode = useStore.getState().cameraMode;
    if (mode === 'pov') {
      goal.current.fov = THREE.MathUtils.clamp(camera.fov + (zoomTick.dir > 0 ? -10 : 10), 30, 80);
      goal.current.pos.copy(camera.position);
      goal.current.target.copy(controls.target);
      depart(0.35);
      return;
    }
    const offset = camera.position.clone().sub(controls.target);
    const [min, max] = mode === 'seats' ? [5, 110] : [18, 760];
    const len = THREE.MathUtils.clamp(offset.length() * (zoomTick.dir > 0 ? 0.72 : 1.38), min, max);
    offset.setLength(len);
    goal.current.pos.copy(controls.target).add(offset);
    goal.current.target.copy(controls.target);
    goal.current.fov = camera.fov;
    depart(0.35);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoomTick]);

  // user takes over → stop the automatic flight (except while entering the seat view)
  useEffect(() => {
    if (!controls) return;
    const onStart = () => {
      if (useStore.getState().cameraMode !== 'pov' && goal.current.active) {
        goal.current.active = false;
        configure(useStore.getState().cameraMode, false);
      }
    };
    controls.addEventListener('start', onStart);
    return () => controls.removeEventListener('start', onStart);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controls]);

  useFrame((_, dt) => {
    const reduced = prefersReducedMotion();
    // reduced motion: camera jumps straight to its goal and drag inertia is off
    if (controls) controls.enableDamping = !reduced;
    const s = shift.current;
    const sg = shiftGoal.current;
    if (Math.abs(s.x - sg.x) > 0.5 || Math.abs(s.y - sg.y) > 0.5 || camera.view?.enabled) {
      const ks = reduced ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 4);
      s.x += (sg.x - s.x) * ks;
      s.y += (sg.y - s.y) * ks;
      if (Math.abs(s.x) < 0.5 && Math.abs(s.y) < 0.5 && sg.x === 0 && sg.y === 0) {
        s.x = 0;
        s.y = 0;
        camera.clearViewOffset();
      } else {
        camera.setViewOffset(size.width, size.height, s.x, s.y, size.width, size.height);
      }
      if (Math.abs(s.x - sg.x) > 0.5 || Math.abs(s.y - sg.y) > 0.5) invalidate();
    }
    const g = goal.current;
    if (!controls) return;
    if (g.active) {
      invalidate(); // keep rendering until the flight lands
      // generous clamp: on slow devices the flight takes about the same time, with fewer frames
      g.t = reduced ? 1 : Math.min(1, g.t + Math.min(dt, 0.15) / g.duration);
      const e = easeInOut(g.t);
      controls.target.lerpVectors(g.fromTarget, g.target, e);
      if (cameraMode === 'pov') camera.position.lerpVectors(g.from, g.pos, e);
      else arc(camera, controls, g, e);
      camera.fov = THREE.MathUtils.lerp(g.fromFov, g.fov, e);
      camera.updateProjectionMatrix();
      // movimento reduzido: o salto precisa ser desenhado já olhando para o novo alvo
      if (reduced) controls.update();
      if (g.t >= 1) {
        camera.position.copy(g.pos);
        controls.target.copy(g.target);
        g.active = false;
        configure(useStore.getState().cameraMode, false);
      }
    }
    // after the camera has moved, so a reduced-motion jump is drawn with the right near plane
    fitNearPlane(camera, controls, g);
    if (!resume.current) {
      Object.assign(lastPose, { saved: true, sectorId, fov: camera.fov, x: s.x, y: s.y });
      lastPose.position.copy(camera.position);
      lastPose.target.copy(controls.target);
    }
  });

  return null;
}

/** Renders the field view of a sector into a still image (shown in the side panel). */
function ViewCapture() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const cam = useMemo(() => new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000), []);
  const wait = useRef(0);

  useFrame(() => {
    const id = useStore.getState().captureId;
    if (!id) {
      wait.current = 0;
      return;
    }
    invalidate();
    // give the highlight colours a few frames to settle
    if (wait.current++ < 12) return;
    wait.current = 0;
    const vp = viewpoint(SECTOR_BY_ID[id]);
    cam.position.set(...vp.eye);
    cam.lookAt(vp.edge[0] * 0.15, 0, vp.edge[1] * 0.15);
    cam.updateMatrixWorld();

    const W = size.width;
    const H = size.height;
    let vw = W;
    let vh = (W * 9) / 16;
    if (vh > H) {
      vh = H;
      vw = (H * 16) / 9;
    }
    gl.setViewport(0, H - vh, vw, vh);
    gl.setScissor(0, H - vh, vw, vh);
    gl.setScissorTest(true);
    // the still is taken from a seat: use the detailed chairs even if the main camera is far away
    const swapped = [];
    const windows = [];
    // and show them as they look from the seat: no highlight on the sector, no aisle markers
    const restore = [];
    scene.traverse((o) => {
      if (o.userData.overlay && o.visible) {
        o.visible = false;
        restore.push(() => {
          o.visible = true;
        });
      }
      if (o.userData.sectorId === id) {
        const { color, emissive } = o.material;
        const before = [color.clone(), emissive.clone()];
        color.copy(o.userData.restColor);
        emissive.setScalar(0);
        restore.push(() => {
          color.copy(before[0]);
          emissive.copy(before[1]);
        });
      }
      if (o.userData.windowOf === id) {
        // the box's own window must not cover the view from inside it
        const m = o.material;
        windows.push([m, m.opacity, m.depthWrite, m.emissiveIntensity]);
        Object.assign(m, { opacity: CLEAR_GLASS, depthWrite: false, emissiveIntensity: 0 });
      }
      const full = o.userData.fullGeometry;
      if (full && o.geometry !== full) {
        swapped.push([o, o.geometry]);
        o.geometry = full;
      }
    });
    gl.render(scene, cam);
    restore.forEach((undo) => undo());
    swapped.forEach(([o, geometry]) => {
      o.geometry = geometry;
    });
    windows.forEach(([m, opacity, depthWrite, emissiveIntensity]) => {
      Object.assign(m, { opacity, depthWrite, emissiveIntensity });
    });
    const dpr = gl.getPixelRatio();
    const out = document.createElement('canvas');
    out.width = 640;
    out.height = 360;
    out.getContext('2d').drawImage(gl.domElement, 0, 0, vw * dpr, vh * dpr, 0, 0, 640, 360);
    gl.setScissorTest(false);
    gl.setViewport(0, 0, W, H);
    try {
      useStore.getState().storeShot(id, out.toDataURL('image/jpeg', 0.84));
    } catch {
      useStore.getState().storeShot(id, null);
    }
  });
  return null;
}

const IDLE_FPS = 20; // LED ribbon only
const BUSY_MS = 1500; // full frame rate after anything changes
const BUSY_MIN_FRAMES = 30; // so colour fades also finish on slow devices
const AMBIENT_MS = 20000; // without input for this long, the picture rests

/** Drives the explorer (frameloop="demand"): full rate while something changes, little or nothing otherwise. */
function ExplorerTicker() {
  const invalidate = useThree((s) => s.invalidate);
  const size = useThree((s) => s.size);
  const detector = useMemo(makeSlowDetector, []);
  useEffect(() => {
    let frame;
    let last = 0;
    let busyUntil = 0;
    let busyFrames = 0;
    let lastInput = 0;
    const wake = () => {
      lastInput = performance.now();
      busyUntil = lastInput + BUSY_MS;
      busyFrames = BUSY_MIN_FRAMES;
    };
    const touch = () => {
      lastInput = performance.now();
    };
    wake();
    const unsubscribe = useStore.subscribe(wake);
    const wakeEvents = ['pointerdown', 'pointerup', 'wheel', 'keydown'];
    wakeEvents.forEach((e) => window.addEventListener(e, wake, { capture: true, passive: true }));
    window.addEventListener('pointermove', touch, { passive: true });
    const tick = (now) => {
      frame = requestAnimationFrame(tick);
      detector.tick(now);
      if (now < busyUntil || busyFrames > 0) busyFrames -= 1;
      else if (detector.slow() || prefersReducedMotion() || now - lastInput > AMBIENT_MS || now - last < 1000 / IDLE_FPS - 2) return;
      last = now;
      detector.rendering();
      invalidate();
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
      wakeEvents.forEach((e) => window.removeEventListener(e, wake, { capture: true }));
      window.removeEventListener('pointermove', touch);
    };
  }, [invalidate, size, detector]);
  return null;
}

/** Lends the canvas picture to the next screen and tells this one when it has something to show. */
function Handoff({ onDrawn }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const frames = useRef(0);
  useEffect(
    () =>
      setGrabber(() => {
        gl.render(scene, camera);
        return gl.domElement.toDataURL('image/jpeg', 0.8);
      }),
    [gl, scene, camera],
  );
  useFrame(({ invalidate }) => {
    if (frames.current > 3) return;
    frames.current += 1;
    if (frames.current > 3) onDrawn?.();
    else invalidate();
  });
  return null;
}

/** `picking` is the id of the sector whose seats are being chosen, if any. */
export const ExplorerCanvas = memo(function ExplorerCanvas({ matchId, onContextLost, onDrawn, picking = null }) {
  return (
    <Canvas
      frameloop="demand"
      gl={glProps}
      onCreated={({ gl }) => {
        tuneRenderer(gl);
        // the GPU can drop the context (memory pressure, driver reset): let the page offer a way out
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          // leaving the screen also releases the context (after the canvas is gone): not a failure
          if (gl.domElement.isConnected) onContextLost?.();
        });
      }}
      dpr={[1, maxDpr(1.75)]}
      camera={{ position: [0, 220, 300], fov: 42, near: 0.1, far: 2500 }}
      onPointerMissed={(e) => {
        if (e.type === 'click') useStore.getState().setHovered(null);
      }}
    >
      {/* the fog starts beyond the farthest framing (portrait screens) */}
      <fog attach="fog" args={['#06080d', 480, 1200]} />
      <Suspense fallback={null}>
        <Stadium matchId={matchId} interactive picking={picking} />
        {picking && <SeatPicker matchId={matchId} sectorId={picking} />}
        {picking && <SeatGuides sectorId={picking} />}
      </Suspense>
      <OrbitControls makeDefault enableDamping dampingFactor={0.08} />
      <CameraRig />
      {/* the sector still is only needed by the stadium screen, and must not include the picking layer */}
      {!picking && <ViewCapture />}
      <ExplorerTicker />
      <Handoff onDrawn={onDrawn} />
    </Canvas>
  );
});

/**
 * Spots devices that cannot keep up: after a short warm-up, if most requested renders stalled the
 * page for longer than SLOW_FRAME_MS, `slow()` turns true and decorative animation should stop.
 * Call `tick(now)` on every animation frame and `rendering()` when a frame is requested.
 */
function makeSlowDetector() {
  let seen = 0;
  let recent = [];
  let slow = false;
  let previous = 0;
  let watching = 0; // the render lands in one of the two frames after the request
  let worst = 0;
  return {
    tick(now) {
      const gap = now - previous;
      previous = now;
      if (slow || watching === 0) return;
      worst = Math.max(worst, gap);
      watching -= 1;
      if (watching > 0 || worst > 1500) return; // very long gaps are tab switches, not render cost
      seen += 1;
      if (seen <= SLOW_WARMUP) return;
      recent = [...recent, worst > SLOW_FRAME_MS].slice(-SLOW_WINDOW);
      slow = recent.length === SLOW_WINDOW && recent.filter(Boolean).length >= SLOW_WINDOW - 1;
    },
    rendering() {
      if (watching > 0) return;
      watching = 2;
      worst = 0;
    },
    slow: () => slow,
  };
}

/** Where the camera stands at each step of the home story, after the poster. */
function storyPoses(width, height) {
  const aspect = width / height;
  const wide = width > 860;
  const sector = SECTOR_BY_ID['leste-inf'];
  const frame = framing(sector);
  const view = viewpoint(sector);
  const r = wide ? Math.max(215, 345 / aspect) : 270 / aspect;
  // wide screens keep the left third for the words, narrow ones the bottom
  const x = wide ? -width * 0.15 : 0;
  const y = wide ? 0 : height * 0.16;
  const target = new THREE.Vector3(...frame.target);
  const back = wide ? 1.6 : 1.9;
  return [
    { pos: new THREE.Vector3(Math.cos(1.95) * r, r * 0.62, Math.sin(1.95) * r), target: new THREE.Vector3(), fov: 38, x, y },
    { pos: new THREE.Vector3(...frame.position).sub(target).multiplyScalar(back).add(target), target, fov: 40, x, y },
    {
      pos: new THREE.Vector3(...view.eye),
      target: new THREE.Vector3(view.edge[0] * 0.12, 0, view.edge[1] * 0.12),
      fov: wide ? 62 : 78,
      x: wide ? -width * 0.1 : 0,
      y: wide ? 0 : height * 0.12,
    },
  ];
}

const smooth = (t) => t * t * (3 - 2 * t);

function HeroOrbit({ story }) {
  const { camera, size, scene } = useThree();
  const poses = useMemo(() => (story ? storyPoses(size.width, size.height) : null), [story, size.width, size.height]);
  const orbit = useMemo(() => new THREE.Vector3(), []);
  const look = useMemo(() => new THREE.Vector3(), []);
  const t = useRef(0.6);
  // 0 → 1 while the camera comes down on arrival
  const arrival = useRef(prefersReducedMotion() ? 1 : 0);
  useFrame((_, dt) => {
    const s = story?.current;
    if (s) s.shown += (s.p - s.shown) * (1 - Math.exp(-Math.min(dt, 0.05) * 8));
    // the slow turn belongs to the poster only
    if (!prefersReducedMotion() && !(s && s.shown > 0.02)) t.current += Math.min(dt, 0.05) * 0.06;
    arrival.current = Math.min(1, arrival.current + Math.min(dt, 0.05) / 1.6);
    const away = 1 + 0.35 * (1 - arrival.current) ** 3;
    // the narrower the space, the farther back the camera has to be to fit the bowl
    // behind the whole screen, the stadium is still sized and centred for the poster's own space
    const stageH = s ? s.stageH : size.height;
    const r = (Math.max(142, 250 / (size.width / stageH)) * size.height) / stageH;
    orbit.set(Math.cos(t.current) * r * away, r * 0.5 * away * away, Math.sin(t.current) * r * away);
    // the haze starts behind the bowl however far the screen shape puts the camera
    const haze = (distance) => {
      if (!scene.fog) return;
      scene.fog.near = Math.max(260, distance + 110);
      scene.fog.far = scene.fog.near + 540;
    };
    if (!s) {
      haze(orbit.length());
      camera.position.copy(orbit);
      camera.lookAt(0, 0, 0);
      return;
    }
    const p = Math.min(3, s.shown);
    const i = Math.min(2, Math.floor(p));
    const f = smooth(p - i);
    const posterY = size.height / 2 - s.stageY;
    const from = i ? poses[i - 1] : null;
    const to = poses[i];
    let x;
    let y;
    if (from) {
      camera.position.lerpVectors(from.pos, to.pos, f);
      look.lerpVectors(from.target, to.target, f);
      camera.fov = THREE.MathUtils.lerp(from.fov, to.fov, f);
      x = THREE.MathUtils.lerp(from.x, to.x, f);
      y = THREE.MathUtils.lerp(from.y, to.y, f);
    } else {
      // around the bowl rather than through it
      arcFrom.setFromVector3(orbit);
      arcTo.setFromVector3(to.pos);
      const turn = THREE.MathUtils.euclideanModulo(arcTo.theta - arcFrom.theta + Math.PI, Math.PI * 2) - Math.PI;
      arcFrom.set(THREE.MathUtils.lerp(arcFrom.radius, arcTo.radius, f), THREE.MathUtils.lerp(arcFrom.phi, arcTo.phi, f), arcFrom.theta + turn * f);
      camera.position.setFromSpherical(arcFrom);
      look.set(0, 0, 0);
      camera.fov = to.fov;
      x = THREE.MathUtils.lerp(0, to.x, f);
      y = THREE.MathUtils.lerp(posterY, to.y, f);
    }
    haze(camera.position.length());
    camera.lookAt(look);
    camera.near = p > 2.4 ? 0.3 : p > 1.5 ? 2 : 5;
    camera.setViewOffset(size.width, size.height, x, y, size.width, size.height);
    camera.updateProjectionMatrix();
  });
  return null;
}

const HERO_FPS = 30;
const SLOW_FRAME_MS = 80; // below ~12 fps the animation costs more than it gives
const SLOW_WARMUP = 4; // first frames include shader compilation
const SLOW_WINDOW = 6;
// with reduced motion: enough frames for colours to settle, then the picture stays still
const SETTLE_FRAMES = 45;

/** Drives the hero (frameloop="demand"): at most HERO_FPS while `active`, nothing otherwise. */
function HeroTicker({ active, story, onSlow }) {
  const invalidate = useThree((s) => s.invalidate);
  const detector = useMemo(makeSlowDetector, []);
  useEffect(() => {
    if (detector.slow()) onSlow?.();
    if (!active || detector.slow()) return undefined; // too slow: the last picture stays
    let frame;
    let last = 0;
    let still = 0;
    const tick = (now) => {
      detector.tick(now);
      if (detector.slow()) {
        onSlow?.();
        return;
      }
      frame = requestAnimationFrame(tick);
      const s = story?.current;
      const moving = !!s && Math.abs(s.p - s.shown) > 0.002;
      // a moving camera follows the scroll at full rate; the poster's slow turn does not need it
      if (!moving && now - last < 1000 / HERO_FPS - 2) return; // -2ms tolerance for vsync jitter
      last = now;
      // down the page, with the camera at rest, there is nothing new to draw
      if (s && !moving && s.p > 0.02) {
        if (s.extra <= 0) return;
        s.extra -= 1;
      }
      if (!prefersReducedMotion()) still = 0;
      else if (still >= SETTLE_FRAMES) return;
      else still += 1;
      detector.rendering();
      invalidate();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, story, onSlow, invalidate, detector]);
  return null;
}

/** Decorative home scene. Loaded and mounted by components/HeroStage. */
export function HeroCanvas({ matchId, active, onDrawn, story, highlight, onSlow }) {
  return (
    <Canvas
      frameloop="demand"
      gl={glProps}
      dpr={[1, maxDpr(1.5)]}
      // the home camera never gets closer than ~60 m to anything, so a far near plane is safe
      camera={{ position: [150, 80, 150], fov: 38, near: 5, far: 2500 }}
      onCreated={({ gl }) => {
        tuneRenderer(gl);
        onDrawn?.();
      }}
    >
      <fog attach="fog" args={['#06080d', 260, 800]} />
      <Suspense fallback={null}>
        <Stadium matchId={matchId} highlight={highlight} />
      </Suspense>
      <HeroOrbit story={story} />
      <HeroTicker active={active} story={story} onSlow={onSlow} />
    </Canvas>
  );
}
