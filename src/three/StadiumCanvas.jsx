import { Suspense, memo, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import Stadium, { CLEAR_GLASS } from './Stadium';
import SeatPicker from './SeatPicker';
import SeatGuides, { PITCH_AHEAD } from './SeatGuides';
import { useStore } from '../store';
import { SECTOR_BY_ID, framing, seatLayout, viewpoint } from '../data/sectors';
import { prefersReducedMotion } from '../lib/motion';
import { lowEndDevice } from '../lib/webgl';

// modest devices (few cores / little memory) trade edge smoothing and resolution for fluidity
const glProps = { antialias: !lowEndDevice(), powerPreference: 'high-performance' };
const maxDpr = (dpr) => (lowEndDevice() ? Math.min(dpr, 1.25) : dpr);

function tuneRenderer(gl) {
  // reading shader logs forces a synchronous compile; only worth it while developing
  gl.debug.checkShaderErrors = import.meta.env.DEV;
}

function overviewGoal(aspect) {
  // pull back further on narrow / portrait screens
  if (aspect < 0.8) {
    // portrait: look along the pitch so the long axis runs up the screen.
    // Never closer than the base distance, or wider portraits (tablets) crop the bowl.
    const f = THREE.MathUtils.clamp(0.6 / aspect, 1.06, 1.25);
    return { position: [175 * f, 255 * f, 0], target: [-6, 0, 0] };
  }
  const f = aspect < 1 ? 1.45 : aspect < 1.4 ? 1.2 : 1;
  return { position: [0, 105 * f, 150 * f], target: [0, 2, 0] };
}

// how steeply each level is seen while choosing seats; above the boxes the upper tier is cut away
const SEAT_ELEVATION = { lower: 0.74, upper: 0.66, box: 0.95 };

/** Camera that fits one block of seats in the part of the screen the panels leave free. */
function blockFraming(sector, from, count, size, fov, insets) {
  const rows = seatLayout(sector).rows.map((row) => row.seats.slice(from, from + count)).filter((r) => r.length);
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
  // across, one row is what must fit (plus its letters): on curves each row's block sits a little
  // further along, and fitting all of them at once would shrink the seats
  const width = Math.max(...rows.map((r) => Math.hypot(r[r.length - 1].x - r[0].x, r[r.length - 1].z - r[0].z))) + 3;

  const mobile = size.width <= 860;
  const freeW = size.width - (mobile ? 20 : 480);
  // on small screens the page says how much the top bar and the order sheet really cover
  const freeH = mobile ? (insets ? size.height - insets.top - insets.bottom - 28 : size.height * 0.32) : size.height - 230;
  const focal = size.height / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
  const distance = Math.max(12, (width * focal) / freeW, (height * focal) / Math.max(200, freeH));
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
  const screenKey = cameraMode === 'seats' ? `${size.width}x${size.height}:${insets?.top}:${insets?.bottom}` : '';
  const goal = useRef({
    pos: new THREE.Vector3(),
    target: new THREE.Vector3(),
    fov: 42,
    active: false,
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
      controls.maxDistance = mode === 'seats' ? 110 : 360;
      controls.minPolarAngle = 0.05;
      controls.maxPolarAngle = Math.PI / 2 - 0.04;
    }
  };

  const flyTo = (position, target, fov) => {
    const g = goal.current;
    g.pos.set(...position);
    g.target.set(...target);
    g.fov = fov;
    g.active = true;
    configure(useStore.getState().cameraMode, true);
  };

  useEffect(() => {
    const sector = sectorId ? SECTOR_BY_ID[sectorId] : null;
    if (cameraMode === 'pov' && sector) {
      const from = (povSeat && seatEye(sector, povSeat)) || viewpoint(sector).eye;
      const eye = new THREE.Vector3(...from);
      const dir = new THREE.Vector3(0, 0, 0).sub(eye).normalize();
      const target = eye.clone().add(dir.multiplyScalar(0.6));
      flyTo(from, target.toArray(), 62);
    } else if (cameraMode === 'seats' && sector) {
      const f = blockFraming(sector, seatBlock ?? 0, blockSize, size, 42, insets);
      flyTo(f.position, f.target, 42);
    } else if (cameraMode === 'sector' && sector) {
      const f = framing(sector);
      const aspectBoost = size.width / size.height < 1 ? 1.6 : 1;
      const t = new THREE.Vector3(...f.target);
      const p = new THREE.Vector3(...f.position).sub(t).multiplyScalar(aspectBoost).add(t);
      flyTo(p.toArray(), f.target, 42);
    } else {
      const o = overviewGoal(size.width / size.height);
      flyTo(o.position, o.target, 42);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraMode, sectorId, resetTick, controls, seatBlock, blockSize, povSeat, screenKey]);

  // keep the subject clear of the side panel (desktop) or bottom sheet (mobile)
  const shift = useRef({ x: 0, y: 0 });
  const shiftGoal = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const panelOpen = sectorId && (cameraMode === 'sector' || cameraMode === 'seats');
    const mobile = size.width <= 860;
    if (panelOpen) {
      const seatsY = insets ? (insets.bottom - insets.top) / 2 : size.height * 0.18;
      shiftGoal.current = mobile
        ? { x: 0, y: cameraMode === 'seats' ? seatsY : size.height * 0.26 }
        // on large screens the block picker and legend take more room below than the top bar does above
        : { x: Math.min(200, size.width * 0.2), y: cameraMode === 'seats' ? 36 : 0 };
    } else {
      // the sector list covers the left side of the overview: centre the stadium in what is left
      shiftGoal.current = { x: cameraMode === 'overview' && !mobile ? -Math.min(150, size.width * 0.1) : 0, y: 0 };
    }
  }, [sectorId, cameraMode, size, insets]);

  // zoom buttons
  useEffect(() => {
    if (!zoomTick.n || !controls) return;
    const mode = useStore.getState().cameraMode;
    if (mode === 'pov') {
      goal.current.fov = THREE.MathUtils.clamp(camera.fov + (zoomTick.dir > 0 ? -10 : 10), 30, 80);
      goal.current.pos.copy(camera.position);
      goal.current.target.copy(controls.target);
      goal.current.active = true;
      return;
    }
    const offset = camera.position.clone().sub(controls.target);
    const [min, max] = mode === 'seats' ? [5, 110] : [18, 360];
    const len = THREE.MathUtils.clamp(offset.length() * (zoomTick.dir > 0 ? 0.72 : 1.38), min, max);
    offset.setLength(len);
    goal.current.pos.copy(controls.target).add(offset);
    goal.current.target.copy(controls.target);
    goal.current.fov = camera.fov;
    goal.current.active = true;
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
      const k = reduced ? 1 : 1 - Math.exp(-Math.min(dt, 0.15) * 3.4);
      camera.position.lerp(g.pos, k);
      controls.target.lerp(g.target, k);
      camera.fov += (g.fov - camera.fov) * k;
      camera.updateProjectionMatrix();
      // movimento reduzido: o salto precisa ser desenhado já olhando para o novo alvo
      if (reduced) controls.update();
      if (camera.position.distanceTo(g.pos) < 0.03 && controls.target.distanceTo(g.target) < 0.03 && Math.abs(camera.fov - g.fov) < 0.05) {
        camera.position.copy(g.pos);
        controls.target.copy(g.target);
        g.active = false;
        configure(useStore.getState().cameraMode, false);
      }
    }
    // after the camera has moved, so a reduced-motion jump is drawn with the right near plane
    fitNearPlane(camera, controls, g);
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
    scene.traverse((o) => {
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

/** `picking` is the id of the sector whose seats are being chosen, if any. */
export const ExplorerCanvas = memo(function ExplorerCanvas({ matchId, onContextLost, picking = null }) {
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
      <fog attach="fog" args={['#06080d', 320, 900]} />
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

function HeroOrbit() {
  const { camera, size } = useThree();
  const t = useRef(0.6);
  useFrame((_, dt) => {
    if (!prefersReducedMotion()) t.current += Math.min(dt, 0.05) * 0.06;
    const portrait = size.width / size.height < 1;
    const r = portrait ? 260 : 175;
    camera.position.set(Math.cos(t.current) * r, portrait ? 120 : 78, Math.sin(t.current) * r);
    camera.lookAt(0, portrait ? 0 : 8, 0);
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
function HeroTicker({ active }) {
  const invalidate = useThree((s) => s.invalidate);
  const detector = useMemo(makeSlowDetector, []);
  useEffect(() => {
    if (!active || detector.slow()) return undefined; // too slow: the last picture stays
    let frame;
    let last = 0;
    let still = 0;
    const tick = (now) => {
      detector.tick(now);
      if (detector.slow()) return;
      frame = requestAnimationFrame(tick);
      if (now - last < 1000 / HERO_FPS - 2) return; // -2ms tolerance for vsync jitter
      last = now;
      if (!prefersReducedMotion()) still = 0;
      else if (still >= SETTLE_FRAMES) return;
      else still += 1;
      detector.rendering();
      invalidate();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, invalidate, detector]);
  return null;
}

/** Decorative home scene. Loaded and mounted by components/HeroStage. */
export function HeroCanvas({ matchId, active, onDrawn }) {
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
        <Stadium matchId={matchId} />
      </Suspense>
      <HeroOrbit />
      <HeroTicker active={active} />
    </Canvas>
  );
}
