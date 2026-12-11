// The ticket that follows the purchase and is filled in as the choices are made. It only draws what
// it is given: seats, types and amounts come from the purchase state (or from the placed order).
import { TypeToggle } from './SeatOrder';
import { useFlash } from '../lib/flash';
import { GATES_OPEN_MS, gateFor } from '../data/content';
import { MATCH_BY_ID, TEAMS, VENUE } from '../data/matches';
import { SECTOR_BY_ID } from '../data/sectors';
import { fmtShort, fmtTime, money } from '../lib/format';

/** The perforation between the body of a ticket and its stub. */
export const TicketCut = () => <div className="lt-cut" aria-hidden="true" />;

/** Which match: the night band at the top of every ticket. */
function Head({ match, date }) {
  const home = TEAMS[match.home];
  const away = TEAMS[match.away];
  return (
    <header className="lt-head">
      <p className="lt-brand">
        <b>Arena Pass</b>
        <span>
          {match.competition}, {match.round}
        </span>
      </p>
      <p className="lt-teams">
        <span className="lt-full">{home.name}</span>
        <span className="lt-short">{home.short}</span>
        <i aria-hidden="true">×</i>
        <span className="sr-only"> contra </span>
        <span className="lt-full">{away.name}</span>
        <span className="lt-short">{away.short}</span>
      </p>
      <p className="lt-when">
        {fmtShort(date)} às {fmtTime(date)}, {VENUE.name}
      </p>
    </header>
  );
}

/** Sector and gate. Without a sector yet, the field stays open instead of being filled in. */
function Place({ sector, date, as: Title, hint }) {
  const name = useFlash('sector', 'enter', sector?.id);
  const gate = useFlash('sector', 'enter', sector?.id);
  return (
    <div className="lt-place">
      <div className="lt-sector">
        <span className="lt-label">Setor{hint ? <> · {hint}</> : null}</span>
        <Title ref={name} className={`lt-name ${sector ? '' : 'is-open'}`}>
          {sector ? sector.name : 'A escolher'}
        </Title>
      </div>
      {sector && (
        <div className="lt-gate" ref={gate}>
          <span className="lt-label">Portão</span>
          <b>{gateFor(sector).id}</b>
          <small>abre {fmtTime(new Date(date.getTime() - GATES_OPEN_MS))}</small>
        </div>
      )}
    </div>
  );
}

/** Row and seat number, the two figures a buyer looks for. */
function SeatNumber({ line }) {
  return (
    <p className="lt-seat">
      <span>
        <small>Fila</small>
        <b>{line.row}</b>
      </span>
      <span>
        <small>Assento</small>
        <b>{line.num}</b>
      </span>
    </p>
  );
}

function OpenSlot({ n }) {
  const ref = useFlash('removed', 'mark');
  return (
    <li ref={ref} className="is-open">
      <span>{n}º lugar a escolher</span>
    </li>
  );
}

function SeatRow({ line, member, onType, onRemove, onView }) {
  const ref = useFlash(`seat:${line.key}`, 'mark', line.type);
  return (
    <li ref={ref} className="is-set">
      <SeatNumber line={line} />
      {onType ? (
        <TypeToggle label={line.label} value={line.type} onChange={(t) => onType(line.key, t)} />
      ) : (
        <span className="lt-type">{line.type === 'meia' ? 'Meia' : 'Inteira'}</span>
      )}
      <p className="lt-value">
        {money(line.value)}
        {!member?.noFee && <small>+ taxa</small>}
      </p>
      {(onView || onRemove) && (
        <p className="lt-actions">
          {onView && (
            <button className="link" onClick={() => onView(line.key)} aria-label={`Ver o campo da ${line.label}`}>
              Ver daqui
            </button>
          )}
          {onRemove && (
            <button className="link" onClick={() => onRemove(line)} aria-label={`Remover ${line.label}`}>
              Remover
            </button>
          )}
        </p>
      )}
    </li>
  );
}

/** One place on the ticket per ticket asked for: filled in, or waiting. */
function Seats({ qty, lines, member, onType, onRemove, onView }) {
  const slots = Math.max(qty ?? 0, lines.length);
  return (
    <ol className="lt-seats">
      {Array.from({ length: slots }, (_, i) =>
        lines[i] ? (
          <SeatRow key={lines[i].key} line={lines[i]} member={member} onType={onType} onRemove={onRemove} onView={onView} />
        ) : (
          <OpenSlot key={`open-${i}`} n={i + 1} />
        ),
      )}
    </ol>
  );
}

function Chip({ line }) {
  const ref = useFlash(`seat:${line.key}`, 'enter', line.type);
  return (
    <li ref={ref}>
      <b>
        {line.row}
        {line.num}
      </b>{' '}
      {line.type === 'meia' ? 'meia' : 'inteira'}
    </li>
  );
}

/** The chosen seats in one line, for the folded sheet on small screens. */
function Chips({ lines }) {
  if (!lines.length) return null;
  return (
    <ul className="lt-chips">
      {lines.map((l) => (
        <Chip key={l.key} line={l} />
      ))}
    </ul>
  );
}

/**
 * variant: 'stub' (nothing chosen yet), 'sector', 'seats' (being chosen) or 'full' (to be checked).
 * `lines` are the seats with type and value, as computeTotals returns them. `children` go between the
 * place and the seats (the controls of the step); `footer` goes below the perforation.
 */
export default function LiveTicket({ variant, matchId, sectorId, as = 'h2', hint, qty, lines = [], member, onType, onRemove, onView, children, footer }) {
  const match = MATCH_BY_ID[matchId];
  const sector = sectorId ? SECTOR_BY_ID[sectorId] : null;
  const listed = variant === 'seats' || variant === 'full';
  return (
    <section className={`lt lt-is-${variant}${variant === 'stub' ? ' paper' : ''}`} aria-label="Seu ingresso">
      <Head match={match} date={match.date} />
      <Place sector={sector} date={match.date} as={as} hint={hint} />
      {(listed || variant === 'sector') && <Chips lines={lines} />}
      {children}
      {listed && <Seats qty={qty} lines={lines} member={member} onType={onType} onRemove={onRemove} onView={onView} />}
      {footer && (
        <>
          <TicketCut />
          <div className="lt-stub">{footer}</div>
        </>
      )}
    </section>
  );
}

/** The issued ticket: the same ticket, closed, one per seat, with its code. */
export function IssuedTicket({ order, line, code }) {
  const match = MATCH_BY_ID[order.matchId];
  const sector = SECTOR_BY_ID[order.sectorId];
  // the date saved with the order: demo dates move along with today
  const date = new Date(order.matchDate);
  return (
    <article className="lt lt-issued ticket">
      <div className="lt-body">
        <Head match={match} date={date} />
        <Place sector={sector} date={date} as="h3" />
        <div className="lt-line">
          <SeatNumber line={line} />
          <p className="lt-value">
            <small>
              {line.type === 'meia' ? 'Meia' : 'Inteira'}
              {order.fee === 0 ? ', sem taxa' : ''}
            </small>
            {money(line.value)}
          </p>
        </div>
      </div>
      <div className="lt-stub">
        {code}
        <b>{order.code}</b>
        <span>Ingresso demonstrativo, sem validade</span>
      </div>
    </article>
  );
}
