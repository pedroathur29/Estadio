// What comes after the games: the same seat at three prices, then the day of the match.
import { GATES_OPEN_MS, PLANS, gateFor } from '../../data/content';
import { FEATURED, TEAMS, sectorStatus } from '../../data/matches';
import { SECTOR_BY_ID } from '../../data/sectors';
import { fmtLong, fmtTime, money } from '../../lib/format';
import { computeTotals } from '../../lib/pricing';
import { ArrivalMap, Chair, Icon } from './art';
import { useStore } from '../../store';
import Kinetic from './Kinetic';

const OPTIONS = [{ name: 'Sem plano', price: 0, off: 0, noFee: false }, ...PLANS];

/** One full-price ticket as the checkout would charge it. */
const ticket = (base, plan) => computeTotals(base, [{ key: 'x' }], {}, plan.id ? plan : undefined).total;

export function Member({ chosen }) {
  const go = useStore((s) => s.go);
  const sector = SECTOR_BY_ID[chosen];
  const { price: base } = sectorStatus(FEATURED.id, chosen);
  const full = ticket(base, OPTIONS[0]);
  return (
    <section className="member">
      <h2><Kinetic text="A mesma cadeira, três preços" /></h2>
      <p className="a-lead">
        {sector.name}, {TEAMS[FEATURED.home].name} × {TEAMS[FEATURED.away].name}. Um ingresso por pedido.
      </p>
      <ul>
        {OPTIONS.map((plan) => {
          const value = ticket(base, plan);
          return (
            <li key={plan.name} className={plan.id === 'cadeira' ? 'is-best' : undefined}>
              <Chair plan={plan.id ?? 'none'} />
              <h3>{plan.name}</h3>
              <p className="monthly">{plan.price ? `${money(plan.price)} por mês` : 'Grátis'}</p>
              <p className="value">{money(value)}</p>
              <p className="saving">{value < full ? `Você paga ${money(full - value)} a menos` : 'Preço cheio'}</p>
              <p className="tags">
                {plan.off > 0 && <span>{plan.off * 100}% off</span>}
                <span>{plan.noFee ? 'Sem taxa' : 'Taxa de 10%'}</span>
                {plan.early && <span>{plan.early} antes</span>}
              </p>
            </li>
          );
        })}
      </ul>
      <button type="button" className="more" onClick={() => go('plans')}>
        Ver os planos
      </button>
    </section>
  );
}

const kickoff = FEATURED.date.getTime();
const STOPS = [
  { icon: 'arrive', at: kickoff - 3 * 3600000, title: 'Chegue' },
  { icon: 'gate', at: kickoff - GATES_OPEN_MS, title: 'Portões abrem' },
  { icon: 'ball', at: kickoff, title: 'Bola rolando' },
];
const SIDES = [
  ['Norte', 'norte-inf'],
  ['Sul', 'sul-inf'],
  ['Leste', 'leste-inf'],
  ['Oeste', 'oeste-inf-a'],
];

export function Day({ chosen, onChoose }) {
  const go = useStore((s) => s.go);
  const sector = SECTOR_BY_ID[chosen];
  const gate = gateFor(sector);
  return (
    <section className="day">
      <div className="day-text">
        <h2><Kinetic text="No dia do jogo" /></h2>
        <p className="a-lead">{fmtLong(FEATURED.date)}. Leve documento com foto e o ingresso.</p>
        <ol>
          {STOPS.map((s) => (
            <li key={s.title}>
              <Icon name={s.icon} />
              <time dateTime={new Date(s.at).toISOString()}>{fmtTime(new Date(s.at))}</time>
              <h3>{s.title}</h3>
            </li>
          ))}
        </ol>
        <button type="button" className="more" onClick={() => go('guide')}>
          Guia completo
        </button>
      </div>
      <div className="arrival">
        <div className="side-pick" role="group" aria-label="Onde você vai sentar">
          {SIDES.map(([name, id]) => (
            <button key={id} type="button" aria-pressed={chosen === id} onClick={() => onChoose(id)}>
              {name}
            </button>
          ))}
        </div>
        <ArrivalMap gate={gate.id} label={`Planta da Arena: o ${gate.name} fica em destaque. ${gate.access}.`} />
        <p className="your-gate" role="status">
          <b>{gate.name}</b> {gate.access}
        </p>
      </div>
    </section>
  );
}
