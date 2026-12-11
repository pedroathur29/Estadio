import { useLayoutEffect, useRef, useState } from 'react';
import Fixture from '../Fixture';
import { MATCHES, TEAMS, minPrice } from '../../data/matches';
import { prefersReducedMotion } from '../../lib/motion';
import { useReveal } from '../../lib/useReveal';

const SORTS = {
  date: { label: 'Data', compare: (a, b) => a.date - b.date },
  price: { label: 'Menor preço', compare: (a, b) => minPrice(a.id) - minPrice(b.id) },
};

const monthName = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });

/** Lower case without accents, so "maritimo" finds "Marítimo". */
const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export default function Season() {
  const [competition, setCompetition] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('date');
  const box = useReveal();
  const before = useRef(null);
  const rows = () => [...box.current.querySelectorAll('[data-match]')];
  const topOf = (el) => el.getBoundingClientRect().top - box.current.getBoundingClientRect().top;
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
      if (!shift || !el.animate) return;
      el.animate(
        [{ transform: `translateY(${shift}px)`, opacity: from === undefined ? 0 : 1 }, { transform: 'none', opacity: 1 }],
        { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    });
  }, [competition, query, sort]);
  const competitions = [...new Set(MATCHES.map((m) => m.competition))];
  const list = MATCHES.filter((m) => {
    const away = TEAMS[m.away];
    return (!competition || m.competition === competition) && fold(`${away.name} ${away.city}`).includes(fold(query.trim()));
  }).sort(SORTS[sort].compare);
  const groups = [];
  list.forEach((m) => {
    const month = sort === 'date' ? monthName.format(m.date) : '';
    if (!groups.length || groups[groups.length - 1].month !== month) groups.push({ month, matches: [] });
    groups[groups.length - 1].matches.push(m);
  });
  const clear = () => {
    change(setCompetition)('');
    setQuery('');
  };

  return (
    <section id="jogos" className="section">
      <div className="wrap">
        <div className="section-head">
          <h2>Jogos na Arena</h2>
          <p>Todos com mando do Aurora FC.</p>
        </div>

        <div className="filters">
          <div className="filter-tabs" role="group" aria-label="Filtrar por competição">
            {['', ...competitions].map((c) => (
              <button key={c} aria-pressed={competition === c} onClick={() => change(setCompetition)(c)}>
                {c || 'Todos'}
              </button>
            ))}
          </div>
          <label className="field">
            <span>Adversário ou cidade</span>
            <input type="search" value={query} onChange={(e) => change(setQuery)(e.target.value)} placeholder="Ex.: Vulcano" />
          </label>
          <label className="field field-sort">
            <span>Ordenar por</span>
            <select value={sort} onChange={(e) => change(setSort)(e.target.value)}>
              {Object.entries(SORTS).map(([id, s]) => (
                <option key={id} value={id}>{s.label}</option>
              ))}
            </select>
          </label>
        </div>

        <p className="sr-only" role="status">
          {list.length} {list.length === 1 ? 'jogo encontrado' : 'jogos encontrados'}
        </p>

        <div className="calendar-box" ref={box}>
          {list.length ? (
            <div className="calendar">
              {groups.map((g) => (
                <div className="month" key={g.month}>
                  {g.month && <p className="month-name">{g.month}</p>}
                  <div className="fixtures">
                    {g.matches.map((m) => (
                      <Fixture key={m.id} match={m} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty">
              <h3>Nenhum jogo com esse filtro</h3>
              <p>Confira o nome do adversário ou volte a ver a agenda inteira.</p>
              <button className="btn btn-primary" onClick={clear}>Ver todos os jogos</button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
