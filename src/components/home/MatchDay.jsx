import { GATES_OPEN_MS } from '../../data/content';
import { FEATURED } from '../../data/matches';
import { fmtTime } from '../../lib/format';
import { scrollBehavior } from '../../lib/motion';
import { useReveal } from '../../lib/useReveal';
import { useStore } from '../../store';

const kickoff = FEATURED.date.getTime();

// `section` is the id of the block of the match-day guide each stop opens
const STOPS = [
  { section: 'chegar', at: kickoff - 3 * 3600000, title: 'Chegar', text: 'O estacionamento norte abre. Trem, ônibus e bicicletário também levam à Arena.', link: 'Como chegar' },
  { section: 'portoes', at: kickoff - GATES_OPEN_MS, title: 'Portões abertos', text: 'O portão certo depende do lado do seu setor.', link: 'Portões e horários' },
  { section: 'levar', at: kickoff, title: 'Bola rolando', text: 'Entre sem parar na revista: veja antes o que pode levar.', link: 'O que pode levar' },
];

export default function MatchDay() {
  const go = useStore((s) => s.go);
  const ref = useReveal();
  const open = (section) => {
    go('guide');
    setTimeout(() => document.getElementById(section)?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }), 60);
  };
  return (
    <section id="dia" className="section dia night">
      <div className="wrap">
        <div className="section-head">
          <h2>Antes de sair de casa</h2>
          <p>Os horários do clássico, na ordem em que acontecem.</p>
        </div>
        <ol className="linha" ref={ref}>
          {STOPS.map((s) => (
            <li key={s.section}>
              <time dateTime={new Date(s.at).toISOString()}>{fmtTime(new Date(s.at))}</time>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
              <button className="link" onClick={() => open(s.section)}>{s.link}</button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
