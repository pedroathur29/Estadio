import { useState } from 'react';
import Journey from '../components/arena/Journey';
import Season from '../components/arena/Season';
import { Day, Member } from '../components/arena/After';
import YourPlace from '../components/home/YourPlace';
import { Header } from '../components/Chrome';
import { Boards, Tapes } from '../components/Tapes';
import { useRise } from '../lib/useRise';
import '../home.css';
import '../arena.css';

// what rises into view as the page goes down
const RISE = [
  '[data-hero]:not(.track) .a-count > *',
  '[data-hero]:not(.track) .sector-copy > *',
  '[data-hero]:not(.track) .address > *',
  '#mapa .arena-grid > *',
  '.season-head > *',
  '.match',
  '.member > :not(ul)',
  '.member li',
  '.day-text > *',
  '.arrival',
].join(', ');

// from the match poster to the seat; the chosen side of the ground follows the visitor down the page
export default function Home() {
  const [chosen, setChosen] = useState('leste-inf');
  useRise(RISE);
  return (
    <>
      <Header transparent />
      <main>
        <div className="arena">
          <Journey chosen={chosen} onChoose={setChosen} />
          <Boards />
        </div>
        <YourPlace />
        <div className="arena">
          <Tapes />
          <Season />
          <Member chosen={chosen} />
          <Day chosen={chosen} onChoose={setChosen} />
        </div>
      </main>
    </>
  );
}
