// The five scenes of the journey, from the match poster to the ticket.
import { useMemo } from 'react';
import Crest from '../Crest';
import Kinetic from './Kinetic';
import Stage3D from './Stage3D';
import { Ground } from './art';
import { PLAN, POSTER, seatShot, sectorShot } from './marks';
import { FEATURED, TEAMS, VENUE, minPrice, sectorStatus, totalCapacity } from '../../data/matches';
import { SECTORS, SECTOR_BY_ID } from '../../data/sectors';
import { gateFor } from '../../data/content';
import { fmtDay, fmtLong, fmtMonth, fmtTime } from '../../lib/format';
import { usePrice } from '../../lib/usePrice';
import { useStore } from '../../store';

// the lower sector shown for each side of the ground
const SIDES = { N: 'norte-inf', S: 'sul-inf', L: 'leste-inf', O: 'oeste-inf-a' };
const home = TEAMS[FEATURED.home];
const away = TEAMS[FEATURED.away];

/** In the still scenes each frame holds its own picture; without 3D it is the ground drawn flat. */
const Still = ({ flat, camera, highlight, cut, sector }) =>
  flat ? <Ground sector={highlight ?? sector} /> : <Stage3D kind="still" camera={camera} highlight={highlight} cut={cut} />;

const BOARDS = [VENUE.name, 'Rodada 34', 'O clássico', 'Portões 19:30', 'Bola rolando 21:30'];
/** Two tapes crossing the page, running against each other. */
export const Tapes = () => (
  <div className="tapes">
    <Boards />
    <Boards />
  </div>
);

export const Boards = () => (
  <div className="boards" aria-hidden="true">
    <div className="boards-run">
      {[...BOARDS, ...BOARDS].map((b, i) => (
        <span key={i}>{b}</span>
      ))}
    </div>
  </div>
);

const Team = ({ team, size }) => (
  <span className="team">
    <Crest team={team} size={size} />
    <span>{team.name}</span>
  </span>
);

export function Poster({ live, flat }) {
  const openMatch = useStore((s) => s.openMatch);
  const { price, note } = usePrice();
  return (
    <section className="scene poster">
      <div className="poster-stadium" aria-hidden="true" data-frame="from">
        {!live && <Still flat={flat} camera={POSTER} />}
      </div>
      <div className="poster-body">
        <p className="when">
          <b data-slot="time">{fmtTime(FEATURED.date)}</b>
          <span>
            {fmtLong(FEATURED.date)}
            <br />
            {FEATURED.competition}, {FEATURED.round}
          </span>
        </p>
        <h1 className="line">
          <span className="sr-only">{`${home.name} contra ${away.name}`}</span>
          <span data-slot="home" aria-hidden="true">
            <Team team={home} size={52} />
          </span>
          <i aria-hidden="true">×</i>
          <span data-slot="away" aria-hidden="true">
            <Team team={away} size={52} />
          </span>
        </h1>
      </div>
      {live && (
        <p className="cue" aria-hidden="true">
          <span>
            Role<span className="long"> para escolher seu lugar</span>
          </span>
          <i />
        </p>
      )}
      <div className="buybar">
        <p className="a-label">{VENUE.name}</p>
        <p className="from">
          a partir de <b>{price(minPrice(FEATURED.id))}</b> {note}
        </p>
        <button type="button" className="cta" onClick={() => openMatch(FEATURED.id)}>
          Comprar ingresso
        </button>
      </div>
      <Boards />
    </section>
  );
}

function Score() {
  return (
    <p className="score">
      <span>
        <span data-to="home">
          <Team team={home} size={30} />
        </span>
      </span>
      <b>
        <span data-to="time">{fmtTime(FEATURED.date)}</span>
      </b>
      <span>
        <span data-to="away">
          <Team team={away} size={30} />
        </span>
      </span>
    </p>
  );
}

/** The time and the two teams as they travel from the poster to the scoreboard. */
export const Movers = () => (
  <div aria-hidden="true">
    <i className="band band-board" data-band="board" />
    <i className="band band-chip" data-band="chip" />
    <b className="mover mover-time" data-mover="time">
      <span>{fmtTime(FEATURED.date)}</span>
    </b>
    <span className="mover mover-team" data-mover="home">
      <Team team={home} size={52} />
    </span>
    <span className="mover mover-team" data-mover="away">
      <Team team={away} size={52} />
    </span>
  </div>
);

export function Plan({ live, flat }) {
  return (
    <section className="scene plan">
      <Score />
      <div className="plan-stage">
        <div className="plan-canvas" aria-hidden="true" data-frame="to">
          {!live && <Still flat={flat} camera={PLAN} />}
        </div>
        {['N', 'S', 'O', 'L'].map((side) => (
          <span key={side} className={`compass compass-${side}`}>
            {side}
          </span>
        ))}
      </div>
      <div className="a-count">
        <b data-count={totalCapacity()}>{totalCapacity().toLocaleString('pt-BR')}</b>
        <p>lugares cobertos em {SECTORS.length} setores. O seu é um deles.</p>
      </div>
    </section>
  );
}

export function SectorScene({ live, flat, chosen, onChoose }) {
  const { price, note } = usePrice();
  const sector = SECTOR_BY_ID[chosen];
  const { price: base, soldOut } = sectorStatus(FEATURED.id, chosen);
  const camera = useMemo(() => {
    const { target, from, fov, fit } = sectorShot(sector);
    return { position: from, target, fov, fit };
  }, [sector]);
  return (
    <section className="scene sector-scene">
      <div className="sector-view" data-frame="sector" aria-hidden="true">
        {!live && <Still flat={flat} camera={camera} highlight={chosen} />}
      </div>
      <div className="sector-copy">
        <h2>
          <Kinetic text={sector.name} />
        </h2>
        <p className="gate-line">
          Portão <b>{gateFor(sector).id}</b>
        </p>
        <p className="sector-price">
          {soldOut ? <b>Esgotado</b> : live ? <b data-roll>{price(base)}</b> : <b>{price(base)}</b>}
          <small>{note}</small>
        </p>
        <div className="sides" role="group" aria-label="Escolher o lado do estádio">
          {Object.entries(SIDES).map(([side, id]) => (
            <button key={side} type="button" aria-pressed={id === chosen} aria-label={SECTOR_BY_ID[id].name} onClick={() => onChoose(id)}>
              {side}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

export const SeatScene = () => (
  <section className="scene seat-scene">
    <p>A vista da fileira do meio</p>
  </section>
);

export function Address({ live, flat, chosen }) {
  const openMatch = useStore((s) => s.openMatch);
  const { price, note } = usePrice();
  const sector = SECTOR_BY_ID[chosen];
  const { price: base, soldOut } = sectorStatus(FEATURED.id, chosen);
  const camera = useMemo(() => {
    const { eye, target, fov } = seatShot(sector);
    return { position: eye, target, fov, near: 0.3 };
  }, [sector]);
  return (
    <section className="scene address">
      <h2>
        <Kinetic text="Seu lugar tem endereço." />
      </h2>
      <article className="pass">
        <div className="pass-view" data-frame="ticket">
          {!live && <Still flat={flat} camera={camera} cut={false} sector={chosen} />}
          {!flat && <p>A vista da fileira do meio</p>}
        </div>
        <dl className="pass-where">
          <div className="gate">
            <dt>Portão</dt>
            <dd>{gateFor(sector).id}</dd>
          </div>
          <div className="sector">
            <dt>Setor</dt>
            <dd>{sector.name}</dd>
          </div>
        </dl>
        <div className="pass-stub">
          <p>
            <span className="a-label">
              {home.short} × {away.short}, {fmtDay(FEATURED.date)} {fmtMonth(FEATURED.date)}, {fmtTime(FEATURED.date)}
            </span>
            <b>{soldOut ? 'Esgotado' : price(base)}</b>
            <small>{note}</small>
          </p>
          <button type="button" className="cta" onClick={() => openMatch(FEATURED.id, chosen)}>
            Abrir este setor
          </button>
        </div>
      </article>
    </section>
  );
}
