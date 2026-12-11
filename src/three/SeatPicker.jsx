// Layer drawn over one sector of the stadium to choose seats: one clickable chair per seat,
// coloured by occupancy, plus a seated figure and a tag on each chosen seat.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { SECTOR_BY_ID, seatLayout } from '../data/sectors';
import { useOccupancy, seatInfo } from '../lib/useSeatPlan';
import { useStore } from '../store';
import { justChanged } from '../lib/flash';
import { prefersReducedMotion } from '../lib/motion';
import { makeSeatGeometry } from './builders';
import { makeLabelTexture } from './textures';
import { PALETTE } from './Stadium';

export const SEAT_COLORS = {
  // occupied seats recede (dark grey), so the free ones are what stands out
  taken: new THREE.Color('#525969'),
  person: new THREE.Color('#8a92a3'),
  mine: new THREE.Color('#16a06a'),
  hover: new THREE.Color('#ffffff'),
};

const noRaycast = () => null;
const UP = new THREE.Vector3(0, 1, 0);

/** Figure sitting on a chosen seat, with the seat code floating above it. */
function Chosen({ id, seat, code, hidden, raised }) {
  const tag = useMemo(() => makeLabelTexture(code), [code]);
  useEffect(() => () => tag.dispose(), [tag]);
  // a seat just chosen: the figure grows into it; one already held is simply there
  const body = useRef();
  const [fresh] = useState(() => justChanged(`seat:${id}`) && !prefersReducedMotion());
  const grown = useRef(fresh ? 0 : 1);
  useFrame(({ invalidate }, dt) => {
    if (grown.current >= 1 || !body.current) return;
    grown.current = Math.min(1, grown.current + Math.min(dt, 0.05) / 0.2);
    body.current.scale.setScalar(0.35 + 0.65 * (1 - (1 - grown.current) ** 3));
    invalidate();
  });
  if (hidden) return null;
  return (
    <group ref={body} position={[seat.x, seat.y, seat.z]} scale={fresh ? 0.35 : 1}>
      <mesh position={[0, 0.88, 0]} raycast={noRaycast}>
        <capsuleGeometry args={[0.17, 0.32, 4, 10]} />
        <meshBasicMaterial color={PALETTE.selected} toneMapped={false} />
      </mesh>
      <mesh position={[0, 1.34, 0]} raycast={noRaycast}>
        <sphereGeometry args={[0.15, 14, 10]} />
        <meshBasicMaterial color={PALETTE.selected} toneMapped={false} />
      </mesh>
      {/* every other tag sits higher, so the codes of neighbouring seats stay readable */}
      <sprite position={[0, raised ? 3.15 : 2.25, 0]} scale={[1.7, 0.85, 1]} raycast={noRaycast} renderOrder={5}>
        <spriteMaterial map={tag} transparent depthTest={false} />
      </sprite>
    </group>
  );
}

/**
 * Someone sitting on each of these seats, so occupied and own seats are told apart by shape and not
 * only by colour. `marked` adds a diamond above the head (seats from this browser's own orders).
 */
function People({ seats, color, marked = false }) {
  const torsos = useRef();
  const heads = useRef();
  const marks = useRef();
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    [
      [torsos, 0.74],
      [heads, 1.08],
      [marks, 1.5],
    ].forEach(([ref, y]) => {
      if (!ref.current) return;
      seats.forEach((s, n) => ref.current.setMatrixAt(n, m.makeTranslation(s.x, s.y + y, s.z)));
      ref.current.instanceMatrix.needsUpdate = true;
      ref.current.computeBoundingSphere();
    });
    invalidate();
  }, [seats, invalidate]);

  if (!seats.length) return null;
  return (
    <group key={seats.length}>
      <instancedMesh ref={torsos} args={[undefined, undefined, seats.length]} raycast={noRaycast}>
        <capsuleGeometry args={[0.15, 0.14, 2, 8]} />
        <meshLambertMaterial color={color} />
      </instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, seats.length]} raycast={noRaycast}>
        <sphereGeometry args={[0.13, 8, 6]} />
        <meshLambertMaterial color={color} />
      </instancedMesh>
      {marked && (
        <instancedMesh ref={marks} args={[undefined, undefined, seats.length]} raycast={noRaycast}>
          <octahedronGeometry args={[0.19]} />
          <meshBasicMaterial color="#ffffff" toneMapped={false} />
        </instancedMesh>
      )}
    </group>
  );
}

export default function SeatPicker({ matchId, sectorId }) {
  const sector = SECTOR_BY_ID[sectorId];
  const layout = seatLayout(sector);
  const { mine, taken } = useOccupancy(matchId, sectorId);
  const seats = useStore((s) => s.seats);
  const hover = useStore((s) => s.hoverSeat);
  const povSeat = useStore((s) => (s.cameraMode === 'pov' ? s.povSeat : null));
  const invalidate = useThree((s) => s.invalidate);
  const chairs = useRef();
  const hits = useRef();
  const geometry = useMemo(() => makeSeatGeometry(), []);

  // flat list, so an instance id maps back to its row and position
  const list = useMemo(
    () => layout.rows.flatMap((row, r) => row.seats.map((seat, i) => ({ ...seat, r, i, key: `${r}-${i}` }))),
    [layout],
  );

  const others = useMemo(() => list.filter((s) => taken.has(s.key) && !mine.has(s.key)), [list, taken, mine]);
  const own = useMemo(() => list.filter((s) => mine.has(s.key)), [list, mine]);

  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const size = new THREE.Vector3(1.18, 1.08, 1.1);
    const one = new THREE.Vector3(1, 1, 1);
    list.forEach((seat, n) => {
      q.setFromAxisAngle(UP, seat.rot);
      m.compose(new THREE.Vector3(seat.x, seat.y, seat.z), q, size);
      chairs.current.setMatrixAt(n, m);
      m.compose(new THREE.Vector3(seat.x, seat.y + 0.58, seat.z), q, one);
      hits.current.setMatrixAt(n, m);
    });
    chairs.current.instanceMatrix.needsUpdate = true;
    hits.current.instanceMatrix.needsUpdate = true;
    chairs.current.computeBoundingSphere();
    hits.current.computeBoundingSphere();
  }, [list]);

  useLayoutEffect(() => {
    const chosen = new Set(seats.map((s) => s.key));
    const free = sector.kind === 'vip' ? PALETTE.vip : PALETTE.available;
    list.forEach((seat, n) => {
      let color = free;
      if (mine.has(seat.key)) color = SEAT_COLORS.mine;
      else if (taken.has(seat.key)) color = SEAT_COLORS.taken;
      else if (chosen.has(seat.key)) color = PALETTE.selected;
      else if (hover === seat.key) color = SEAT_COLORS.hover;
      chairs.current.setColorAt(n, color);
    });
    chairs.current.instanceColor.needsUpdate = true;
    invalidate();
  }, [list, seats, hover, taken, mine, sector, invalidate]);

  useEffect(
    () => () => {
      useStore.getState().setHoverSeat(null);
      document.body.style.cursor = '';
    },
    [],
  );

  const picking = () => useStore.getState().cameraMode !== 'pov';

  return (
    <group>
      <instancedMesh ref={chairs} args={[geometry, undefined, list.length]} raycast={noRaycast}>
        <meshLambertMaterial />
      </instancedMesh>
      {/* invisible boxes: an easier target than the thin chair, without gaps between neighbours */}
      <instancedMesh
        ref={hits}
        args={[undefined, undefined, list.length]}
        onPointerMove={(e) => {
          e.stopPropagation();
          if (!picking()) return;
          const seat = list[e.instanceId];
          useStore.getState().setHoverSeat(seat.key);
          document.body.style.cursor = taken.has(seat.key) ? 'not-allowed' : 'pointer';
        }}
        onPointerOut={() => {
          useStore.getState().setHoverSeat(null);
          document.body.style.cursor = '';
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta > 8 || !picking()) return; // was a drag
          const seat = list[e.instanceId];
          const info = seatInfo(seat.r, seat.i);
          if (taken.has(seat.key)) useStore.getState().noteTaken(info, mine.has(seat.key));
          else useStore.getState().toggleSeat(info);
        }}
      >
        <boxGeometry args={[0.92, 0.55, 0.55]} />
        <meshBasicMaterial visible={false} />
      </instancedMesh>
      <People key="others" seats={others} color={SEAT_COLORS.person} />
      <People key="own" seats={own} color={SEAT_COLORS.mine} marked />
      {seats.map((s) => {
        const [r, i] = s.key.split('-').map(Number);
        const seat = layout.rows[r]?.seats[i];
        return seat ? <Chosen key={s.key} id={s.key} seat={seat} code={`${s.row}${s.num}`} hidden={povSeat === s.key} raised={i % 2 === 1} /> : null;
      })}
    </group>
  );
}
