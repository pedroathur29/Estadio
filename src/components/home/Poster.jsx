// The match poster: the stadium has its own space, the clubs are set large under it and the
// tear-off stub at the foot carries what is needed to buy.
import { useEffect, useState } from 'react';
import HeroStage from '../HeroStage';
import Crest from '../Crest';
import MiniMap from '../MiniMap';
import { FEATURED, TEAMS, VENUE, minPrice } from '../../data/matches';
import { fmtLong, fmtTime } from '../../lib/format';
import { usePrice } from '../../lib/usePrice';
import { webglAccelerated } from '../../lib/webgl';
import { useStore } from '../../store';

// the entrance plays on the first visit of the session, not on every return to the home page
let played = false;

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Days, hours and minutes to kick-off, refreshed often enough for the minute to be right. */
function useTimeLeft(date) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);
  const total = Math.max(0, Math.floor((date.getTime() - now) / 60000));
  return { total, d: Math.floor(total / 1440), h: Math.floor(total / 60) % 24, min: total % 60 };
}

function Countdown({ date }) {
  const { total, d, h, min } = useTimeLeft(date);
  if (!total) return <p className="count is-live">A bola já está rolando</p>;
  const parts = [
    [d, d === 1 ? 'dia' : 'dias'],
    [h, h === 1 ? 'hora' : 'horas'],
    [min, 'min'],
  ];
  return (
    <div className="count">
      <p className="sr-only">
        Faltam {plural(d, 'dia')}, {plural(h, 'hora')} e {plural(min, 'minuto')}.
      </p>
      <span className="count-label" aria-hidden="true">Faltam</span>
      {parts.map(([value, unit], i) => (
        <span className="count-part" key={i} aria-hidden="true">
          <b>
            {/* the key replays the roll when the number changes */}
            <i key={value}>{String(value).padStart(2, '0')}</i>
          </b>
          <small>{unit}</small>
        </span>
      ))}
    </div>
  );
}

function Club({ team }) {
  return (
    <span className="cartaz-club">
      <span className="cartaz-rise">
        <Crest team={team} size={72} />
        {team.name}
      </span>
    </span>
  );
}

export default function Poster({ live }) {
  const openMatch = useStore((s) => s.openMatch);
  const go = useStore((s) => s.go);
  const m = FEATURED;
  const { price, note } = usePrice();
  const [intro] = useState(() => !played);
  const [flat] = useState(() => !webglAccelerated());
  useEffect(() => {
    played = true;
  }, []);

  return (
    <section className={`cartaz night ${intro ? 'is-intro' : ''} ${flat ? 'is-flat' : ''}`}>
      <div className="cartaz-stage" aria-hidden="true">
        {!live && (flat ? <MiniMap matchId={m.id} /> : <HeroStage matchId={m.id} />)}
      </div>

      <div className="wrap cartaz-body">
        <h1 className="cartaz-teams">
          <Club team={TEAMS[m.home]} />
          <span className="cartaz-x">contra</span>
          <Club team={TEAMS[m.away]} />
        </h1>

        <div className="canhoto paper">
          <dl className="canhoto-info">
            <div>
              <dt>{m.competition}, {m.round}</dt>
              <dd>{fmtLong(m.date)}</dd>
            </div>
            <div>
              <dt>{VENUE.name}</dt>
              <dd>{fmtTime(m.date)}</dd>
            </div>
          </dl>
          <Countdown date={m.date} />
          <div className="canhoto-stub">
            <p className="canhoto-price">
              a partir de <b>{price(minPrice(m.id))}</b>
              {note}
            </p>
            <div className="canhoto-actions">
              <button className="btn btn-primary btn-lg" onClick={() => openMatch(m.id)}>
                Comprar ingresso
              </button>
              <button className="link" onClick={() => go('match', m.id)}>
                Ver preços por setor
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
