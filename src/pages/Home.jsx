import { useState } from 'react';
import Journey from '../components/arena/Journey';
import { Boards, Tapes } from '../components/arena/Scenes';
import Season from '../components/arena/Season';
import { Day, Member } from '../components/arena/After';
import YourPlace from '../components/home/YourPlace';
import { Header } from '../components/Chrome';
import { useGlide } from '../lib/useGlide';
import { useRise } from '../lib/useRise';
import { useSpeed } from '../lib/useSpeed';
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

// what leans with the speed of the scroll, and what leans towards the pointer
const FEEL = { lean: '.matches, .member ul, .tapes', tilt: '.member li, .arrival' };

// from the match poster to the seat; the chosen side of the ground follows the visitor down the page
export default function Home() {
  const [chosen, setChosen] = useState('leste-inf');
  useGlide();
  useRise(RISE);
  useSpeed(FEEL);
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
          <Boards />
        </div>
      </main>
    </>
  );
}
