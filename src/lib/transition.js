// The ticket travels between the map, the summary and the confirmation (View Transitions, built into
// the browser). Where that is missing, or motion is reduced, the screens change as they always did.
import { flushSync } from 'react-dom';
import { prefersReducedMotion } from './motion';

const root = typeof document === 'undefined' ? null : document.documentElement;

export function withTicket(next, change) {
  const ticketScreen = next.view === 'summary' || next.view === 'confirm' || (next.view === 'seats' && next.seatView === 'map');
  if (!document.startViewTransition || prefersReducedMotion() || !ticketScreen || !document.querySelector('.ticket-aside, .summary-ticket')) {
    // the class is only dropped here, as the screen is being replaced: dropping it earlier
    // would restart the fade of the screen on view
    root.classList.remove('vt');
    change();
    return;
  }
  root.classList.add('vt');
  document.startViewTransition(() => flushSync(change));
}
