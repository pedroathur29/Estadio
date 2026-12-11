import Crest from './Crest';
import { TEAMS, matchAvailability, minPrice } from '../data/matches';
import { fmtDay, fmtMonth, fmtTime, fmtWeekday } from '../lib/format';
import { usePrice } from '../lib/usePrice';
import { useStore } from '../store';

/** One line of the season calendar: date, opponent, how full it is, and a stub to buy. */
export default function Fixture({ match }) {
  const openMatch = useStore((s) => s.openMatch);
  const go = useStore((s) => s.go);
  const home = TEAMS[match.home];
  const away = TEAMS[match.away];
  const status = matchAvailability(match.id);
  const { price, note } = usePrice();
  const taken = Math.round((1 - status.ratio) * 100);
  return (
    <article className={`fixture ${match.featured ? 'is-featured night' : ''}`} data-match={match.id} style={{ '--team': away.primary === '#f5f5f5' ? away.secondary : away.primary }}>
      <div className="fx-date">
        <span>{fmtWeekday(match.date)}</span>
        <strong>{fmtDay(match.date)}</strong>
        <span>{fmtMonth(match.date)}</span>
      </div>

      <Crest team={away} size={46} />

      <div className="fx-body">
        <h3 className="fx-teams">
          <span className="fx-home">{home.name} ×</span> <span className="fx-away">{away.name}</span>
        </h3>
        <p className="fx-meta">
          <b>{fmtTime(match.date)}</b> {match.competition}, {match.round}
        </p>
      </div>

      <div className="fx-fill">
        <span className={`status status-${status.tone}`}>{status.label}</span>
        <span className={`fx-bar is-${status.tone}`} aria-hidden="true">
          <i style={{ width: `${taken}%` }} />
        </span>
        <small>{taken}% ocupado</small>
      </div>

      <div className="fx-stub">
        <p className="fx-price">
          a partir de <b>{price(minPrice(match.id))}</b>
          {note}
        </p>
        <div className="fx-actions">
          <button className="btn btn-outline" onClick={() => openMatch(match.id)}>
            Comprar<span className="sr-only"> ingresso para {home.name} contra {away.name}</span>
          </button>
          <button className="link" onClick={() => go('match', match.id)}>
            Ver preços<span className="sr-only"> de {home.name} contra {away.name}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
