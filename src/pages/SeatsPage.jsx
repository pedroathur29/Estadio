import { useLayoutEffect, useRef, useState } from 'react';
import { Header, Steps } from '../components/Chrome';
import { ContinueButton, OrderTotals, Quantity, ViewSwitch } from '../components/SeatOrder';
import LiveTicket, { TicketCut } from '../components/LiveTicket';
import MiniMap from '../components/MiniMap';
import { ROW_LETTERS } from '../data/sectors';
import { seatInfo, useSeatPlan } from '../lib/useSeatPlan';
import { money } from '../lib/format';
import { usePrice } from '../lib/usePrice';
import { justChanged } from '../lib/flash';
import { prefersReducedMotion } from '../lib/motion';
import { webglAvailable } from '../lib/webgl';
import { useStore } from '../store';
import Seats3D from './Seats3D';

/** Flat seat map: the keyboard-friendly alternative to the 3D picker, and its fallback. */
function SeatMap({ failed }) {
  const plan = useSeatPlan();
  const { matchId, sector, layout, taken, mine, maxLen, blocks, block, blockOf, cut, showBlock, freeInBlock, seats, toggleSeat, noteTaken } = plan;
  const go = useStore((s) => s.go);
  const { note } = usePrice();
  // roving tab stop: the whole map is one Tab entry, arrows move between free seats
  const [cursor, setCursor] = useState(null);
  const [looking, setLooking] = useState(null);
  const mapRef = useRef(null);
  const lastBlock = useRef(block);
  useLayoutEffect(() => {
    const from = Math.sign(block - lastBlock.current);
    lastBlock.current = block;
    if (!from) return;
    const start = prefersReducedMotion() ? { opacity: 0.35 } : { opacity: 0.35, transform: `translateX(${from * 18}px)` };
    mapRef.current?.animate?.([start, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
  }, [block]);
  const selectedKeys = new Set(seats.map((s) => s.key));
  const columns = Math.min(cut.width, maxLen - cut.range(0, block)[0]);
  const firstColumn = cut.range(0, block)[0];

  // free seats of the block on screen, and the one that Tab lands on
  const freeKeys = layout.rows.flatMap((row, r) =>
    row.seats.map((_, i) => `${r}-${i}`).slice(...cut.range(r, block)).filter((key) => !taken.has(key)),
  );
  const tabKey = freeKeys.includes(cursor) ? cursor : (freeKeys.find((key) => selectedKeys.has(key)) ?? freeKeys[0]);

  const onSeatKeys = (e) => {
    const move = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!move || !e.target.dataset.key) return;
    e.preventDefault();
    const [r, i] = e.target.dataset.key.split('-').map(Number);
    const free = freeKeys.map((key) => key.split('-').map(Number));
    let next;
    if (move[1]) {
      const inRow = free.filter(([fr, fi]) => fr === r && (fi - i) * move[1] > 0);
      next = inRow.sort((a, b) => Math.abs(a[1] - i) - Math.abs(b[1] - i))[0];
    } else {
      // nearest row with a free seat, then the closest seat in it
      next = free
        .filter(([fr]) => (fr - r) * move[0] > 0)
        .sort((a, b) => Math.abs(a[0] - r) - Math.abs(b[0] - r) || Math.abs(a[1] - i) - Math.abs(b[1] - i))[0];
    }
    if (next) e.currentTarget.querySelector(`[data-key="${next.join('-')}"]`)?.focus();
  };

  return (
    <>
      <Header />
      <main className="flow flow-seats wrap">
        <div className="flow-head">
          <button className="back-link" onClick={() => go('stadium')}>
            Voltar ao estádio
          </button>
          <Steps current={1} />
        </div>

        <div className="flow-grid">
          <section className="seat-card" aria-label="Mapa de assentos">
            <div className="seat-card-head">
              <div>
                <h1>{sector.name}</h1>
                <p className="muted">No teclado, use as setas para andar pelo mapa.</p>
              </div>
              <ViewSwitch disabled3d={failed} />
            </div>

            {failed && (
              <p className="seat-notice" role="status">O estádio 3D não pôde ser exibido neste dispositivo. Escolha pelo mapa.</p>
            )}

            {blocks > 1 && (
              <div className="blocks-row">
                <div className="blocks" role="group" aria-label="Blocos do setor">
                  {Array.from({ length: blocks }, (_, b) => (
                    <button key={b} aria-pressed={block === b} className={block === b ? 'is-active' : ''} onClick={() => showBlock(b)}>
                      Bloco {b + 1}
                      <small>{freeInBlock(b)} livres</small>
                      {seats.some((s) => blockOf(s.key) === b) && <i className="dot" />}
                    </button>
                  ))}
                </div>
                <div className="blocks-where" aria-hidden="true">
                  <MiniMap matchId={matchId} selectedId={sector.id} />
                </div>
              </div>
            )}

            <p className="seat-readout" aria-live="off">
              {looking ?? 'Passe o cursor sobre um lugar para ver a fila e o número.'}
            </p>

            <div className="pitch-edge">
              <span>Campo</span>
            </div>

            <div className="seatmap-scroll">
              <div ref={mapRef} className={`seatmap ${cut.wedges ? 'is-curved' : ''}`} style={{ '--cols': cut.width }} onKeyDown={onSeatKeys} onMouseLeave={() => setLooking(null)}>
                {layout.rows.map((row, r) => {
                  const cells = [];
                  const [from, to] = cut.range(r, block);
                  for (let i = from; i < to; i++) {
                    const key = `${r}-${i}`;
                    const isTaken = taken.has(key);
                    const isSel = selectedKeys.has(key);
                    const info = seatInfo(r, i);
                    const state = mine.has(key) ? 'já é seu' : isTaken ? 'ocupado' : isSel ? 'escolhido' : 'livre';
                    cells.push(
                      <button
                        key={key}
                        className={`seat ${sector.kind === 'vip' ? 'vip' : ''} ${isTaken ? 'taken' : ''} ${mine.has(key) ? 'mine' : ''} ${isSel ? 'sel' : ''} ${isSel && justChanged(`seat:${key}`) ? 'just' : ''}`}
                        // aria-disabled keeps the seat hoverable, so its number can still be read
                        aria-disabled={isTaken}
                        aria-pressed={isSel}
                        aria-label={`${info.label}, ${state}`}
                        data-key={key}
                        tabIndex={key === tabKey ? 0 : -1}
                        onMouseEnter={() => setLooking(`${info.label}, ${state}`)}
                        onFocus={() => {
                          setCursor(key);
                          setLooking(`${info.label}, ${state}`);
                        }}
                        onClick={() => (isTaken ? noteTaken(info, mine.has(key)) : toggleSeat(info))}
                      >
                        {isSel ? '✓' : ''}
                      </button>,
                    );
                  }
                  return (
                    <div className="seat-row" key={r}>
                      <span className="row-l">{ROW_LETTERS[r]}</span>
                      <div className="row-seats">
                        {/* curved stands have no shared columns: each row says where it starts and ends */}
                        {cut.wedges && cells.length > 0 && <span className="row-n" aria-hidden="true">{from + 1}</span>}
                        {cells.length ? cells : <span className="row-empty">sem lugares</span>}
                        {cut.wedges && cells.length > 0 && <span className="row-n" aria-hidden="true">{to}</span>}
                      </div>
                      <span className="row-l">{ROW_LETTERS[r]}</span>
                    </div>
                  );
                })}
                {!cut.wedges && (
                  <div className="seat-row seat-numbers" aria-hidden="true">
                    <span className="row-l" />
                    <div className="row-seats">
                      {Array.from({ length: columns }, (_, c) => (
                        <span key={c}>{firstColumn + c + 1}</span>
                      ))}
                    </div>
                    <span className="row-l" />
                  </div>
                )}
              </div>
            </div>

            <div className="seat-legend">
              <span><i className={`seat-sw ${sector.kind === 'vip' ? 'vip' : ''}`} />Livre</span>
              <span><i className="seat-sw sel" />Seu lugar</span>
              <span><i className="seat-sw taken" />Ocupado</span>
              {mine.size > 0 && <span><i className="seat-sw mine" />Já é seu</span>}
              <span className="muted">A fila A é a mais próxima do gramado.</span>
            </div>
          </section>

          <aside className="order-aside ticket-aside paper">
            <LiveTicket
              variant="seats"
              matchId={matchId}
              sectorId={sector.id}
              qty={plan.qty}
              lines={plan.totals.lines}
              member={plan.member}
              onType={plan.setTicketType}
              onRemove={plan.toggleSeat}
            >
              <div className="pick-controls">
                <Quantity plan={plan} />
                <button className="btn btn-outline btn-block" onClick={plan.suggest}>
                  Sugerir melhores lugares
                </button>
                <p className="seat-notice" role="status">{plan.notice}</p>
              </div>
            </LiveTicket>
            <TicketCut />
            <div className="lt-stub">
              <OrderTotals totals={plan.totals} member={plan.member} />
              <ContinueButton plan={plan} />
            </div>
          </aside>
        </div>

        <div className="seat-bar">
          <p className="seat-notice" role="status">{plan.notice}</p>
          <div className="seat-bar-info">
            <span>
              {seats.length} de {plan.qty} · {note}
            </span>
            <strong>{money(plan.total)}</strong>
          </div>
          <ContinueButton plan={plan} />
        </div>
      </main>
    </>
  );
}

export default function SeatsPage() {
  const view = useStore((s) => s.seatView);
  const setView = useStore((s) => s.setSeatView);
  const [failed, setFailed] = useState(() => !webglAvailable());

  if (view === '3d' && !failed) {
    return (
      <Seats3D
        onFail={() => {
          setFailed(true);
          setView('map');
        }}
      />
    );
  }
  return <SeatMap failed={failed} />;
}
