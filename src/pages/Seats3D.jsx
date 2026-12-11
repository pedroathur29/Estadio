import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import ErrorBoundary from '../components/ErrorBoundary';
import Matchbar from '../components/Matchbar';
import { Logo, StageTag, Steps } from '../components/Chrome';
import { ContinueButton, OrderTotals, Quantity, ViewSwitch } from '../components/SeatOrder';
import LiveTicket, { TicketCut } from '../components/LiveTicket';
import { MATCH_BY_ID } from '../data/matches';
import { seatInfo, useSeatPlan } from '../lib/useSeatPlan';
import { useSheetRise } from '../lib/useSheetRise';
import { lastFrame } from '../three/handoff';
import { money } from '../lib/format';
import { useStore } from '../store';

const loadCanvas = () => lazy(() => import('../three/StadiumCanvas').then((m) => ({ default: m.ExplorerCanvas })));

/** Name, state and price of the seat under the pointer. */
function SeatTooltip({ plan, stageRef }) {
  const key = useStore((s) => s.hoverSeat);
  const ref = useRef(null);
  const pos = useRef({ x: 0, y: 0 });
  const place = () => {
    if (ref.current) ref.current.style.transform = `translate(${pos.current.x + 16}px, ${pos.current.y + 16}px)`;
  };
  useEffect(() => {
    const stage = stageRef.current;
    const move = (e) => {
      const r = stage.getBoundingClientRect();
      pos.current = { x: e.clientX - r.left, y: e.clientY - r.top };
      place();
    };
    stage.addEventListener('pointermove', move);
    return () => stage.removeEventListener('pointermove', move);
  }, [stageRef]);
  useLayoutEffect(place);

  if (!key) return null;
  const [r, i] = key.split('-').map(Number);
  const state = plan.mine.has(key)
    ? 'Já é seu'
    : plan.taken.has(key)
      ? 'Ocupado'
      : plan.seats.some((s) => s.key === key)
        ? 'Escolhido. Clique para soltar'
        : `Livre, ${money(plan.unit)}`;
  return (
    <div className="tooltip" ref={ref}>
      <strong>{seatInfo(r, i).label}</strong>
      <span>{state}</span>
    </div>
  );
}

export default function Seats3D({ onFail }) {
  const plan = useSeatPlan();
  const { matchId, sector, blocks, block, blockSize, showBlock, freeInBlock, seats } = plan;
  const cameraMode = useStore((s) => s.cameraMode);
  const povSeat = useStore((s) => s.povSeat);
  const go = useStore((s) => s.go);
  const zoom = useStore((s) => s.zoom);
  const reframe = useStore((s) => s.reframe);
  const viewFromSeat = useStore((s) => s.viewFromSeat);
  const leaveSeatView = useStore((s) => s.leaveSeatView);
  const [Canvas] = useState(loadCanvas);
  const [ready, setReady] = useState(false);
  const [snapshot] = useState(lastFrame);
  const onDrawn = useCallback(() => setReady(true), []);
  const stageRef = useRef();
  const dockRef = useRef(null);
  const sheetRef = useRef(null);
  // small screens: the order sheet starts folded, so the seats get most of the screen
  const [details, setDetails] = useState(false);
  useSheetRise(details, sheetRef);
  const pov = cameraMode === 'pov' && povSeat;

  // hand the camera over to seat picking, and give it back when leaving
  useLayoutEffect(() => {
    useStore.setState({ cameraMode: 'seats', povSeat: null });
    return () => {
      useStore.setState({ cameraMode: useStore.getState().sectorId ? 'sector' : 'overview', povSeat: null });
      document.body.style.cursor = '';
    };
  }, []);

  // tells the camera which block to frame
  useLayoutEffect(() => {
    useStore.setState({ seatBlock: block * blockSize, seatBlockSize: blockSize });
  }, [block, blockSize]);

  // measures what the panels cover, for the camera to fit the seats in what is left
  useLayoutEffect(() => {
    const dock = dockRef.current;
    const sheet = sheetRef.current;
    if (!dock || !sheet) return undefined;
    const measure = () => {
      if (window.innerWidth > 860) {
        useStore.setState({ seatInsets: null });
        return;
      }
      if (sheet.classList.contains('is-open')) return; // an open sheet does not move the camera
      const top = Math.round(dock.offsetTop + dock.offsetHeight);
      const bottom = Math.round(sheet.offsetHeight);
      const now = useStore.getState().seatInsets;
      // a line of feedback coming or going is not worth moving the camera
      if (!now || Math.abs(now.top - top) > 4 || Math.abs(now.bottom - bottom) > 72) useStore.setState({ seatInsets: { top, bottom } });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(dock);
    observer.observe(sheet);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [pov]);

  useEffect(() => {
    // the veil goes with the first frames; this is only for when none come
    const t = setTimeout(() => setReady(true), 4000);
    const onKey = (e) => {
      if (e.key === 'Escape' && useStore.getState().cameraMode === 'pov') leaveSeatView();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [leaveSeatView]);

  const povLabel = pov && seatInfo(...povSeat.split('-').map(Number)).label;
  const chosenIn = (b) => seats.some((s) => plan.blockOf(s.key) === b);
  const legend = (
    <div className="legend" aria-label="Legenda">
      <span><i className={`sw ${sector.kind === 'vip' ? 'vip' : 'std'}`} />Livre</span>
      <span><i className="sw busy" />Ocupado</span>
      <span><i className="sw sel" />Seu lugar</span>
      {plan.mine.size > 0 && <span><i className="sw mine" />Já é seu</span>}
    </div>
  );

  return (
    <main className={`explorer picker ${pov ? 'is-pov' : ''}`}>
      <div className="stage" ref={stageRef}>
        <ErrorBoundary fallback={null} onError={onFail}>
          <Suspense
            fallback={
              <div className="stage-loading" role="status">
                <span className="spinner" /> Carregando estádio 3D…
              </div>
            }
          >
            <Canvas matchId={matchId} picking={sector.id} onContextLost={onFail} onDrawn={onDrawn} />
          </Suspense>
        </ErrorBoundary>
        {!pov && <SeatTooltip plan={plan} stageRef={stageRef} />}
        <div
          className={`stage-veil ${ready ? 'is-gone' : ''} ${snapshot ? 'is-shot' : ''}`}
          style={snapshot ? { backgroundImage: `url(${snapshot})` } : undefined}
        />
      </div>

      <div className="topbar">
        <div className="tb-left">
          <button className="icon-btn" onClick={() => go('stadium')} aria-label="Voltar ao estádio e aos setores">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <Logo onClick={() => go('home')} />
        </div>
        <Matchbar match={MATCH_BY_ID[matchId]} />
        <Steps current={1} />
        <StageTag step={2} name="Assentos" />
      </div>

      {pov ? (
        <div className="povbar">
          <div className="pov-info">
            <span className="sp-kicker">Esta é a vista do seu lugar</span>
            <strong>{povLabel}</strong>
            <small>{sector.name}. Arraste para olhar ao redor.</small>
          </div>
          <div className="pov-actions">
            <button className="icon-btn" onClick={() => zoom(-1)} aria-label="Ampliar campo de visão">−</button>
            <button className="icon-btn" onClick={() => zoom(1)} aria-label="Reduzir campo de visão">+</button>
            <button className="btn btn-primary" onClick={leaveSeatView}>Voltar aos lugares</button>
          </div>
        </div>
      ) : (
        <>
          <aside ref={sheetRef} className={`pick-panel paper ${details ? 'is-open' : ''}`} aria-label="Seu pedido">
            <div className="pick-head">
              <ViewSwitch />
            </div>
            <div className="pick-body">
              <LiveTicket
                variant="seats"
                as="h1"
                matchId={matchId}
                sectorId={sector.id}
                qty={plan.qty}
                lines={plan.totals.lines}
                member={plan.member}
                onType={plan.setTicketType}
                onRemove={plan.toggleSeat}
                onView={(key) => {
                  setDetails(false); // back from the view, the stadium has the screen again
                  viewFromSeat(key);
                }}
              >
                <div className="pick-controls">
                  <div className="pick-qty">
                    <Quantity plan={plan} />
                    <button className="btn btn-ghost pick-more-toggle" aria-expanded={details} aria-controls="pick-more" onClick={() => setDetails((v) => !v)}>
                      {details ? 'Recolher' : seats.length ? 'Lugares e meia' : 'Mais opções'}
                    </button>
                  </div>
                  <p className="seat-notice" role="status">{plan.notice}</p>
                  <div className="pick-more" id="pick-more">
                    {legend}
                    <button className="btn btn-ghost btn-block" onClick={plan.suggest}>
                      Sugerir melhores lugares
                    </button>
                  </div>
                </div>
              </LiveTicket>
            </div>
            <TicketCut />
            <div className="pick-foot">
              <OrderTotals totals={plan.totals} member={plan.member} />
              <ContinueButton plan={plan} />
            </div>
          </aside>

          <div className="pick-dock" ref={dockRef}>
            {blocks > 1 && (
              <div className="pick-blocks" role="group" aria-label="Blocos do setor">
                {Array.from({ length: blocks }, (_, b) => (
                  <button key={b} aria-pressed={block === b} onClick={() => showBlock(b)}>
                    Bloco {b + 1}
                    <small>{freeInBlock(b)} livres</small>
                    {chosenIn(b) && <i className="dot" aria-label="tem lugar escolhido" />}
                  </button>
                ))}
              </div>
            )}
            {blocks > 1 && (
              <div className="block-step" role="group" aria-label="Blocos do setor">
                <button onClick={() => showBlock(block - 1)} disabled={block === 0} aria-label="Bloco anterior">
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
                <select value={block} onChange={(e) => showBlock(Number(e.target.value))} aria-label="Escolher bloco">
                  {Array.from({ length: blocks }, (_, b) => (
                    <option key={b} value={b}>
                      Bloco {b + 1} de {blocks} · {freeInBlock(b)} {freeInBlock(b) === 1 ? 'livre' : 'livres'}{chosenIn(b) ? ' · seu' : ''}
                    </option>
                  ))}
                </select>
                <button onClick={() => showBlock(block + 1)} disabled={block === blocks - 1} aria-label="Próximo bloco">
                  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
              </div>
            )}
            <div className="pick-tools">
              {legend}
              <div className="controls" role="toolbar" aria-label="Controles da câmera">
                <button onClick={reframe}>Centralizar</button>
                <button onClick={() => zoom(-1)} aria-label="Afastar">−</button>
                <button onClick={() => zoom(1)} aria-label="Aproximar">+</button>
              </div>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
