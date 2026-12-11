// The next games, one line each: when, who plays, how many seats are left and how much.
import { useLayoutEffect, useRef, useState } from 'react';
import Crest from '../Crest';
import { MATCHES, TEAMS, matchAvailability, minPrice } from '../../data/matches';
import { fmtMonth, fmtTime, fmtWeekday, fmtDay } from '../../lib/format';
import { prefersReducedMotion } from '../../lib/motion';
import { usePrice } from '../../lib/usePrice';
import { useStore } from '../../store';
import Kinetic from './Kinetic';

const SORTS = {
  date: { label: 'Data', compare: (a, b) => a.date - b.date },
  price: { label: 'Menor preço', compare: (a, b) => minPrice(a.id) - minPrice(b.id) },
};
/** Lower case without accents, so "maritimo" finds "Marítimo". */
const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** "hoje", "amanhã" or "daqui a 6 dias", counted in calendar days. */
const countdown = (date) => {
  const days = Math.round((new Date(date).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 864e5);
  return days <= 0 ? 'hoje' : days === 1 ? 'amanhã' : `daqui a ${days} dias`;
};

function Match({ match }) {
  const go = useStore((st) => st.go);
  const { price, note } = usePrice();
  const home = TEAMS[match.home];
  const away = TEAMS[match.away];
  const status = matchAvailability(match.id);
  const taken = Math.round((1 - status.ratio) * 100);
  return (
    <li className={match.featured ? 'match is-next' : 'match'} data-match={match.id}>
      <p className="match-date">
        <b>{fmtDay(match.date)}</b>
        <span>
          {fmtMonth(match.date)}, {fmtWeekday(match.date)}
        </span>
      </p>
      <div className="match-who">
        {match.featured && <p className="match-soon">Próximo jogo, {countdown(match.date)}</p>}
        <h3>
          <span>
            <Crest team={home} size={36} />
            {home.name}
          </span>
          <i>×</i>
          <span>
            <Crest team={away} size={36} />
            {away.name}
          </span>
        </h3>
        <p className="match-comp">
          Às {fmtTime(match.date)}. {match.competition}, {match.round}.
        </p>
      </div>
      <div className="match-fill">
        <p>
          <b>{status.label}</b> {taken}% dos lugares vendidos
        </p>
        <span className="bar" aria-hidden="true">
          <i style={{ width: `${taken}%` }} />
        </span>
      </div>
      <div className="match-buy">
        <p>
          a partir de <b>{price(minPrice(match.id))}</b> {note}
        </p>
        <button type="button" onClick={() => go('match', match.id)}>
          Ver ingressos<span className="sr-only"> contra {away.name}</span>
        </button>
      </div>
    </li>
  );
}

export default function Season() {
  const [competition, setCompetition] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('date');
  const list = useRef(null);
  const before = useRef(null);
  const rows = () => [...(list.current?.querySelectorAll('[data-match]') ?? [])];
  const topOf = (el) => el.getBoundingClientRect().top - list.current.getBoundingClientRect().top;
  // notes where each row is, so after filtering or sorting it can slide from there
  const change = (set) => (value) => {
    if (!prefersReducedMotion()) before.current = new Map(rows().map((el) => [el.dataset.match, topOf(el)]));
    set(value);
  };
  useLayoutEffect(() => {
    const old = before.current;
    before.current = null;
    if (!old) return;
    rows().forEach((el) => {
      const from = old.get(el.dataset.match);
      const shift = from === undefined ? 10 : from - topOf(el);
      if (!shift) return;
      el.animate(
        [{ transform: `translateY(${shift}px)`, opacity: from === undefined ? 0 : 1 }, { transform: 'none', opacity: 1 }],
        { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    });
  }, [competition, query, sort]);

  const shown = MATCHES.filter((m) => {
    const away = TEAMS[m.away];
    return (!competition || m.competition === competition) && fold(`${away.name} ${away.city}`).includes(fold(query.trim()));
  }).sort(SORTS[sort].compare);

  return (
    <section className="season" id="jogos">
      <header className="season-head">
        <h2><Kinetic text="Próximos jogos" /></h2>
        <p>Todos na Arena Horizonte, com mando do Aurora FC.</p>
        <div className="season-filters">
          <div className="tabs" role="group" aria-label="Filtrar por competição">
            {['', ...new Set(MATCHES.map((m) => m.competition))].map((c) => (
              <button key={c} type="button" aria-pressed={competition === c} onClick={() => change(setCompetition)(c)}>
                {c || 'Todos'}
              </button>
            ))}
          </div>
          <label>
            <span>Adversário ou cidade</span>
            <input type="search" value={query} onChange={(e) => change(setQuery)(e.target.value)} placeholder="Ex.: Vulcano" />
          </label>
          <label>
            <span>Ordenar por</span>
            <select value={sort} onChange={(e) => change(setSort)(e.target.value)}>
              {Object.entries(SORTS).map(([id, s]) => (
                <option key={id} value={id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="sr-only" role="status">
          {shown.length} {shown.length === 1 ? 'jogo encontrado' : 'jogos encontrados'}
        </p>
      </header>
      {shown.length ? (
        <ul className="matches" ref={list}>
          {shown.map((m) => (
            <Match key={m.id} match={m} />
          ))}
        </ul>
      ) : (
        <div className="none">
          <h3>Nenhum jogo com esse filtro</h3>
          <p>Confira o nome do adversário ou volte a ver a agenda inteira.</p>
          <button
            type="button"
            className="cta"
            onClick={() => {
              setCompetition('');
              setQuery('');
            }}
          >
            Ver todos os jogos
          </button>
        </div>
      )}
    </section>
  );
}
