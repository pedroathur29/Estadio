// Scroll-driven journey: poster, plan, sector, seat, ticket. This part moves the words; the camera is in Scene.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Stage3D from './Stage3D';
import { Address, Movers, Plan, Poster, SeatScene, SectorScene } from './Scenes';
import { PASSAGE, PLAN, POSTER, TO_TICKET, box, mix, progress, seatShot, sectorShot, span } from './marks';
import { FEATURED, minPrice, sectorStatus } from '../../data/matches';
import { SECTOR_BY_ID } from '../../data/sectors';
import { prefersReducedMotion } from '../../lib/motion';
import { usePrice } from '../../lib/usePrice';
import { webglAccelerated } from '../../lib/webgl';

// the journey needs room: a phone on its side gets the still scenes, like reduced motion and no 3D
const TALL = '(min-height: 560px)';

function Live({ chosen, onChoose, onSlow }) {
  const { price, note } = usePrice();
  const trackRef = useRef(null);
  const stageRef = useRef(null);
  const [phase, setPhase] = useState('poster');
  const sector = SECTOR_BY_ID[chosen];

  const shots = useMemo(
    () => ({
      poster: { ...POSTER, from: POSTER.position, frame: '[data-frame="from"]' },
      plan: { ...PLAN, from: PLAN.position, frame: '[data-frame="to"]' },
      sector: { ...sectorShot(sector), frame: '[data-frame="sector"]' },
      seat: seatShot(sector),
      ticket: { ...seatShot(sector), frame: '[data-frame="ticket"]' },
    }),
    [sector],
  );
  const roll = useMemo(() => ({ from: minPrice(FEATURED.id), to: sectorStatus(FEATURED.id, chosen).price, format: price }), [chosen, note]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const track = trackRef.current;
    const stage = stageRef.current;
    const movers = [...stage.querySelectorAll('[data-mover]')];
    let marks;
    let frame = 0;
    let counting = 0;
    // the seat count runs up on its own clock, so it never rests on a wrong number
    const countUp = (since) => {
      const el = stage.querySelector('[data-count]');
      const k = Math.min(1, (performance.now() - since) / 1100);
      el.textContent = Math.round(el.dataset.count * (1 - 0.65 * (1 - k) ** 4)).toLocaleString('pt-BR');
      if (k < 1) counting = requestAnimationFrame(() => countUp(since));
    };

    const measure = () => {
      // the scoreboard starts around the three pieces and ends as the bar at the top
      const [time, home, away] = ['time', 'home', 'away'].map((n) => box(stage, `[data-slot="${n}"]`));
      const top = time.y - 12;
      const bands = {
        board: [{ x: 0, y: top, w: stage.clientWidth, h: Math.max(home.y + home.h, away.y + away.h) + 14 - top }, box(stage, '.score')],
        chip: [{ x: time.x - 12, y: time.y - 6, w: time.w + 24, h: time.h + 12 }, box(stage, '.score b')],
      };
      marks = {
        ticket: box(stage, '[data-frame="ticket"]'),
        bands: [...stage.querySelectorAll('[data-band]')].map((el) => [el, ...bands[el.dataset.band]]),
        movers: movers.map((el) => {
          el.style.transform = 'none';
          const name = el.dataset.mover;
          return { el, base: box(stage, `[data-mover="${name}"]`), a: box(stage, `[data-slot="${name}"]`), b: box(stage, `[data-to="${name}"]`) };
        }),
      };
    };

    const draw = () => {
      frame = 0;
      const p = progress(track, stage);
      const a = Math.min(1, p / PASSAGE);
      const set = (name, value) => stage.style.setProperty(name, value);

      // sideways first, while the rows are still apart, then up: the two names never cross
      const mx = span(a, 0.12, 0.42);
      const my = span(a, 0.32, 0.66);
      set('--out', span(a, 0.04, 0.32));
      set('--band', span(a, 0.04, 0.14));
      // words are either in or out: they cross on their own clock, never stuck half faded
      const counted = a > 0.62 && p < 0.41;
      if (counted && !stage.hasAttribute('data-counted')) {
        cancelAnimationFrame(counting);
        countUp(performance.now());
      }
      stage.toggleAttribute('data-counted', counted);
      stage.toggleAttribute('data-sector', p > 0.45 && p < 0.63);
      stage.toggleAttribute('data-seat', p > 0.71 && p < 0.84);
      stage.toggleAttribute('data-ticket', p > 0.89);
      set('--gone', span(p, 0.83, 0.88));
      set('--sheet', span(p, 0.84, 0.92));
      set('--ticket', span(p, 0.88, 0.95));
      const next = a < 0.28 ? 'poster' : p < 0.45 ? 'plan' : p < 0.68 ? 'sector' : p < 0.84 ? 'seat' : 'ticket';
      stage.dataset.phase = next;
      setPhase(next);


      for (const el of stage.querySelectorAll('[data-roll]')) el.textContent = roll.format(mix(roll.from, roll.to, span(p, 0.45, 0.53)));

      for (const [el, from, to] of marks.bands) {
        el.style.transform = `translate(${mix(from.x, to.x, mx)}px, ${mix(from.y, to.y, my)}px)`;
        el.style.width = `${mix(from.w, to.w, mx)}px`;
        // the chip keeps the shape of the time inside it; the board follows the rows
        el.style.height = `${mix(from.h, to.h, el.dataset.band === 'chip' ? mx : my)}px`;
      }
      for (const { el, base, a: from, b: to } of marks.movers) {
        const x = mix(from.x, to.x, mx) - base.x;
        const y = mix(from.y, to.y, my) - base.y;
        el.style.transform = `translate(${x}px, ${y}px) scale(${mix(from.h, to.h, mx) / base.h})`;
      }

      // the picture closes into the ticket's window
      const shrink = span(p, ...TO_TICKET);
      const w = marks.ticket;
      stage.querySelector('.stage-canvas').style.clipPath = shrink
        ? `inset(${w.y * shrink}px ${(stage.clientWidth - w.x - w.w) * shrink}px ${(stage.clientHeight - w.y - w.h) * shrink}px ${w.x * shrink}px)`
        : 'none';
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
      cancelAnimationFrame(counting);
      removeEventListener('scroll', queue);
      removeEventListener('resize', reset);
    };
  }, [roll]);

  return (
    <div className="track" ref={trackRef} data-hero>
      <div className="a-stage" ref={stageRef} data-phase="poster">
        <div className="a-sheet" />
        <div className="stage-canvas" aria-hidden="true">
          {/* the view from a seat shows the stadium as it is, so only the sector scene lights a sector */}
          <Stage3D
            kind="journey"
            highlight={phase === 'sector' ? chosen : null}
            shots={shots}
            trackRef={trackRef}
            stageRef={stageRef}
            onSlow={onSlow}
          />
        </div>
        <Poster live />
        <Plan live />
        <SectorScene live chosen={chosen} onChoose={onChoose} />
        <SeatScene />
        <Address live chosen={chosen} />
        <Movers />
      </div>
    </div>
  );
}

export default function Journey({ chosen, onChoose }) {
  const [flat] = useState(() => !webglAccelerated());
  const [room, setRoom] = useState(() => matchMedia(TALL).matches);
  const [slow, setSlow] = useState(false);
  const tooSlow = useCallback(() => setSlow(true), []);

  useEffect(() => {
    const query = matchMedia(TALL);
    const change = () => setRoom(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);

  if (!flat && !slow && room && !prefersReducedMotion()) return <Live chosen={chosen} onChoose={onChoose} onSlow={tooSlow} />;
  const still = { flat: flat || slow };
  return (
    <div data-hero>
      <Poster {...still} />
      <Plan {...still} />
      <SectorScene {...still} chosen={chosen} onChoose={onChoose} />
      <Address {...still} chosen={chosen} />
    </div>
  );
}
