// Everything that needs three.js. Loaded on demand, so the page shows its words before the 3D arrives.
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import Stadium from '../../three/Stadium';
import { FEATURED } from '../../data/matches';
import { lowEndDevice } from '../../lib/webgl';
import { PASSAGE, TO_SEAT, TO_SECTOR, TO_TICKET, box, clamp, mix, progress, span } from './marks';

/** For distances and zooms, which should change by ratio. */
const grow = (a, b, k) => a * (b / a) ** k;
const half = (fov) => Math.tan((fov * Math.PI) / 360);

/** Takes out the ground disc and sky, so the stadium sits on the page itself. */
function CutOut() {
  const { scene, invalidate } = useThree();
  useEffect(() => {
    scene.traverse((o) => {
      const g = o.geometry;
      const ground = g && (g.type === 'RingGeometry' || (g.type === 'CircleGeometry' && g.parameters.radius > 300));
      if (ground || o.material?.uniforms?.top) o.visible = false;
    });
    invalidate();
  });
  return null;
}

/** The seats change colour over a few frames, so keep drawing for a moment after a change. */
function Settle({ when }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const until = performance.now() + 900;
    let frame;
    const tick = () => {
      invalidate();
      if (performance.now() < until) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [when, invalidate]);
  return null;
}

/** A fixed camera. `fit` is the half width and half height, in metres, that must stay visible. */
function Camera({ position, target, up = [0, 1, 0], fov = 38, near = 5, fit }) {
  const { camera, size, invalidate } = useThree();
  useLayoutEffect(() => {
    camera.fov = fov;
    if (fit) {
      const tan = half(fov);
      const distance = Math.max(fit[1] / tan, fit[0] / (tan * (size.width / size.height)));
      const length = Math.hypot(...position);
      camera.position.set(...position.map((v, i) => target[i] + (v / length) * distance));
    } else camera.position.set(...position);
    camera.near = near;
    camera.far = 2500;
    camera.up.set(...up);
    camera.lookAt(...target);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size, invalidate, position, target, up, fov, near, fit]);
  return null;
}

/**
 * Compiles the shaders without holding the page: the browser links them in parallel and this waits
 * for the result, so the first frame does not freeze the main thread. Drawing starts when they are ready.
 */
function Precompile({ onReady }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let live = true;
    const ready = () => live && onReady();
    // the stadium mounts a moment after the canvas; give it a frame, and never wait for long
    const timer = setTimeout(ready, 4000);
    const frame = requestAnimationFrame(() => {
      if (!gl.compileAsync) return ready();
      gl.compileAsync(scene, camera).then(ready, ready);
    });
    return () => {
      live = false;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [gl, scene, camera, onReady]);
  return null;
}

function Shell({ onDrawn, onFail, children }) {
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);
  return (
    <Canvas
      frameloop={ready ? 'demand' : 'never'}
      dpr={[1, lowEndDevice() ? 1 : 1.5]}
      gl={{ antialias: true, alpha: true }}
      onCreated={({ gl }) => {
        // reading shader logs forces a synchronous compile; only worth it while developing
        gl.debug.checkShaderErrors = import.meta.env.DEV;
        gl.domElement.addEventListener('webglcontextlost', () => onFail?.(), { once: true });
        onDrawn?.();
      }}
    >
      {children}
      <Precompile onReady={markReady} />
    </Canvas>
  );
}

/** One still picture, for reduced motion and short screens. */
export function StillCanvas({ camera, highlight = null, cut = true, onDrawn }) {
  return (
    <Shell onDrawn={onDrawn}>
      <Suspense fallback={null}>
        <Stadium matchId={FEATURED.id} highlight={highlight} />
      </Suspense>
      <Camera {...camera} />
      {cut && <CutOut />}
      <Settle when={highlight} />
    </Shell>
  );
}

const lens = (a, b, k) => ({
  tan: grow(a.tan, b.tan, k),
  near: grow(a.near, b.near, k),
  cx: mix(a.cx, b.cx, k),
  cy: mix(a.cy, b.cy, k),
});
const stand = (target, q, dist) => ({ target, q, dist, pos: new THREE.Vector3(0, 0, dist).applyQuaternion(q).add(target) });

/** Around the target: what the camera looks at stays put while it moves. */
const orbit = (a, b, k) => ({
  ...stand(a.target.clone().lerp(b.target, k), a.q.clone().slerp(b.q, k), grow(a.dist, b.dist, k)),
  ...lens(a, b, k),
});

/**
 * Across the pitch into a seat: the camera goes straight there and turns round on the way, so it
 * never swings through the roof.
 */
function flight(a, b, k) {
  const from = new THREE.Euler().setFromQuaternion(a.q, 'YXZ');
  const to = new THREE.Euler().setFromQuaternion(b.q, 'YXZ');
  const around = Math.atan2(Math.sin(to.y - from.y), Math.cos(to.y - from.y));
  const turn = span(k, 0.2, 0.95);
  // by way of the air above the centre circle, looking down, so the pitch never leaves the picture
  const pos = a.pos
    .clone()
    .multiplyScalar((1 - k) ** 2)
    .add(new THREE.Vector3(0, 62, 0).multiplyScalar(2 * k * (1 - k)))
    .add(b.pos.clone().multiplyScalar(k ** 2));
  const pitch = mix(from.x, to.x, k) - Math.sin(Math.PI * k) * 0.55;
  const rush = Math.sin(Math.PI * k);
  const through = lens(a, b, k);
  return {
    pos,
    q: new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, from.y + around * turn, -0.24 * rush * Math.sin(Math.PI * turn + 0.5), 'YXZ')),
    ...through,
    tan: through.tan * (1 + 0.55 * rush ** 2),
  };
}

/** The same shot seen from a little to one side. */
const turned = (shot, angle) => ({
  ...shot,
  ...stand(shot.target, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle).multiply(shot.q), shot.dist),
});

const INTRO = 2200;

/**
 * The same journey on an upright screen. It sees little to the sides and its sector camera is far
 * away, so this one stays aimed at the pitch all the way and closes in while swinging overhead.
 */
function dive(a, b, k) {
  const sphere = (pose) => new THREE.Spherical().setFromVector3(pose.pos.clone().sub(pose.target));
  const from = sphere(a);
  const to = sphere(b);
  const around = Math.atan2(Math.sin(to.theta - from.theta), Math.cos(to.theta - from.theta));
  const rush = Math.sin(Math.PI * k);
  const level = mix(Math.PI / 2 - from.phi, Math.PI / 2 - to.phi, k);
  const height = level + (1.4 - level) * 0.85 * rush;
  const turn = from.theta + around * span(k, 0.2, 0.95);
  const target = a.target.clone().lerp(b.target, k);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-height, turn, -0.2 * rush * Math.sin(Math.PI * span(k, 0.2, 0.95)), 'YXZ'));
  return { ...stand(target, q, grow(from.radius, to.radius, span(k, 0, 0.85))), ...lens(a, b, k) };
}

/**
 * A shot is either an orbit (`from` direction, `fit` metres that must stay inside the frame)
 * or a point of view (`eye`, `fov` spanning the height of the frame).
 */
function resolve(stage, shot, size) {
  const frame = shot.frame ? box(stage, shot.frame) : { x: 0, y: 0, w: size.width, h: size.height };
  const target = new THREE.Vector3(...shot.target);
  const eye = shot.eye ? new THREE.Vector3(...shot.eye) : new THREE.Vector3(...shot.from).add(target);
  const q = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().lookAt(eye, target, new THREE.Vector3(...(shot.up ?? [0, 1, 0]))),
  );
  const cx = frame.x + frame.w / 2;
  const cy = frame.y + frame.h / 2;
  if (shot.eye) {
    const fov = frame.w < frame.h ? shot.tallFov : shot.fov;
    return { ...stand(target, q, eye.distanceTo(target)), cx, cy, tan: (half(fov) * size.height) / frame.h, near: 0.3 };
  }
  const tan = half(shot.fov);
  const ppm = Math.min(frame.w / 2 / shot.fit[0], frame.h / 2 / shot.fit[1]);
  return { ...stand(target, q, size.height / 2 / (tan * ppm)), cx, cy, tan, near: 5 };
}

/** Moves the one camera with the scroll. `onSlow` is told if the device cannot keep up. */
function Rig({ trackRef, stageRef, shots, onSlow }) {
  const { camera, size, invalidate } = useThree();
  const last = useRef(null);
  const entered = useRef(0);

  useEffect(() => {
    const track = trackRef.current;
    const stage = stageRef.current;
    let poses;
    let frame = 0;
    let drawnAt = 0;
    const gaps = [];
    // when the chosen sector changes, glide there from wherever the camera was
    const glide = last.current && { pose: last.current, since: performance.now() };

    const measure = () => {
      poses = Object.fromEntries(Object.entries(shots).map(([name, shot]) => [name, resolve(stage, shot, size)]));
    };

    const draw = (now = performance.now()) => {
      frame = 0;
      // frames that follow each other closely tell how long drawing takes on this device
      if (now - drawnAt < 250) gaps.push(now - drawnAt);
      drawnAt = now;
      if (gaps.length === 30) {
        if (gaps.sort((a, b) => a - b)[15] > 80) onSlow?.();
        gaps.length = 0;
      }

      const p = progress(track, stage);
      const { poster, plan, seat, ticket } = poses;
      // the sector view keeps turning slowly while it is being read, so it never looks frozen
      const sector = turned(poses.sector, (clamp((p - TO_SECTOR[0]) / (TO_SEAT[1] - TO_SECTOR[0])) - 0.5) * 0.22);
      let pose =
        p < TO_SECTOR[0]
          ? turned(orbit(poster, plan, span(p / PASSAGE, 0.06, 0.84)), 2 * Math.PI * span(p / PASSAGE, 0.04, 0.9))
          : p < TO_SEAT[0]
            ? orbit(plan, sector, span(p, ...TO_SECTOR))
            : p < TO_TICKET[0]
              ? (size.width < size.height ? dive : flight)(sector, seat, span(p, ...TO_SEAT))
              : { ...seat, ...lens(seat, ticket, span(p, ...TO_TICKET)) };
      // the first time, the stadium swings round and settles into the poster
      entered.current ||= p < 0.02 ? performance.now() : -INTRO;
      const left = 2 ** (-8 * clamp((performance.now() - entered.current) / INTRO));
      if (left > 0.005 && p < 0.1) {
        const from = turned(pose, 0.7 * left);
        pose = { ...pose, q: from.q, pos: stand(pose.target, from.q, pose.dist * (1 + 0.22 * left)).pos };
        if (!frame) frame = requestAnimationFrame(draw);
      }
      if (glide) {
        const t = span(performance.now() - glide.since, 0, 500);
        if (t < 1) {
          pose = { pos: glide.pose.pos.clone().lerp(pose.pos, t), q: glide.pose.q.clone().slerp(pose.q, t), ...lens(glide.pose, pose, t) };
          if (!frame) frame = requestAnimationFrame(draw);
        }
      }
      last.current = pose;

      camera.quaternion.copy(pose.q);
      camera.position.copy(pose.pos);
      camera.fov = (Math.atan(pose.tan) * 360) / Math.PI;
      camera.near = pose.near;
      camera.far = 2500;
      camera.setViewOffset(size.width, size.height, size.width / 2 - pose.cx, size.height / 2 - pose.cy, size.width, size.height);
      camera.updateProjectionMatrix();
      invalidate();
    };

    const queue = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const reset = () => {
      cancelAnimationFrame(frame);
      measure();
      draw();
    };
    reset();
    document.fonts.ready.then(reset);
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', reset);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('scroll', queue);
      removeEventListener('resize', reset);
    };
  }, [camera, size, invalidate, trackRef, stageRef, shots, onSlow]);
  return null;
}

export function JourneyCanvas({ highlight, shots, trackRef, stageRef, onSlow, onDrawn }) {
  return (
    <Shell onDrawn={onDrawn} onFail={onSlow}>
      <Suspense fallback={null}>
        <Stadium matchId={FEATURED.id} highlight={highlight} />
        <CutOut />
        <Settle when={highlight} />
      </Suspense>
      <Rig trackRef={trackRef} stageRef={stageRef} shots={shots} onSlow={onSlow} />
    </Shell>
  );
}
