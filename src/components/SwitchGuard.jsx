import { useEffect, useRef } from 'react';
import { MATCH_BY_ID, TEAMS } from '../data/matches';
import { SECTOR_BY_ID } from '../data/sectors';
import { useStore } from '../store';

function Dialog({ pending }) {
  const seats = useStore((s) => s.seats);
  const owner = useStore((s) => SECTOR_BY_ID[s.seatsSector || s.sectorId]);
  const matchId = useStore((s) => s.matchId);
  const keep = useStore((s) => s.cancelSwitch);
  const discard = useStore((s) => s.confirmSwitch);
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close(); // closing hands focus back to where it was
  }, []);

  const target =
    pending.matchId && pending.matchId !== matchId
      ? `o jogo contra ${TEAMS[MATCH_BY_ID[pending.matchId].away].name}`
      : SECTOR_BY_ID[pending.sectorId]?.name || 'outro setor';
  const many = seats.length > 1;

  return (
    <dialog
      ref={ref}
      className="switch-dialog"
      aria-labelledby="switch-title"
      aria-describedby="switch-text"
      onCancel={(e) => {
        e.preventDefault();
        keep();
      }}
    >
      <h2 id="switch-title">Descartar {many ? 'os lugares marcados' : 'o lugar marcado'}?</h2>
      <p id="switch-text">
        Você marcou {seats.map((s) => s.label).join(', ')}
        {owner ? ` em ${owner.name}` : ''}. Se trocar para {target}, {many ? 'eles serão descartados' : 'ele será descartado'}.
      </p>
      <div className="switch-actions">
        <button className="btn btn-outline" onClick={keep}>
          Manter {many ? 'meus lugares' : 'meu lugar'}
        </button>
        <button className="btn btn-danger" onClick={discard}>
          Trocar e descartar
        </button>
      </div>
    </dialog>
  );
}

/** Asks before an action that would throw away the seats already chosen. */
export default function SwitchGuard() {
  const pending = useStore((s) => s.pendingSwitch);
  return pending ? <Dialog pending={pending} /> : null;
}
