import { Suspense, lazy, useEffect, useLayoutEffect, useRef } from 'react';
import Home from './pages/Home';
import { Footer } from './components/Chrome';
import { Wipe } from './components/Identity';
import { useGlide } from './lib/useGlide';
import { useSpeed } from './lib/useSpeed';
import './identity.css';
import SwitchGuard from './components/SwitchGuard';
import { MATCH_BY_ID, TEAMS } from './data/matches';
import { webglAvailable } from './lib/webgl';
import { useStore } from './store';

// the home is what almost every visit starts with; the other screens are downloaded when they are
// needed (and fetched in the background once the home has settled, so moving on is still instant)
const screens = {
  match: () => import('./pages/MatchPage'),
  stadium: () => import('./pages/StadiumPage'),
  seats: () => import('./pages/SeatsPage'),
  summary: () => import('./pages/SummaryPage'),
  confirm: () => import('./pages/ConfirmPage'),
  tickets: () => import('./pages/TicketsPage'),
  guide: () => import('./pages/GuidePage'),
  plans: () => import('./pages/PlansPage'),
};
const PAGES = { home: Home, ...Object.fromEntries(Object.entries(screens).map(([name, load]) => [name, lazy(load)])) };

/** Fetches the other screens when the browser has nothing else to do, a few seconds after the load. */
function useWarmScreens() {
  useEffect(() => {
    let timer;
    const warm = () => Object.values(screens).forEach((load) => load().catch(() => {}));
    const start = () => {
      timer = setTimeout(() => (window.requestIdleCallback ? window.requestIdleCallback(warm) : warm()), 3000);
    };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => {
      window.removeEventListener('load', start);
      clearTimeout(timer);
    };
  }, []);
}

// what leans with the speed of the scroll, and what leans towards the pointer
const FEEL = { lean: '.matches, .member ul, .tapes', tilt: '.member li, .arrival, .plan-card' };

const TITLES = {
  home: 'Ingressos',
  stadium: 'Escolha o setor',
  seats: 'Escolha os assentos',
  summary: 'Resumo do pedido',
  confirm: 'Pedido confirmado',
  tickets: 'Meus ingressos',
  guide: 'Dia de jogo',
  plans: 'Sócio',
};

export default function App() {
  const view = useStore((s) => s.view);
  const pageId = useStore((s) => s.pageId);
  const sectorId = useStore((s) => s.sectorId);
  const seats = useStore((s) => s.seats);
  const qty = useStore((s) => s.qty);
  const order = useStore((s) => s.order);
  const redirect = useStore((s) => s.redirect);
  const seatView = useStore((s) => s.seatView);

  // guard against reaching a step without its prerequisites
  let current = view;
  if (view === 'summary' && seats.length !== qty) current = 'seats';
  // no sector yet, or going back after the order was placed
  if ((view === 'seats' || view === 'summary') && (!sectorId || order)) current = 'stadium';
  if (view === 'confirm' && !order) current = 'home';
  if (view === 'match' && !MATCH_BY_ID[pageId]) current = 'home';

  useEffect(() => {
    if (current !== view) redirect(current);
  }, [current, view, redirect]);

  // start every screen at the top, after the new screen is in the DOM (the store's scroll runs
  // before React renders, so the browser could still restore/keep the previous position)
  const screen = current === 'match' ? `match/${pageId}` : current;
  const shown = useRef(screen);
  // the 3D screens take the whole window: no page scroll and no footer
  const immersive = current === 'stadium' || (current === 'seats' && seatView === '3d' && webglAvailable());
  useLayoutEffect(() => {
    document.body.classList.toggle('no-scroll', immersive);
  }, [immersive]);
  useGlide(!immersive);
  useWarmScreens();
  useSpeed(FEEL);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    const match = current === 'match' && MATCH_BY_ID[pageId];
    const title = match ? `${TEAMS[match.home].name} × ${TEAMS[match.away].name}` : TITLES[current];
    document.title = `${title} · Arena Pass`;
    // after a screen change (not on first load), move keyboard and screen readers to its heading
    if (shown.current === screen) return;
    shown.current = screen;
    // a screen that is still being downloaded has no heading yet: look again for a moment
    let tries = 0;
    let frame = 0;
    const focusHeading = () => {
      const heading = document.querySelector('.app h1');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      } else if (tries++ < 120) frame = requestAnimationFrame(focusHeading);
    };
    focusHeading();
    return () => cancelAnimationFrame(frame);
  }, [screen, current, pageId]);

  const Page = PAGES[current];
  return (
    <>
      <div className="app" data-view={current} key={screen}>
        <Suspense fallback={<main aria-busy="true" />}>
          <Page />
        </Suspense>
        {!immersive && <Footer />}
        <SwitchGuard />
      </div>
      <Wipe screen={screen} quiet={immersive} />
    </>
  );
}
