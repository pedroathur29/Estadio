// The advertising boards of a pitch: a tape of words that keeps running. The home reads them as
// the match on show; the other screens use words that hold for any match.
import { VENUE } from '../data/matches';

export const MATCH_BOARDS = [VENUE.name, 'Rodada 34', 'O clássico', 'Portões 19:30', 'Bola rolando 21:30'];
export const PAGE_BOARDS = [VENUE.name, 'Seu lugar tem endereço', 'Aurora FC', 'Vale do Sol', 'Projeto de demonstração'];

export const Boards = ({ items = MATCH_BOARDS }) => (
  <div className="boards" aria-hidden="true">
    <div className="boards-run">
      {[...items, ...items].map((b, i) => (
        <span key={i}>{b}</span>
      ))}
    </div>
  </div>
);

/** Two tapes crossing the page, running against each other. */
export const Tapes = ({ items }) => (
  <div className="tapes">
    <Boards items={items} />
    <Boards items={items} />
  </div>
);
