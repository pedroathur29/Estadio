import { Header } from '../components/Chrome';
import { PageHead } from '../components/Identity';
import { Chair } from '../components/arena/art';
import { PLANS, PLAN_BY_ID } from '../data/content';
import { money } from '../lib/format';
import { useRise } from '../lib/useRise';
import { useAccount } from '../account';
import { useStore } from '../store';

const FEATURES = [
  ['Desconto em um ingresso por pedido', (p) => `${p.off * 100}%`, 'Nenhum'],
  ['Taxa de serviço', (p) => (p.noFee ? 'Isenta' : '10%'), '10%'],
  ['Compra antes da abertura geral', (p) => `${p.early} antes`, 'Não'],
  ['Também inclui', (p) => p.extras, 'Nada'],
];

const OPTIONS = [{ id: null, name: 'Sem plano', price: 0 }, ...PLANS];

const RISE = '.plan-cards > li, .id-after > *';

export default function PlansPage() {
  const plan = useAccount((s) => s.plan);
  const setPlan = useAccount((s) => s.setPlan);
  const go = useStore((s) => s.go);
  useRise(RISE);
  return (
    <>
      <Header />
      <main>
        <PageHead
          eyebrow="Planos de sócio"
          title="Seja sócio da Aurora"
          sub="Ative um plano para ver o desconto no resumo da compra. É uma simulação: não há cadastro nem cobrança."
        />
        <div className="page wrap">
          <p className="plan-state" role="status">
            {plan ? `Plano ${PLAN_BY_ID[plan].name} ativo neste navegador.` : ''}
          </p>

          <ul className="plan-cards">
            {OPTIONS.map((p) => {
              const on = (plan ?? null) === p.id;
              return (
                <li key={p.name} className={`plan-card ${on ? 'is-on' : ''} ${p.id === 'cadeira' ? 'is-best' : ''}`}>
                  <Chair plan={p.id ?? 'none'} />
                  <h2>{p.name}</h2>
                  <p className="plan-price">
                    {p.price ? money(p.price) : 'Grátis'}
                    {p.price > 0 && <small> por mês</small>}
                  </p>
                  <dl className="plan-list">
                    {FEATURES.map(([label, value, none]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{p.id ? value(p) : none}</dd>
                      </div>
                    ))}
                  </dl>
                  {p.id ? (
                    <button className="btn btn-primary" disabled={on} onClick={() => setPlan(p.id)}>
                      {on ? 'Plano ativo' : 'Ativar'}
                      <span className="sr-only"> {p.name}</span>
                    </button>
                  ) : plan ? (
                    <button className="btn btn-outline" onClick={() => setPlan(null)}>
                      Cancelar plano
                    </button>
                  ) : (
                    <p className="plan-now">Seu plano agora</p>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="id-after">
            <button className="btn btn-dark btn-lg" onClick={() => go('home')}>Ver jogos</button>
          </div>
        </div>
      </main>
    </>
  );
}
