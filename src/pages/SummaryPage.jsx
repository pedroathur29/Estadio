import { useRef } from 'react';
import { Header, Steps } from '../components/Chrome';
import { OrderTotals } from '../components/SeatOrder';
import LiveTicket from '../components/LiveTicket';
import { MATCH_BY_ID, sectorStatus } from '../data/matches';
import { money } from '../lib/format';
import { computeTotals } from '../lib/pricing';
import { usePrice } from '../lib/usePrice';
import { onRadioKeys } from '../lib/radio';
import { useAccount } from '../account';
import { useStore } from '../store';


const PAYMENTS = [
  { id: 'pix', name: 'Pix', note: 'Aprovação simulada instantânea' },
  { id: 'card', name: 'Cartão', note: 'Nenhum dado de cartão é solicitado' },
  { id: 'wallet', name: 'Carteira digital', note: 'Fluxo apenas ilustrativo' },
];

export default function SummaryPage() {
  const matchId = useStore((s) => s.matchId);
  const sectorId = useStore((s) => s.sectorId);
  const seats = useStore((s) => s.seats);
  const ticketTypes = useStore((s) => s.ticketTypes);
  const setTicketType = useStore((s) => s.setTicketType);
  const payment = useStore((s) => s.payment);
  const setPayment = useStore((s) => s.setPayment);
  const go = useStore((s) => s.go);
  const placeOrder = useStore((s) => s.placeOrder);
  const m = MATCH_BY_ID[matchId];
  const addOrder = useAccount((s) => s.addOrder);
  const { member } = usePrice();
  const totals = computeTotals(sectorStatus(matchId, sectorId).price, seats, ticketTypes, member);
  const { lines, subtotal, discount, fee, total } = totals;

  const sent = useRef(false);
  const confirm = () => {
    if (sent.current) return;
    sent.current = true;
    const code = `AP-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${String(Date.now()).slice(-4)}`;
    // the match date is saved with the order: demo dates move along with today
    const order = { code, lines, subtotal, discount, fee, total, payment, matchId, sectorId, matchDate: m.date.toISOString() };
    addOrder(order);
    placeOrder(order);
  };

  return (
    <>
      <Header />
      <main className="flow flow-summary wrap">
        <div className="flow-head">
          <button className="back-link" onClick={() => go('seats')}>
            Alterar assentos
          </button>
          <Steps current={2} />
        </div>

        <h1 className="summary-title">Confira seus ingressos</h1>
        <div className="flow-grid">
          <div className="summary-ticket paper">
            <LiveTicket
              variant="full"
              matchId={matchId}
              sectorId={sectorId}
              qty={lines.length}
              lines={lines}
              member={member}
              onType={setTicketType}
              footer={
                <OrderTotals totals={totals} member={member} ticketsLabel={`${lines.length} ingresso${lines.length > 1 ? 's' : ''}`} big>
                  {!member && (
                    <button className="link" onClick={() => go('plans')}>
                      Sócio paga menos. Ver planos
                    </button>
                  )}
                </OrderTotals>
              }
            />
          </div>

          <aside className="order-aside pay-aside">
            <h2 className="h-small">Forma de pagamento (simulada)</h2>
            <div className="pay-options" role="radiogroup" aria-label="Forma de pagamento simulada" onKeyDown={onRadioKeys}>
              {PAYMENTS.map((p) => (
                <button
                  key={p.id}
                  role="radio"
                  aria-checked={payment === p.id}
                  tabIndex={payment === p.id ? 0 : -1}
                  className={`pay ${payment === p.id ? 'is-active' : ''}`}
                  onClick={() => setPayment(p.id)}
                >
                  <span className="radio" />
                  <span>
                    <strong>{p.name}</strong>
                    <small>{p.note}</small>
                  </span>
                </button>
              ))}
            </div>
            <p className="disclaimer">
              Esta é uma demonstração: nenhum pagamento é processado, nenhum dado pessoal é coletado e nenhum ingresso real é emitido.
            </p>
            <button className="btn btn-primary btn-block btn-lg btn-confirm" onClick={confirm}>
              Confirmar pedido
            </button>
            <small className="muted center confirm-note">Simulação · nada será cobrado</small>
          </aside>
        </div>

        {/* one column: total and confirmation stay within reach of the thumb */}
        <div className="seat-bar">
          <div className="seat-bar-info">
            <span>Total · simulação</span>
            <strong>{money(total)}</strong>
          </div>
          <button className="btn btn-primary btn-lg" onClick={confirm}>
            Confirmar pedido
          </button>
        </div>
      </main>
    </>
  );
}
