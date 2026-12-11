import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { FEATURED, MATCH_BY_ID, sectorStatus } from './data/matches';
import { SECTOR_BY_ID } from './data/sectors';
import { parseUrl, replaceUrl, syncHistory } from './lib/history';
import { withTicket } from './lib/transition';

// 'instant' ignores the CSS `scroll-behavior: smooth`, so a new screen starts at the top at once
const scrollTop = () => window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

/** Identifies a selection: a seat message is only shown while it stays the same. */
export const selectionSig = (s) => `${s.matchId}|${s.sectorId}|${s.seats.map((x) => x.key).join()}`;

/** Sector the chosen seats belong to, which may not be the one open on screen. */
const seatsOwner = (s) => (s.seats.length ? s.seatsSector || s.sectorId : null);

/** As many tickets as asked, within what the sector can still sell (at most 6). */
const clampQty = (matchId, sectorId, qty) => Math.max(1, Math.min(qty, 6, sectorStatus(matchId, sectorId).available));

/**
 * Where step `i` of the purchase (0 sector, 1 seats, 2 summary) can lead right now, or null when
 * its previous steps are not complete.
 */
export function stepTarget(s, i) {
  if (s.view === 'confirm') return null;
  if (i === 0) return { view: 'stadium' };
  const sectorId = s.sectorId || seatsOwner(s);
  if (!sectorId || sectorStatus(s.matchId, sectorId).soldOut) return null;
  if (i === 1) return { view: 'seats', sectorId };
  const complete = s.seats.length === s.qty && seatsOwner(s) === sectorId;
  return i === 2 && complete ? { view: 'summary', sectorId } : null;
}

const createStore = (set, get) => ({
  // navigation: home | match | stadium | seats | summary | confirm | tickets | guide | plans
  ...parseUrl(),
  matchId: FEATURED.id,

  // stadium explorer
  sectorId: null,
  hoveredId: null,
  cameraMode: 'overview', // overview | sector | pov
  roof: true,
  viewShots: {}, // sectorId -> dataURL of the field view

  // seat picking
  seatView: '3d', // 3d | map
  seatBlock: null, // first seat position of the block on screen (null: the middle one)
  seatBlockSize: 20,
  hoverSeat: null,
  povSeat: null, // seat key whose view is being shown
  seatInsets: null, // small screens: pixels the panels cover above and below the 3D seats
  stageInsets: null, // stadium screen: pixels the panels cover on each side
  seatMessage: null, // { text, sig }: feedback about the last seat tapped
  captureId: null,
  resetTick: 0,
  zoomTick: { n: 0, dir: 0 },

  // purchase
  qty: 2,
  seats: [], // { key, row, col, label }
  ticketTypes: {}, // key -> 'inteira' | 'meia'
  seatsSector: null, // sector the chosen seats belong to
  pendingSwitch: null, // { kind, matchId, sectorId } waiting for the buyer to give up the seats
  payment: 'pix',
  order: null,

  go(view, pageId = null) {
    // heading to the seat map on purpose starts a new purchase
    withTicket({ view, seatView: get().seatView }, () => {
      set(view === 'seats' ? { view, pageId, order: null, pendingSwitch: null } : { view, pageId, pendingSwitch: null });
      scrollTop();
    });
  },
  goStep(i) {
    const target = stepTarget(get(), i);
    if (!target) return;
    if (target.sectorId && target.sectorId !== get().sectorId) get().selectSector(target.sectorId);
    get().go(target.view);
  },
  confirmSwitch() {
    const next = get().pendingSwitch;
    if (!next) return;
    set({ pendingSwitch: null, seats: [], ticketTypes: {}, seatsSector: null });
    if (next.kind === 'match') get().openMatch(next.matchId, next.sectorId);
    else if (next.kind === 'buy') get().buySector(next.matchId, next.sectorId);
    else get().selectSector(next.sectorId);
  },
  cancelSwitch() {
    set({ pendingSwitch: null });
  },
  redirect(view) {
    replaceUrl(view);
    set({ view, pageId: null });
  },
  /** The stadium of one match, with `sectorId` already open when given. */
  openMatch(matchId, sectorId = null) {
    const held = seatsOwner(get());
    if (held && matchId !== get().matchId) {
      set({ pendingSwitch: { kind: 'match', matchId, sectorId } });
      return;
    }
    if (held) {
      // same match: the chosen seats stay, and their sector is shown again
      set({ view: 'stadium', pageId: null, sectorId: held, cameraMode: 'sector', captureId: get().viewShots[held] ? null : held });
    } else {
      set({ matchId, view: 'stadium', pageId: null, sectorId: null, cameraMode: 'overview', seats: [], ticketTypes: {}, qty: 2, resetTick: get().resetTick + 1 });
    }
    if (sectorId) get().selectSector(sectorId);
    scrollTop();
  },
  /** Straight to the seat map of one sector, without going through the 3D stadium. */
  buySector(matchId, sectorId) {
    const held = seatsOwner(get());
    if (held && (matchId !== get().matchId || sectorId !== held)) {
      set({ pendingSwitch: { kind: 'buy', matchId, sectorId } });
      return;
    }
    if (held) {
      set({ sectorId, view: 'seats', pageId: null, order: null, cameraMode: 'sector', captureId: get().viewShots[sectorId] ? null : sectorId });
      scrollTop();
      return;
    }
    const qty = clampQty(matchId, sectorId, 2);
    set({
      matchId,
      sectorId,
      qty,
      view: 'seats',
      pageId: null,
      seats: [],
      ticketTypes: {},
      order: null,
      cameraMode: 'sector',
      captureId: get().viewShots[sectorId] ? null : sectorId,
      seatBlock: null,
      povSeat: null,
    });
    scrollTop();
  },
  selectSector(sectorId) {
    if (!sectorId) {
      set({ sectorId: null, cameraMode: 'overview', resetTick: get().resetTick + 1 });
      return;
    }
    const held = seatsOwner(get());
    if (held && sectorId !== held) {
      set({ pendingSwitch: { kind: 'sector', sectorId } });
      return;
    }
    const changed = sectorId !== get().sectorId;
    set({
      sectorId,
      cameraMode: 'sector',
      qty: held ? get().qty : clampQty(get().matchId, sectorId, get().qty),
      ticketTypes: held || !changed ? get().ticketTypes : {},
      seatBlock: changed ? null : get().seatBlock,
      povSeat: null,
      captureId: get().viewShots[sectorId] ? get().captureId : sectorId,
    });
  },
  setSeatView(seatView) {
    set({ seatView, povSeat: null });
  },
  setSeatBlock(seatBlock) {
    set({ seatBlock });
  },
  setHoverSeat(key) {
    if (get().hoverSeat !== key) set({ hoverSeat: key });
  },
  viewFromSeat(key) {
    set({ povSeat: key, cameraMode: 'pov', hoverSeat: null });
  },
  leaveSeatView() {
    set({ povSeat: null, cameraMode: 'seats' });
  },
  reframe() {
    set({ resetTick: get().resetTick + 1 });
  },
  setHovered(hoveredId) {
    if (get().hoveredId !== hoveredId) set({ hoveredId });
  },
  setCameraMode(cameraMode) {
    set({ cameraMode });
  },
  overview() {
    set({ cameraMode: 'overview', resetTick: get().resetTick + 1 });
  },
  zoom(dir) {
    set({ zoomTick: { n: get().zoomTick.n + 1, dir } });
  },
  toggleRoof() {
    set({ roof: !get().roof });
  },
  storeShot(sectorId, url) {
    set({ viewShots: { ...get().viewShots, [sectorId]: url }, captureId: null });
  },
  setQty(qty) {
    const seats = get().seats.slice(0, qty);
    set({ qty, seats });
  },
  toggleSeat(seat) {
    const { seats, qty } = get();
    const exists = seats.find((s) => s.key === seat.key);
    if (exists) {
      set({ seats: seats.filter((s) => s.key !== seat.key) });
    } else if (seats.length < qty) {
      set({ seats: [...seats, seat], seatsSector: get().sectorId });
    } else {
      // replace the oldest pick so the user never gets stuck, and say so
      const next = [...seats.slice(1), seat];
      const more = qty < 6 ? ' Para ficar com mais lugares, aumente a quantidade.' : '';
      set({
        seats: next,
        seatMessage: {
          text: `Seu pedido tem ${qty} ingresso${qty > 1 ? 's' : ''}: trocamos ${seats[0].label} por ${seat.label}.${more}`,
          sig: selectionSig({ ...get(), seats: next }),
        },
      });
    }
  },
  noteTaken(seat, mine) {
    const text = mine ? `${seat.label} já é seu. Está em Meus ingressos.` : `${seat.label} está ocupado. Escolha um lugar livre.`;
    set({ seatMessage: { text, sig: selectionSig(get()) } });
  },
  clearSeats() {
    set({ seats: [] });
  },
  setTicketType(key, type) {
    set({ ticketTypes: { ...get().ticketTypes, [key]: type } });
  },
  setPayment(payment) {
    set({ payment });
  },
  placeOrder(order) {
    withTicket({ view: 'confirm' }, () => {
      set({ order, view: 'confirm', seats: [], ticketTypes: {} });
      scrollTop();
    });
  },
  restart() {
    set({ view: 'home', pageId: null, sectorId: null, seats: [], ticketTypes: {}, order: null, cameraMode: 'overview' });
    scrollTop();
  },
});

export const useStore = create(
  persist(createStore, {
    // the purchase survives a reload and is discarded when the tab is closed
    name: 'arena-pass',
    storage: createJSONStorage(() => window.sessionStorage),
    partialize: ({ matchId, sectorId, qty, seats, seatsSector, ticketTypes, payment, order, seatView }) => ({ matchId, sectorId, qty, seats, seatsSector, ticketTypes, payment, order, seatView }),
    merge: (saved, current) => {
      if (!saved || !MATCH_BY_ID[saved.matchId] || (saved.sectorId && !SECTOR_BY_ID[saved.sectorId])) return current;
      const state = { ...current, ...saved };
      // field views are not saved: ask for the selected sector's one again
      return state.sectorId ? { ...state, cameraMode: 'sector', captureId: state.sectorId } : state;
    },
  }),
);

syncHistory(useStore);
