import { useFlash } from '../lib/flash';
import { money } from '../lib/format';
import { onRadioKeys } from '../lib/radio';
import { useStore } from '../store';

/** Switch between choosing seats inside the stadium and on the flat map. */
export function ViewSwitch({ disabled3d = false }) {
  const view = useStore((s) => s.seatView);
  const setView = useStore((s) => s.setSeatView);
  const current = disabled3d ? 'map' : view;
  return (
    <div className="view-switch" role="group" aria-label="Como escolher o lugar">
      <button aria-pressed={current === '3d'} disabled={disabled3d} onClick={() => setView('3d')}>
        No estádio 3D
      </button>
      <button aria-pressed={current === 'map'} onClick={() => setView('map')}>
        No mapa
      </button>
    </div>
  );
}

export function Quantity({ plan }) {
  const { qty, setQty, maxQty } = plan;
  return (
    <div className="qty">
      <span className="label">Ingressos</span>
      <div className="stepper">
        <button onClick={() => setQty(Math.max(1, qty - 1))} disabled={qty <= 1} aria-label="Diminuir quantidade">−</button>
        <output aria-live="polite">{qty}</output>
        <button onClick={() => setQty(Math.min(maxQty, qty + 1))} disabled={qty >= maxQty} aria-label="Aumentar quantidade">+</button>
      </div>
    </div>
  );
}

/** Full or half price for one ticket. */
export function TypeToggle({ label, value, onChange }) {
  return (
    <div className="seg" role="radiogroup" aria-label={`Tipo do ingresso ${label}`} onKeyDown={onRadioKeys}>
      {['inteira', 'meia'].map((t) => (
        <button
          key={t}
          role="radio"
          aria-checked={value === t}
          tabIndex={value === t ? 0 : -1}
          className={value === t ? 'is-active' : ''}
          onClick={() => onChange(t)}
        >
          {t === 'inteira' ? 'Inteira' : 'Meia'}
        </button>
      ))}
    </div>
  );
}

export function ContinueButton({ plan }) {
  const go = useStore((s) => s.go);
  const missing = plan.qty - plan.seats.length;
  return (
    <button className="btn btn-primary btn-block btn-continue" disabled={!plan.done} onClick={() => go('summary')}>
      {plan.done ? 'Continuar para o resumo' : `Faltam ${missing} assento${missing > 1 ? 's' : ''}`}
    </button>
  );
}

/** Tickets, member discount, service fee and the total to pay: the same block in every step. */
export function OrderTotals({ totals, member, ticketsLabel = 'Valor dos ingressos', big = false, children }) {
  const { subtotal, discount, fee, total } = totals;
  const sum = useFlash('total', 'enter', total);
  return (
    <>
      <div className="oa-rows">
        <div>
          <span>{ticketsLabel}</span>
          <span>{money(subtotal)}</span>
        </div>
        {discount > 0 && (
          <div className="is-discount">
            <span>Sócio {member.name} ({member.off * 100}% em um ingresso)</span>
            <span>−{money(discount)}</span>
          </div>
        )}
        <div>
          <span>Taxa de serviço{member?.noFee ? '' : ' (10%)'}</span>
          <span>{member?.noFee ? 'Isenta' : money(fee)}</span>
        </div>
      </div>
      {children}
      <div className={`oa-total ${big ? 'big' : ''}`}>
        <span>Total</span>
        <strong ref={sum}>{money(total)}</strong>
      </div>
    </>
  );
}
