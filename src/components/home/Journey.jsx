// From the poster to the seat. With a capable device one stadium stays behind both and the camera
// follows the scroll; otherwise each step is shown with a still picture taken from the same stadium.
import { useCallback, useEffect, useRef, useState } from 'react';
import HeroStage from '../HeroStage';
import Poster from './Poster';
import { FEATURED, sectorStatus, totalCapacity } from '../../data/matches';
import { SECTORS, SECTOR_BY_ID } from '../../data/sectors';
import { prefersReducedMotion, scrollBehavior } from '../../lib/motion';
import { usePrice } from '../../lib/usePrice';
import { webglAccelerated } from '../../lib/webgl';
import { useStore } from '../../store';

/** The sector the story walks into. */
export const SHOWN_SECTOR = 'leste-inf';

const picture = (name) => `${import.meta.env.BASE_URL}place/${name}.jpg`;

/** Writes where the scroll is (0 poster, 1 to 3 the steps) for the camera, without re-rendering. */
function useScrollStory(live, rootRef) {
  const story = useRef({ p: 0, shown: 0, extra: 0, stageY: 0, stageH: 1 });
  const [step, setStep] = useState(0);

  useEffect(() => {
    const root = rootRef.current;
    if (!live || !root) return undefined;
    let marks = [0];
    const read = () => {
      const t = -root.getBoundingClientRect().top;
      let p = marks.length - 1;
      for (let i = 1; i < marks.length; i++) {
        if (t < marks[i]) {
          // each step holds still for a while before the camera moves on
          const f = (t - marks[i - 1]) / (marks[i] - marks[i - 1] || 1);
          p = i - 1 + Math.min(1, Math.max(0, (f - 0.15) / 0.7));
          break;
        }
      }
      story.current.p = Math.max(0, p);
      setStep(Math.round(story.current.p));
    };
    const measure = () => {
      const top = root.getBoundingClientRect().top;
      marks = [0, ...[...root.querySelectorAll('.lugar-step')].map((el) => el.getBoundingClientRect().top - top)];
      const stage = root.querySelector('.cartaz-stage').getBoundingClientRect();
      Object.assign(story.current, { stageY: stage.top - top + stage.height / 2, stageH: stage.height, extra: 40 });
      read();
    };
    measure();
    const observer = window.ResizeObserver ? new ResizeObserver(measure) : null;
    observer?.observe(root);
    window.addEventListener('scroll', read, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', read);
    };
  }, [live, rootRef]);

  // the colours of the highlighted sector take a few frames to arrive
  useEffect(() => {
    story.current.extra = 40;
  }, [step]);

  return [story, step];
}

export default function Journey() {
  const openMatch = useStore((s) => s.openMatch);
  const { price, note } = usePrice();
  const [live, setLive] = useState(() => !prefersReducedMotion() && webglAccelerated());
  const rootRef = useRef(null);
  const [story, step] = useScrollStory(live, rootRef);
  const tooSlow = useCallback(() => setLive(false), []);
  const sector = SECTOR_BY_ID[SHOWN_SECTOR];
  const status = sectorStatus(FEATURED.id, SHOWN_SECTOR);

  const steps = [
    {
      id: 'estadio-inteiro',
      title: 'O estádio',
      text: `${totalCapacity().toLocaleString('pt-BR')} lugares cobertos em ${SECTORS.length} setores, em volta de um só gramado.`,
      alt: 'O estádio inteiro visto do alto',
    },
    {
      id: 'setor',
      title: 'O setor',
      text: `${sector.name}, de frente para as câmeras de TV. No clássico, ${price(status.price)}, ${note}.`,
      alt: `O setor ${sector.name} destacado nas arquibancadas`,
    },
    {
      id: 'assento',
      title: 'O assento',
      text: 'Antes de comprar, você vê o campo da altura da sua cadeira.',
      alt: `O campo visto de um assento do setor ${sector.name}`,
      action: true,
    },
  ];

  return (
    <div ref={rootRef} className={`journey night ${live ? 'is-live' : ''}`}>
      {live && (
        <div className="journey-layer" aria-hidden="true">
          <div className="journey-pin">
            <HeroStage matchId={FEATURED.id} story={story} highlight={step === 2 ? SHOWN_SECTOR : null} onSlow={tooSlow} />
          </div>
        </div>
      )}
      <Poster live={live} />

      <section id="estadio" className="lugar" aria-labelledby="lugar-titulo">
        <div className="wrap lugar-head">
          <h2 id="lugar-titulo">Do cartaz ao seu lugar</h2>
          <button className="link" onClick={() => document.getElementById('mapa')?.scrollIntoView({ behavior: scrollBehavior() })}>
            Pular para o mapa
          </button>
        </div>
        <ol className="wrap lugar-steps">
          {steps.map((s, i) => (
            <li className="lugar-step" key={s.id}>
              <div className="lugar-card">
                {!live && <img src={picture(s.id)} alt={s.alt} width="960" height="640" loading="lazy" />}
                <div className="lugar-text">
                  <span className="lugar-n" aria-hidden="true">{i + 1}</span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                  {s.action && (
                    <button className="btn btn-primary" onClick={() => openMatch(FEATURED.id, SHOWN_SECTOR)}>
                      Abrir este setor
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
