import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  PERIMETER, LOWER, UPPER, OUTER_D, ROOF_H, HX, HZ,
  lowerProfile, upperProfile,
} from '../lib/geometry';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SECTORS, seatLayout } from '../data/sectors';
import { sectorStatus } from '../data/matches';
import { useStore } from '../store';
import { prefersReducedMotion } from '../lib/motion';
import { fadeColor, fadeOpacity, fadeStep } from './fade';
import { sweepProfile, makeSeatGeometry, makeFarSeatGeometry, ringPlacements } from './builders';
import { makePitchTexture, makeRibbonTexture, makeSignTexture, FIELD_W, FIELD_D } from './textures';

export const PALETTE = {
  available: new THREE.Color('#3f74e0'),
  // wine, not gold: yellow now means "selected" and VIP must not look like it
  vip: new THREE.Color('#c0568a'),
  hover: new THREE.Color('#9cc0ff'),
  selected: new THREE.Color('#ffc21a'),
  unavailable: new THREE.Color('#2b2f38'),
  concrete: new THREE.Color('#5a606c'),
  concreteUpper: new THREE.Color('#646a77'),
  // darker stands while choosing a sector, so the seat colours carry the picture
  concreteMap: new THREE.Color('#2c3450'),
  concreteUpperMap: new THREE.Color('#363f5e'),
};

/** True while the camera looks at the stadium from outside, to choose a sector. */
const surveying = (s) => s.cameraMode === 'overview' || s.cameraMode === 'sector';

const noRaycast = () => null;

/** Opacity of a box window when the camera looks out from behind it. */
export const CLEAR_GLASS = 0.06;

// ─────────────────────────────────────────────────────────────────
// Sector: stepped concrete + instanced seats, selectable
// ─────────────────────────────────────────────────────────────────
function Sector({ highlight, sector, matchId, interactive, explorer, picking, background, hidden, seatGeo, farSeatGeo, fullSeatGeo }) {
  // boolean selectors: a sector re-renders only when its own state changes
  // while seats are being chosen in this sector, SeatPicker draws its chairs instead.
  // The view from a seat shows the stadium as it is: no highlight, no faded neighbours
  const isSelected = useStore((s) => (highlight !== undefined ? highlight === sector.id : s.sectorId === sector.id && !picking && s.cameraMode !== 'pov'));
  const isHovered = useStore((s) => s.hoveredId === sector.id && s.sectorId !== sector.id);
  const dimOthers = useStore((s) => (highlight !== undefined ? !!highlight && highlight !== sector.id : !!s.sectorId && s.sectorId !== sector.id && s.cameraMode !== 'pov'));
  const map = useStore((s) => explorer && surveying(s));
  // seat view from a box: its own window sits between the camera and the pitch
  const lookingThrough = useStore((s) => sector.tier === 'box' && (picking || s.cameraMode === 'pov') && s.sectorId === sector.id);
  // a box being looked at from outside: its window turns see-through enough to show the chairs behind
  const revealed = useStore((s) => explorer && sector.tier === 'box' && surveying(s) && (s.sectorId === sector.id || s.hoveredId === sector.id));
  // with one sector open, the others are faded scenery: the light chair is enough for them
  const backdrop = useStore((s) => explorer && s.cameraMode === 'sector' && s.sectorId !== sector.id);
  const status = sectorStatus(matchId, sector.id);
  const layout = seatLayout(sector);
  const seatsRef = useRef();
  const standMat = useRef();
  const seatMat = useRef();

  const standGeo = useMemo(() => {
    const [s0, s1] = sector.range;
    if (sector.tier === 'box') {
      const glass = [
        [LOWER.dEnd + 0.45, LOWER.hEnd + 0.9],
        [LOWER.dEnd + 0.45, UPPER.h0 - 1.2],
      ];
      return sweepProfile(glass, s0, s1);
    }
    return sweepProfile(sector.tier === 'upper' ? upperProfile() : lowerProfile(), s0, s1);
  }, [sector]);

  useLayoutEffect(() => {
    const mesh = seatsRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const scale = new THREE.Vector3(1, 1, 1);
    let i = 0;
    for (const row of layout.rows) {
      for (const seat of row.seats) {
        q.setFromAxisAngle(up, seat.rot);
        m.compose(new THREE.Vector3(seat.x, seat.y, seat.z), q, scale);
        mesh.setMatrixAt(i++, m);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [layout]);

  const base = status.soldOut ? PALETTE.unavailable : sector.kind === 'vip' ? PALETTE.vip : PALETTE.available;

  const targetSeat = useMemo(() => new THREE.Color(), []);
  const targetEmissive = useMemo(() => new THREE.Color(), []);
  const targetStandEm = useMemo(() => new THREE.Color(), []);

  useFrame(({ invalidate }, dt) => {
    const k = 1 - Math.exp(-Math.min(dt, 0.05) * 9);
    const step = fadeStep(dt);
    const moving =
      sector.tier === 'box'
        ? fadeOpacity(standMat.current, lookingThrough ? CLEAR_GLASS : revealed ? 0.32 : 0.88, step)
        : fadeColor(standMat.current, sector.tier === 'upper' ? (map ? PALETTE.concreteUpperMap : PALETTE.concreteUpper) : map ? PALETTE.concreteMap : PALETTE.concrete, step);
    if (moving) invalidate();
    if (isSelected) {
      targetSeat.copy(PALETTE.selected);
      targetEmissive.copy(PALETTE.selected).multiplyScalar(0.4);
      targetStandEm.copy(PALETTE.selected).multiplyScalar(0.12);
    } else if (isHovered && interactive) {
      targetSeat.copy(status.soldOut ? PALETTE.unavailable : PALETTE.hover);
      targetEmissive.copy(status.soldOut ? PALETTE.unavailable : PALETTE.hover).multiplyScalar(status.soldOut ? 0.1 : 0.35);
      targetStandEm.setRGB(0.05, 0.07, 0.1);
    } else {
      targetSeat.copy(base);
      // while choosing seats the neighbours fade further: their colours must not read as free seats
      if (dimOthers) targetSeat.lerp(PALETTE.unavailable, background ? 0.88 : map ? 0.62 : 0.45);
      targetEmissive.copy(base).multiplyScalar(status.soldOut || background ? 0 : map && !dimOthers ? 0.24 : 0.08);
      targetStandEm.setRGB(0, 0, 0);
    }
    if (seatMat.current) {
      seatMat.current.color.lerp(targetSeat, k);
      seatMat.current.emissive.lerp(targetEmissive, k);
    }
    if (standMat.current) {
      if (sector.tier === 'box') {
        const glassEm = isSelected ? PALETTE.selected : isHovered ? PALETTE.hover : status.soldOut ? PALETTE.unavailable : PALETTE.vip;
        targetStandEm.copy(glassEm).multiplyScalar(revealed ? 0.16 : isSelected ? 0.8 : status.soldOut ? 0.15 : 0.45);
        if (lookingThrough) targetStandEm.setRGB(0, 0, 0);
      }
      standMat.current.emissive.lerp(targetStandEm, k);
    }
  });

  const handlers = interactive
    ? {
        onPointerOver: (e) => {
          e.stopPropagation();
          useStore.getState().setHovered(sector.id);
          document.body.style.cursor = 'pointer';
        },
        onPointerOut: () => {
          if (useStore.getState().hoveredId === sector.id) useStore.getState().setHovered(null);
          document.body.style.cursor = '';
        },
        onClick: (e) => {
          e.stopPropagation();
          if (e.delta > 6) return; // was a drag
          useStore.getState().selectSector(sector.id);
        },
      }
    : { raycast: noRaycast };

  return (
    <group visible={!hidden}>
      <mesh geometry={standGeo} userData={sector.tier === 'box' ? { windowOf: sector.id } : {}} {...handlers}>
        {sector.tier === 'box' ? (
          <meshStandardMaterial
            ref={standMat}
            color="#1a1f2a"
            roughness={0.1}
            metalness={0.6}
            transparent
            depthWrite={!lookingThrough && !revealed}
            side={THREE.DoubleSide}
          />
        ) : (
          <meshStandardMaterial
            ref={standMat}
            roughness={0.92}
            side={THREE.DoubleSide}
          />
        )}
      </mesh>
      {layout.capacity > 0 && (
        <instancedMesh
          ref={seatsRef}
          args={[fullSeatGeo, undefined, layout.capacity]}
          geometry={backdrop ? farSeatGeo : seatGeo}
          userData={{ fullGeometry: fullSeatGeo, sectorId: sector.id, restColor: base }}
          visible={!picking}
          raycast={noRaycast}
        >
          <meshLambertMaterial ref={seatMat} color={base} />
        </instancedMesh>
      )}
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────
// Pitch, goals, dugouts
// ─────────────────────────────────────────────────────────────────
function Pitch() {
  const { gl } = useThree();
  const tex = useMemo(() => makePitchTexture(gl.capabilities.getMaxAnisotropy()), [gl]);
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={0.02} raycast={noRaycast}>
        <planeGeometry args={[FIELD_W, FIELD_D]} />
        <meshStandardMaterial map={tex} roughness={0.95} />
      </mesh>
      {[-1, 1].map((side) => (
        <Goal key={side} side={side} />
      ))}
      {[-1, 1].map((side) => (
        <Dugout key={side} x={side * 9} />
      ))}
      {[[-52.5, -34], [-52.5, 34], [52.5, -34], [52.5, 34]].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, 0.75, z]} raycast={noRaycast}>
          <cylinderGeometry args={[0.03, 0.03, 1.5, 6]} />
          <meshStandardMaterial color="#f5f5f5" emissive="#ffc21a" emissiveIntensity={0.15} />
        </mesh>
      ))}
    </group>
  );
}

function Goal({ side }) {
  const x = side * 52.5;
  const depth = 2.0;
  const post = { color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.25 };
  return (
    <group position={[x, 0, 0]} raycast={noRaycast}>
      {[-3.66, 3.66].map((z) => (
        <mesh key={z} position={[0, 1.22, z]} raycast={noRaycast}>
          <boxGeometry args={[0.12, 2.44, 0.12]} />
          <meshStandardMaterial {...post} />
        </mesh>
      ))}
      <mesh position={[0, 2.44, 0]} raycast={noRaycast}>
        <boxGeometry args={[0.12, 0.12, 7.44]} />
        <meshStandardMaterial {...post} />
      </mesh>
      <mesh position={[side * depth * 0.5, 1.22, 0]} raycast={noRaycast}>
        <boxGeometry args={[depth, 2.44, 7.32]} />
        <meshStandardMaterial color="#ffffff" transparent opacity={0.12} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function Dugout({ x }) {
  return (
    <group position={[x, 0, HZ - 3.2]}>
      <mesh position={[0, 0.6, 0]} raycast={noRaycast}>
        <boxGeometry args={[11, 1.2, 1.4]} />
        <meshStandardMaterial color="#141a24" />
      </mesh>
      <mesh position={[0, 1.4, -0.1]} rotation-x={-0.2} raycast={noRaycast}>
        <boxGeometry args={[11.2, 0.06, 2]} />
        <meshStandardMaterial color="#9fc4ff" transparent opacity={0.35} />
      </mesh>
    </group>
  );
}

// ─────────────────────────────────────────────────────────────────
// Structure: concourse, ribbon board, façade, roof
// ─────────────────────────────────────────────────────────────────
function Structure({ showRoof, cutaway, explorer }) {
  // choosing a sector: the roof becomes a ghost and the structure steps back
  const ghost = useStore((s) => explorer && surveying(s));
  // the LED boards compete with the seats while choosing; full strength from the seat itself
  const quiet = useStore((s) => explorer && s.cameraMode !== 'pov');
  const ribbonTex = useMemo(() => makeRibbonTexture(), []);
  const [, force] = useState(0);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    // redraw canvas textures once web fonts are ready
    document.fonts?.ready.then(() => {
      const fresh = makeRibbonTexture();
      ribbonTex.image = fresh.image;
      ribbonTex.needsUpdate = true;
      force((n) => n + 1);
      invalidate(); // needed when the canvas only renders on demand
    });
  }, [ribbonTex, invalidate]);

  const { camera } = useThree();
  const roofMat = useRef();
  const ribbonMat = useRef();
  const lowerRibbonMat = useRef();
  const finMat = useRef();
  const fasciaMat = useRef();
  const roofTopMat = useRef();
  const trussMat = useRef();
  const lampMat = useRef();
  useFrame(({ invalidate }, dt) => {
    const k = fadeStep(dt);
    const board = quiet ? '#8a90a2' : '#ffffff';
    const moving = [
      fadeColor(ribbonMat.current, board, k),
      fadeColor(lowerRibbonMat.current, board, k),
      fadeColor(finMat.current, ghost ? '#4b5473' : '#d7dbe3', k),
      fadeColor(fasciaMat.current, ghost ? '#7d87a6' : '#e9edf3', k),
      fadeColor(roofTopMat.current, ghost ? '#5d6787' : '#e9edf3', k),
      fadeColor(lampMat.current, ghost ? '#9a9788' : '#fffbea', k),
      fadeOpacity(trussMat.current, ghost ? 0.14 : 1, k),
    ];
    if (moving.includes(true)) invalidate();
    if (!prefersReducedMotion()) ribbonTex.offset.x -= Math.min(dt, 0.1) * 0.035;
    // seen from under the roof, fade it and hide the trusses so the stands stay readable
    const above = camera.position.y > ROOF_H + 1.5;
    if (trussRef.current) trussRef.current.visible = above;
    if (roofMat.current) {
      const target = ghost ? 0.05 : above ? 0.55 : 0.18;
      roofMat.current.opacity += (target - roofMat.current.opacity) * Math.min(1, Math.min(dt, 0.05) * 6);
    }
  });

  const geos = useMemo(() => {
    const full = [0, PERIMETER];
    const concourseFloor = sweepProfile(
      [[LOWER.dEnd + 0.4, LOWER.hEnd + 0.9], [OUTER_D, LOWER.hEnd + 0.9]],
      ...full,
    );
    const concourseWall = sweepProfile(
      [[LOWER.dEnd + 3.6, LOWER.hEnd + 0.9], [LOWER.dEnd + 3.6, UPPER.h0 - 1.6]],
      ...full,
    );
    const lowerConcourse = sweepProfile(
      [[LOWER.dEnd + 0.4, 0], [LOWER.dEnd + 0.4, LOWER.hEnd + 0.9]],
      ...full,
    );
    const outerWall = sweepProfile([[OUTER_D, 0], [OUTER_D, UPPER.h0 - 2.4]], ...full);
    const ribbon = sweepProfile(
      [[UPPER.d0 - 0.3, UPPER.h0 - 1.0], [UPPER.d0 - 0.3, UPPER.h0 - 0.12]],
      ...full,
      { uvScale: 64 },
    );
    const lowerRibbon = sweepProfile(
      [[LOWER.d0 - 0.3, 0.15], [LOWER.d0 - 0.3, 1.05]],
      ...full,
      { uvScale: 64 },
    );
    const roof = sweepProfile(
      [[2.5, ROOF_H], [OUTER_D + 1.8, ROOF_H + 1.6]],
      ...full,
      { arcStep: 1.2 },
    );
    const roofFascia = sweepProfile(
      [[2.5, ROOF_H - 1.1], [2.5, ROOF_H + 0.05]],
      ...full,
      { arcStep: 1.2 },
    );
    const roofTop = sweepProfile(
      [[OUTER_D + 1.8, ROOF_H + 1.6], [OUTER_D + 1.8, ROOF_H - 0.6]],
      ...full,
    );
    return { concourseFloor, concourseWall, lowerConcourse, outerWall, ribbon, lowerRibbon, roof, roofFascia, roofTop };
  }, []);

  // façade fins, roof trusses and floodlights (instanced)
  const fins = useMemo(() => ringPlacements(OUTER_D + 0.9, 2.4, 0, PERIMETER), []);
  const trusses = useMemo(() => ringPlacements(0, 9.5, 0, PERIMETER), []);
  const lamps = useMemo(() => ringPlacements(3.6, 4.2, 0, PERIMETER), []);
  const finRef = useRef();
  const trussRef = useRef();
  const lampRef = useRef();

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const one = new THREE.Vector3(1, 1, 1);
    const finH = ROOF_H + 1.2;
    fins.forEach((f, i) => {
      q.setFromAxisAngle(up, f.rot);
      m.compose(new THREE.Vector3(f.x, finH / 2, f.z), q, one);
      finRef.current.setMatrixAt(i, m);
    });
    finRef.current.instanceMatrix.needsUpdate = true;

    const trussLen = OUTER_D + 1.8 - 2.5;
    trusses.forEach((t, i) => {
      q.setFromAxisAngle(up, t.rot);
      // place at the middle of the roof depth, along the outward normal
      const nx = Math.sin(t.rot);
      const nz = Math.cos(t.rot);
      const dm = 2.5 + trussLen / 2;
      const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.atan2(1.6, trussLen));
      m.compose(new THREE.Vector3(t.x + nx * dm, ROOF_H + 1.35, t.z + nz * dm), q.clone().multiply(tilt), one);
      trussRef.current.setMatrixAt(i, m);
    });
    trussRef.current.instanceMatrix.needsUpdate = true;

    lamps.forEach((l, i) => {
      q.setFromAxisAngle(up, l.rot);
      m.compose(new THREE.Vector3(l.x, ROOF_H - 0.35, l.z), q, one);
      lampRef.current.setMatrixAt(i, m);
    });
    lampRef.current.instanceMatrix.needsUpdate = true;
  }, [fins, trusses, lamps]);

  const trussLen = OUTER_D + 1.8 - 2.5;

  return (
    <group>
      <mesh geometry={geos.concourseFloor} raycast={noRaycast}>
        <meshStandardMaterial color="#2a2f39" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geos.concourseWall} raycast={noRaycast}>
        <meshStandardMaterial color="#1a1e27" emissive="#ffb35c" emissiveIntensity={0.06} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geos.lowerConcourse} raycast={noRaycast}>
        <meshStandardMaterial color="#232832" side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geos.outerWall} raycast={noRaycast}>
        <meshStandardMaterial color="#141a24" emissive="#ffcf99" emissiveIntensity={0.05} roughness={0.3} metalness={0.4} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geos.ribbon} visible={!cutaway} raycast={noRaycast}>
        <meshBasicMaterial ref={ribbonMat} map={ribbonTex} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={geos.lowerRibbon} raycast={noRaycast}>
        <meshBasicMaterial ref={lowerRibbonMat} map={ribbonTex} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>

      <instancedMesh ref={finRef} args={[undefined, undefined, fins.length]} raycast={noRaycast} frustumCulled={false}>
        <boxGeometry args={[0.38, ROOF_H + 1.2, 1.8]} />
        <meshStandardMaterial ref={finMat} roughness={0.45} metalness={0.3} />
      </instancedMesh>

      <group visible={showRoof}>
        <mesh geometry={geos.roof} raycast={noRaycast}>
          <meshStandardMaterial
            ref={roofMat}
            color="#cfd5e0"
            roughness={0.35}
            metalness={0.2}
            transparent
            opacity={explorer ? 0.05 : 0.55}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh geometry={geos.roofFascia} raycast={noRaycast}>
          <meshStandardMaterial ref={fasciaMat} emissive="#ffffff" emissiveIntensity={ghost ? 0 : 0.08} side={THREE.DoubleSide} />
        </mesh>
        <mesh geometry={geos.roofTop} raycast={noRaycast}>
          <meshStandardMaterial ref={roofTopMat} side={THREE.DoubleSide} />
        </mesh>
        <instancedMesh ref={trussRef} args={[undefined, undefined, trusses.length]} raycast={noRaycast} frustumCulled={false}>
          <boxGeometry args={[0.45, 0.7, trussLen]} />
          <meshStandardMaterial color="#eef1f6" roughness={0.5} metalness={0.4} transparent={explorer} ref={trussMat} depthWrite={!ghost} />
        </instancedMesh>
        <instancedMesh ref={lampRef} args={[undefined, undefined, lamps.length]} raycast={noRaycast} frustumCulled={false}>
          <boxGeometry args={[1.8, 0.35, 0.9]} />
          <meshBasicMaterial ref={lampMat} toneMapped={false} />
        </instancedMesh>
      </group>
    </group>
  );
}

/**
 * The flat layers under the pitch sit only centimetres apart. Pushing the lower ones back in the
 * depth buffer (the higher the number, the lower the layer) keeps their order at any distance,
 * including the seat view, where the near plane has to be small.
 */
const underlay = (layer) => ({ polygonOffset: true, polygonOffsetFactor: layer, polygonOffsetUnits: layer * 4 });

function Ground() {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.02} raycast={noRaycast}>
        <circleGeometry args={[520, 64]} />
        <meshStandardMaterial color="#0a0d13" roughness={1} {...underlay(3)} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.01} raycast={noRaycast}>
        <ringGeometry args={[95, 112, 96]} />
        <meshStandardMaterial color="#151a23" roughness={0.9} {...underlay(2)} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0} raycast={noRaycast}>
        <planeGeometry args={[HX * 2, HZ * 2]} />
        <meshStandardMaterial color="#1f5a2b" roughness={1} {...underlay(1)} />
      </mesh>
    </group>
  );
}

function Sky() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color('#0b1222') },
          bottom: { value: new THREE.Color('#05070c') },
        },
        vertexShader: `varying float vY; void main(){ vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying float vY; void main(){ float t = smoothstep(-0.05, 0.6, vY); gl_FragColor = vec4(mix(bottom, top, t), 1.0); }`,
      }),
    [],
  );
  return (
    <mesh material={mat} raycast={noRaycast}>
      <sphereGeometry args={[900, 32, 16]} />
    </mesh>
  );
}

/** Aisles drawn where one sector ends and the next begins: a single mesh for the whole bowl. */
function Dividers() {
  const geometry = useMemo(() => {
    const strips = ['lower', 'upper'].flatMap((tier) => {
      const t = tier === 'upper' ? UPPER : LOWER;
      const slope = [[t.d0 - 0.2, t.h0 + 1], [t.dEnd, t.hEnd + 1]];
      return SECTORS.filter((s) => s.tier === tier).map((s) => sweepProfile(slope, s.range[0] - 0.45, s.range[0] + 0.45));
    });
    return mergeGeometries(strips);
  }, []);
  return (
    <mesh geometry={geometry} userData={{ overlay: true }} raycast={noRaycast}>
      <meshBasicMaterial color="#c4bfae" side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
}

/** Where the compass letters stand: just outside the façade, low enough not to cover the pitch. */
export const COMPASS = [
  { t: 'N', p: [-HX - OUTER_D - 8, 6, 0] },
  { t: 'S', p: [HX + OUTER_D + 8, 6, 0] },
  { t: 'L', p: [0, 6, -HZ - OUTER_D - 8] },
  { t: 'O', p: [0, 6, HZ + OUTER_D + 8] },
];

function CompassLabels() {
  const labels = useMemo(() => COMPASS.map((l) => ({ ...l, tex: makeSignTexture(l.t, 1) })), []);
  // seen from farther away on narrow screens, so drawn larger
  const narrow = useThree((s) => s.size.width <= 860);
  return labels.map((l) => (
    <sprite key={l.t} position={l.p} scale={narrow ? [11, 11, 1] : [8, 8, 1]} raycast={noRaycast}>
      {/* the letters sit behind the façade on two sides: they are always drawn */}
      <spriteMaterial map={l.tex} transparent depthWrite={false} depthTest={false} />
    </sprite>
  ));
}

export default function Stadium({ matchId, interactive = false, picking = null, highlight }) {
  const roof = useStore((s) => s.roof);
  // the roof would hide the seats being chosen; it comes back in the view from a seat
  const roofOff = useStore((s) => !!picking && s.cameraMode !== 'pov');
  const cameraMode = useStore((s) => s.cameraMode);
  const dividers = useStore((s) => interactive && !picking && surveying(s));
  // choosing a box seat: the upper tier and its ribbon board hang in front of the boxes
  const cutaway = roofOff && SECTORS.some((s) => s.id === picking && s.tier === 'box');
  const fullSeatGeo = useMemo(() => makeSeatGeometry(), []);
  const farSeatGeo = useMemo(() => makeFarSeatGeometry(), []);
  // from far away (overview, home) a chair is a few pixels: draw the light version
  const [near, setNear] = useState(false);
  useFrame(({ camera, invalidate }) => {
    const distance = camera.position.length();
    if (near ? distance > 135 : distance < 115) {
      setNear(!near);
      invalidate();
    }
  });
  return (
    <group>
      <Sky />
      <hemisphereLight args={['#b8c8ff', '#10131a', 0.75]} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[40, 120, 60]} intensity={2.1} color="#fff6e8" />
      <directionalLight position={[-60, 80, -40]} intensity={0.9} color="#cfe0ff" />
      <pointLight position={[0, ROOF_H, 0]} intensity={1800} distance={160} decay={1.6} color="#fff8ec" />
      <Ground />
      <Pitch />
      {SECTORS.map((s) => (
        <Sector key={s.id} highlight={highlight} sector={s} matchId={matchId} interactive={interactive && !picking} explorer={interactive} picking={picking === s.id} background={!!picking && picking !== s.id} hidden={cutaway && s.id === 'oeste-sup'} seatGeo={near ? fullSeatGeo : farSeatGeo} farSeatGeo={farSeatGeo} fullSeatGeo={fullSeatGeo} />
      ))}
      <Structure showRoof={interactive ? roof && !roofOff : true} cutaway={cutaway} explorer={interactive} />
      {dividers && <Dividers />}
      {interactive && cameraMode === 'overview' && <CompassLabels />}
    </group>
  );
}
