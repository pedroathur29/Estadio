import { useState } from 'react';
import MiniMap from '../MiniMap';
import { FEATURED, VENUE, sectorStatus } from '../../data/matches';
import { SECTORS } from '../../data/sectors';
import { usePrice } from '../../lib/usePrice';
import { useStore } from '../../store';

export default function YourPlace() {
  const openMatch = useStore((s) => s.openMatch);
  const { price, note } = usePrice();
  const [hovered, setHovered] = useState(null);
  const [touch] = useState(() => !!window.matchMedia?.('(hover: none)').matches);
  const [picked, setPicked] = useState(null);
  const sector = SECTORS.find((s) => s.id === (touch ? picked : hovered));
  const st = sector && sectorStatus(FEATURED.id, sector.id);
  const open = (id) => openMatch(FEATURED.id, id);
  return (
    <section id="mapa" className="section section-paper">
      <div className="wrap arena-grid">
        <div>
          <h2>Escolha de onde ver o jogo</h2>
          <p className="lead">
            {touch ? 'Toque' : 'Clique'} num setor do mapa da {VENUE.name} para ver o preço no clássico e o campo dali.
          </p>
          <dl className="map-readout">
            <div>
              <dt>Setor</dt>
              <dd key={sector?.id}>{sector ? sector.name : touch ? 'Toque no mapa' : 'Passe o cursor sobre o mapa'}</dd>
            </div>
            <div>
              <dt>No clássico, {note}</dt>
              <dd key={sector?.id}>{!sector ? '—' : st.soldOut ? 'Esgotado' : price(st.price)}</dd>
            </div>
          </dl>
          <button className="btn btn-dark" onClick={() => open(touch ? picked : undefined)}>
            {touch && sector ? 'Ver este setor' : 'Abrir o estádio em 3D'}
          </button>
        </div>
        <MiniMap matchId={FEATURED.id} hoveredId={touch ? picked : hovered} onHover={setHovered} onSelect={touch ? setPicked : open} />
      </div>
    </section>
  );
}
