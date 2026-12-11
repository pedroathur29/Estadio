import { useAccount } from '../../account';
import { PLANS } from '../../data/content';
import { money } from '../../lib/format';
import { useReveal } from '../../lib/useReveal';
import { useStore } from '../../store';

const COLUMNS = [{ id: null, name: 'Sem plano', price: 0, off: 0, noFee: false }, ...PLANS];

/** The three ways to buy, side by side on one perforated sheet. */
export default function Membership() {
  const go = useStore((s) => s.go);
  const plan = useAccount((s) => s.plan);
  const ref = useReveal();
  return (
    <section id="socio" className="section">
      <div className="wrap">
        <div className="section-head">
          <h2>Sócio paga menos</h2>
          <p>O desconto vale para um ingresso por pedido.</p>
        </div>

        <ul className="socio" ref={ref}>
          {COLUMNS.map((p) => (
            <li key={p.name} className={plan && plan === p.id ? 'is-on' : ''}>
              <div className="socio-name">
                <h3>{p.name}</h3>
                <p>{p.price ? `${money(p.price)} por mês` : 'Grátis'}</p>
              </div>
              <p className="socio-off">
                <b>{p.off * 100}%</b> de desconto
              </p>
              <ul className="socio-list">
                <li>Taxa de serviço {p.noFee ? 'isenta' : 'de 10%'}</li>
                <li>{p.early ? `Compra ${p.early} antes da abertura geral` : 'Compra na abertura geral'}</li>
                {p.extras && <li>{p.extras}</li>}
              </ul>
              {plan && plan === p.id && <p className="socio-mine">Seu plano neste navegador</p>}
            </li>
          ))}
        </ul>

        <button className="btn btn-primary btn-lg" onClick={() => go('plans')}>Comparar planos</button>
      </div>
    </section>
  );
}
