import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import ErrorBoundary from '../components/ErrorBoundary';
import { webglAvailable } from '../lib/webgl';
import MiniMap from '../components/MiniMap';
import { Logo, StageTag, Steps } from '../components/Chrome';
import Matchbar from '../components/Matchbar';
import LiveTicket from '../components/LiveTicket';
import { SECTORS, SECTOR_BY_ID, seatLayout } from '../data/sectors';
import { MATCH_BY_ID, minPrice, sectorStatus } from '../data/matches';
import { money } from '../lib/format';
import { computeTotals } from '../lib/pricing';
import { usePrice } from '../lib/usePrice';
import { useExit } from '../lib/useExit';
import { useSheetRise } from '../lib/useSheetRise';
import { lastFrame } from '../three/handoff';
import { useStore } from '../store';

// three.js is downloaded only when a 3D view is needed; a new lazy() allows retrying a failed download
const loadExplorer = () => lazy(() => import('../three/StadiumCanvas').then((m) => ({ default: m.ExplorerCanvas })));

const TIER_LABEL = { lower: 'Anel inferior', box: 'Nível camarote', upper: 'Anel superior' };

function availabilityLabel(st) {
  if (st.soldOut) return 'Esgotado';
  if (st.ratio < 0.15) return 'Últimos lugares';
  if (st.ratio < 0.45) return 'Poucos lugares';
  return 'Disponível';
}

function AvailBar({ st }) {
  const pct = Math.round(st.ratio * 100);
  const tone = st.soldOut ? 'off' : st.ratio < 0.15 ? 'low' : st.ratio < 0.45 ? 'mid' : 'ok';
  return (
    <div className={`avail avail-${tone}`}>
      <div className="avail-track">
        <div className="avail-fill" style={{ width: `${Math.max(st.soldOut ? 0 : 4, pct)}%` }} />
      </div>
    </div>
  );
}

const toneOf = (st) => (st.soldOut ? 'off' : st.ratio < 0.15 ? 'low' : st.ratio < 0.45 ? 'mid' : 'ok');

function SectorList({ matchId, onPick }) {
  const sectorId = useStore((s) => s.sectorId);
  const hoveredId = useStore((s) => s.hoveredId);
  const setHovered = useStore((s) => s.setHovered);
  const { price } = usePrice();
  const [byPrice, setByPrice] = useState(false);
  // by tier, or a single list from the cheapest, with sold-out sectors last
  const rank = (s) => {
    const st = sectorStatus(matchId, s.id);
    return st.soldOut ? Infinity : st.price;
  };
  const groups = byPrice
    ? [['Do mais barato ao mais caro', [...SECTORS].sort((a, b) => rank(a) - rank(b))]]
    : ['lower', 'box', 'upper'].map((tier) => [TIER_LABEL[tier], SECTORS.filter((s) => s.tier === tier)]);
  return (
    <>
      <div className="view-switch lp-sort" role="group" aria-label="Ordenar setores">
        <button aria-pressed={!byPrice} onClick={() => setByPrice(false)}>Por nível</button>
        <button aria-pressed={byPrice} onClick={() => setByPrice(true)}>Por preço</button>
      </div>
      <div className="sector-list">
        {groups.map(([title, sectors]) => (
          <div key={title} className="sl-group">
            <h4>{title}</h4>
            {sectors.map((s) => {
              const st = sectorStatus(matchId, s.id);
              return (
                <button
                  key={s.id}
                  className={`sl-item ${sectorId === s.id ? 'is-active' : ''} ${hoveredId === s.id ? 'is-hover' : ''} ${st.soldOut ? 'is-off' : ''}`}
                  onClick={() => onPick(s.id)}
                  onMouseEnter={() => setHovered(s.id)}
                  onMouseLeave={() => setHovered(null)}
                >
                  <span className={`sl-swatch ${st.soldOut ? 'off' : s.kind === 'vip' ? 'vip' : 'std'}`} />
                  <span className="sl-name">
                    {s.name}
                    {/* only worth a line when it should change the choice */}
                    {toneOf(st) === 'ok' ? <span className="sr-only">, disponível</span> : <small className={`tone-${toneOf(st)}`}>{availabilityLabel(st)}</small>}
                  </span>
                  <span className="sl-price">{st.soldOut ? '—' : price(st.price)}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}

function FieldView({ sector, no3d }) {
  const shot = useStore((s) => s.viewShots[sector.id]);
  const setCameraMode = useStore((s) => s.setCameraMode);
  if (no3d && !shot) {
    return (
      <div className="fieldview">
        <p className="fv-off">A visão do setor depende do estádio 3D, indisponível neste dispositivo. Preço e lugares livres continuam valendo.</p>
      </div>
    );
  }
  return (
    <div className="fieldview">
      <div className="fv-frame">
        {shot ? (
          <img src={shot} alt={`Visão do gramado a partir do setor ${sector.name}`} />
        ) : (
          <div className="fv-loading">
            <span className="spinner" /> Gerando visão do setor…
          </div>
        )}
        <span className="fv-tag">Visão do setor</span>
      </div>
      {!no3d && (
        <button className="btn btn-ghost btn-block" onClick={() => setCameraMode('pov')}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="12" cy="12" r="3" fill="currentColor" /></svg>
          Ver do assento em 3D
        </button>
      )}
    </div>
  );
}

function SectorPanel({ matchId, sector, onClose, no3d, leaving }) {
  const st = sectorStatus(matchId, sector.id);
  const go = useStore((s) => s.go);
  const selectSector = useStore((s) => s.selectSector);
  const { price, note, member } = usePrice();
  // seats already chosen in this sector are shown on the ticket
  const seats = useStore((s) => s.seats);
  const ticketTypes = useStore((s) => s.ticketTypes);
  const owner = useStore((s) => s.seatsSector);
  const held = owner === sector.id ? computeTotals(st.price, seats, ticketTypes, member) : null;
  // small screens: the sheet starts short, so the stadium stays in view
  const [details, setDetails] = useState(false);
  const sheetRef = useSheetRise(details);
  const scrollRef = useRef(null);
  const fade = useRef(null);
  const shown = useRef(sector.id);
  useLayoutEffect(() => {
    if (shown.current === sector.id) return;
    shown.current = sector.id;
    scrollRef.current.scrollTop = 0; // a new sector is read from the top
    fade.current?.animate?.([{ opacity: 0.25 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
  }, [sector.id]);
  const alternatives = st.soldOut
    ? SECTORS.filter((s) => s.id !== sector.id && s.tier === sector.tier && !sectorStatus(matchId, s.id).soldOut).slice(0, 3)
    : [];

  return (
    <aside ref={sheetRef} className={`sector-panel paper ${details ? 'is-open' : ''} ${leaving ? 'is-leaving' : ''}`} inert={leaving ? '' : undefined} aria-label={`Setor ${sector.name}`}>
      <button className="icon-btn sp-close" onClick={onClose} aria-label="Fechar setor e voltar à visão geral">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
      </button>

      <div className="sp-scroll" ref={scrollRef}>
        <div className="sp-content" ref={fade}>
        <LiveTicket
          variant="sector"
          matchId={matchId}
          sectorId={sector.id}
          hint={
            <>
              {TIER_LABEL[sector.tier]}
              {sector.kind === 'vip' && <span className="tag tag-vip">VIP</span>}
              {sector.kind === 'visitor' && <span className="tag">Visitante</span>}
            </>
          }
          lines={held?.lines}
          footer={
            <div className="sp-price">
              {held?.lines.length ? (
                <div>
                  <span className="label">
                    {held.lines.length} {held.lines.length > 1 ? 'lugares marcados' : 'lugar marcado'}, {note}
                  </span>
                  <strong>{money(held.total)}</strong>
                </div>
              ) : (
                <div>
                  <span className="label">Inteira, {note}</span>
                  <strong className={st.soldOut ? 'strike' : ''}>{price(st.price)}</strong>
                  <small>Meia-entrada: {price(st.price / 2)}</small>
                </div>
              )}
              <div className="sp-avail">
                <span className="label">{availabilityLabel(st)}</span>
                <AvailBar st={st} />
                <small>
                  {st.soldOut ? 'Nenhum lugar livre' : `${st.available.toLocaleString('pt-BR')} de ${st.capacity.toLocaleString('pt-BR')} lugares`}
                </small>
              </div>
            </div>
          }
        />

        <div className="sp-view sp-more">
          <FieldView sector={sector} no3d={no3d} />
        </div>

        <p className="sp-blurb sp-more">{sector.blurb}</p>

        <dl className="sp-facts sp-more">
          <div><dt>Filas</dt><dd>{seatLayout(sector).rows.length}</dd></div>
          <div><dt>Lado</dt><dd>{sector.side}</dd></div>
        </dl>

        {st.soldOut && alternatives.length > 0 && (
          <div className="sp-alt">
            <span className="label">Setores com lugares no mesmo nível</span>
            {alternatives.map((a) => (
              <button key={a.id} className="chip" onClick={() => selectSector(a.id)}>
                {a.name} · {price(sectorStatus(matchId, a.id).price)}
              </button>
            ))}
          </div>
        )}
        </div>
      </div>

      <div className="sp-foot">
        <button className="btn btn-outline sp-toggle" onClick={() => setDetails((v) => !v)} aria-expanded={details}>
          {details ? 'Recolher' : 'Vista e detalhes'}
        </button>
        {st.soldOut ? (
          <button className="btn btn-primary btn-block" disabled>
            Setor esgotado
          </button>
        ) : (
          <button className="btn btn-primary btn-block" onClick={() => go('seats')}>
            {no3d ? 'Escolher assentos' : 'Escolher meu lugar'}
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        )}
      </div>
    </aside>
  );
}

/** Price on the ticket before any seat: the sector's, or the cheapest of the match. */
function FromPrice({ matchId, sectorId }) {
  const { price, note } = usePrice();
  return (
    <p className="lt-from">
      <span>
        {sectorId ? 'Inteira' : 'A partir de'}, {note}
      </span>
      <b>{price(sectorId ? sectorStatus(matchId, sectorId).price : minPrice(matchId))}</b>
    </p>
  );
}

/** Shown in place of the 3D stadium when WebGL is unavailable or the scene fails. */
function Stage3DFallback({ matchId, onRetry }) {
  const sectorId = useStore((s) => s.sectorId);
  const selectSector = useStore((s) => s.selectSector);
  return (
    <div className="stage-fallback">
      <p className="sf-msg" role="status">
        O estádio 3D não pôde ser exibido neste dispositivo. Escolha o setor no mapa ou na lista.
      </p>
      <MiniMap matchId={matchId} selectedId={sectorId} onSelect={selectSector} showCone={!!sectorId} />
      <button className="btn btn-ghost" onClick={onRetry}>
        Tentar carregar o 3D novamente
      </button>
    </div>
  );
}

/** Follows the pointer by writing to the DOM, so moving the mouse does not re-render the page. */
function Tooltip({ matchId, stageRef }) {
  const hoveredId = useStore((s) => s.hoveredId);
  const selectedId = useStore((s) => s.sectorId);
  const { price } = usePrice();
  const ref = useRef(null);
  const pos = useRef(null);
  const place = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.visibility = pos.current ? 'visible' : 'hidden';
    if (pos.current) el.style.transform = `translate(${pos.current.x + 16}px, ${pos.current.y + 16}px)`;
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    const move = (e) => {
      const r = stage.getBoundingClientRect();
      pos.current = { x: e.clientX - r.left, y: e.clientY - r.top };
      place();
    };
    const leave = () => {
      pos.current = null;
      place();
    };
    stage.addEventListener('pointermove', move);
    stage.addEventListener('pointerdown', move);
    stage.addEventListener('pointerleave', leave);
    return () => {
      stage.removeEventListener('pointermove', move);
      stage.removeEventListener('pointerdown', move);
      stage.removeEventListener('pointerleave', leave);
    };
  }, [stageRef, place]);

  useLayoutEffect(place);

  if (!hoveredId || hoveredId === selectedId) return null;
  const s = SECTOR_BY_ID[hoveredId];
  const st = sectorStatus(matchId, s.id);
  return (
    <div className="tooltip" ref={ref}>
      <strong>{s.name}</strong>
      <span>
        {st.soldOut ? 'Esgotado' : `${price(st.price)} · ${availabilityLabel(st).toLowerCase()}`}
      </span>
    </div>
  );
}

function Legend() {
  return (
    <div className="legend" aria-label="Legenda">
      <span><i className="sw std" />Disponível</span>
      <span><i className="sw vip" />VIP</span>
      <span><i className="sw sel" />Selecionado</span>
      <span><i className="sw off" />Esgotado</span>
    </div>
  );
}

function Controls() {
  const overview = useStore((s) => s.overview);
  const zoom = useStore((s) => s.zoom);
  const roof = useStore((s) => s.roof);
  const toggleRoof = useStore((s) => s.toggleRoof);
  const cameraMode = useStore((s) => s.cameraMode);
  return (
    <div className="controls" role="toolbar" aria-label="Controles da câmera">
      <button onClick={overview} className={cameraMode === 'overview' ? 'is-on' : ''} title="Visão geral" aria-label="Visão geral">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="6" fill="none" stroke="currentColor" strokeWidth="2" /><rect x="8" y="9.5" width="8" height="5" rx="1" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>

      </button>
      <button onClick={() => zoom(-1)} title="Afastar" aria-label="Afastar">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
      </button>
      <button onClick={() => zoom(1)} title="Aproximar" aria-label="Aproximar">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
      </button>
      <button onClick={toggleRoof} className={roof ? 'is-on' : ''} title="Mostrar ou ocultar cobertura" aria-label="Cobertura" aria-pressed={roof}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11c3-4 15-4 18 0M5 11v7M19 11v7M9 18h6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>

      </button>
    </div>
  );
}

function PovBar({ sector, matchId }) {
  const setCameraMode = useStore((s) => s.setCameraMode);
  const zoom = useStore((s) => s.zoom);
  const go = useStore((s) => s.go);
  const st = sectorStatus(matchId, sector.id);
  return (
    <div className="povbar">
      <div className="pov-info">
        <span className="sp-kicker">Você está vendo do setor</span>
        <strong>{sector.name}</strong>
        <small>Arraste para olhar ao redor</small>
      </div>
      <div className="pov-actions">
        <button className="icon-btn" onClick={() => zoom(-1)} aria-label="Ampliar campo de visão">−</button>
        <button className="icon-btn" onClick={() => zoom(1)} aria-label="Reduzir campo de visão">+</button>
        <button className="btn btn-ghost" onClick={() => setCameraMode('sector')}>Sair da visão</button>
        {!st.soldOut && (
          <button className="btn btn-primary" onClick={() => go('seats')}>
            Escolher assentos
          </button>
        )}
      </div>
    </div>
  );
}

export default function StadiumPage() {
  const matchId = useStore((s) => s.matchId);
  const sectorId = useStore((s) => s.sectorId);
  const cameraMode = useStore((s) => s.cameraMode);
  const selectSector = useStore((s) => s.selectSector);
  const go = useStore((s) => s.go);
  const match = MATCH_BY_ID[matchId];
  const sector = sectorId ? SECTOR_BY_ID[sectorId] : null;
  // the panel keeps its sector for the moment it takes to leave
  const [panel, panelLeaving] = useExit(sector, 180);
  const [listOpen, setListOpen] = useState(false);
  const [hint, setHint] = useState(true);
  const [ready, setReady] = useState(false);
  const [snapshot] = useState(lastFrame);
  const onDrawn = useCallback(() => setReady(true), []);
  const [no3d, setNo3d] = useState(() => !webglAvailable());
  const stageRef = useRef();
  const lose3d = useCallback(() => {
    if (useStore.getState().cameraMode === 'pov') useStore.getState().setCameraMode('sector');
    setNo3d(true);
  }, []);
  const [Explorer, setExplorer] = useState(loadExplorer);
  const retry3d = useCallback(() => {
    setExplorer(loadExplorer());
    useStore.getState().setCameraMode(useStore.getState().sectorId ? 'sector' : 'overview');
    setNo3d(false);
  }, []);

  useEffect(() => {
    // the veil goes with the first frames; this is only for when none come
    const t = setTimeout(() => setReady(true), 4000);
    const h = setTimeout(() => setHint(false), 7000);
    const onKey = (e) => {
      if (e.key === 'Escape') {
        const st = useStore.getState();
        if (st.pendingSwitch) return; // Esc answers the question on screen
        if (st.cameraMode === 'pov') st.setCameraMode('sector');
        else if (st.sectorId) st.selectSector(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      clearTimeout(h);
      window.removeEventListener('keydown', onKey);
      document.body.style.cursor = '';
    };
  }, []);

  const pick = (id) => {
    selectSector(id);
    setListOpen(false);
    setHint(false);
  };

  const pov = cameraMode === 'pov' && sector;

  // tells the camera how much of the screen the panels cover, so the stadium is framed in the rest
  const rootRef = useRef(null);
  const hasSector = !!sector;
  useLayoutEffect(() => {
    if (pov) return undefined;
    const root = rootRef.current;
    const get = (name) => root.querySelector(`:scope > .${name}`);
    const measure = () => {
      const top = get('topbar').offsetHeight;
      const list = get('list-panel');
      const panel = root.querySelector(':scope > .sector-panel:not(.is-leaving)');
      const dock = get('bottom-dock');
      let next;
      if (window.innerWidth <= 860) {
        if (panel?.classList.contains('is-open')) return; // an expanded sheet does not move the camera
        const sheet = panel || (list.classList.contains('is-open') ? list : null);
        next = { top, right: 0, left: 0, bottom: sheet ? sheet.offsetHeight : dock.offsetHeight };
      } else {
        // with a sector open the list is only a passing overlay
        next = { top, right: panel?.offsetWidth ?? 0, left: panel ? 0 : list.offsetWidth, bottom: dock.offsetHeight + 14 };
      }
      const now = useStore.getState().stageInsets;
      if (!now || Object.keys(next).some((k) => Math.abs(now[k] - next[k]) > 6)) useStore.setState({ stageInsets: next });
    };
    measure();
    const observer = new ResizeObserver(measure);
    [get('sector-panel'), get('bottom-dock'), get('list-panel')].forEach((el) => el && observer.observe(el));
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [pov, hasSector, sectorId, listOpen]);

  return (
    <div ref={rootRef} className={`explorer ${pov ? 'is-pov' : ''} ${sector ? 'has-sector' : ''}`}>
      <div
        className="stage"
        ref={stageRef}
        onPointerDown={() => setHint(false)}
      >
        {no3d ? (
          <Stage3DFallback matchId={matchId} onRetry={retry3d} />
        ) : (
          <ErrorBoundary fallback={null} onError={lose3d}>
            <Suspense
              fallback={
                <div className="stage-loading" role="status">
                  <span className="spinner" /> Carregando estádio 3D…
                </div>
              }
            >
              <Explorer matchId={matchId} onContextLost={lose3d} onDrawn={onDrawn} />
            </Suspense>
          </ErrorBoundary>
        )}
        {!pov && !no3d && <Tooltip matchId={matchId} stageRef={stageRef} />}
        <div
          className={`stage-veil ${ready || no3d ? 'is-gone' : ''} ${snapshot ? 'is-shot' : ''}`}
          style={snapshot ? { backgroundImage: `url(${snapshot})` } : undefined}
        />
      </div>

      <h1 className="sr-only">Escolha o setor no estádio</h1>

      <div className="topbar">
        <div className="tb-left">
          <button className="icon-btn" onClick={() => go('home')} aria-label="Voltar para a página inicial">
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <Logo onClick={() => go('home')} />
        </div>
        <Matchbar match={match} />
        <Steps current={0} />
        <StageTag step={1} name={sector ? 'Setor' : 'Estádio'} />
      </div>

      {!pov && (
        <div id="sector-list-panel" className={`list-panel ${listOpen ? 'is-open' : ''}`}>
          <LiveTicket variant="stub" matchId={matchId} sectorId={sectorId} footer={<FromPrice matchId={matchId} sectorId={sectorId} />} />
          <div className="lp-head">
            <h3>Setores</h3>
            <span className="lp-sub">Clique no estádio ou na lista. Preços com taxa, fictícios.</span>
          </div>
          <SectorList matchId={matchId} onPick={pick} />
        </div>
      )}

      {!pov && (
        <button className="list-toggle btn btn-ghost" onClick={() => setListOpen((v) => !v)} aria-expanded={listOpen} aria-controls="sector-list-panel">
          {listOpen ? 'Fechar lista' : 'Lista de setores'}
        </button>
      )}
      {panel && !pov && <SectorPanel matchId={matchId} sector={panel} leaving={panelLeaving} onClose={() => selectSector(null)} no3d={no3d} />}
      {pov && <PovBar sector={sector} matchId={matchId} />}

      {!pov && (
        <div className="bottom-dock">
          <div className="dock-ticket">
            <LiveTicket variant="stub" matchId={matchId} sectorId={sectorId} footer={<FromPrice matchId={matchId} sectorId={sectorId} />} />
          </div>
          <button className="list-toggle btn btn-ghost" onClick={() => setListOpen((v) => !v)} aria-expanded={listOpen} aria-controls="sector-list-panel">
            {listOpen ? 'Fechar lista' : 'Lista de setores'}
          </button>
          <Legend />
          {!no3d && <Controls />}
        </div>
      )}

      {hint && !sector && !no3d && (
        <div className="hint">
          <span><kbd>Arraste</kbd> para girar</span>
          <span><kbd>Role</kbd> para aproximar</span>
          <span><kbd>Clique</kbd> em um setor</span>
        </div>
      )}
    </div>
  );
}
