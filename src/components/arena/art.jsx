// Flat drawings for the end of the page. All decorative: the words beside them carry the information.

const INK = '#111a33';
const YELLOW = '#ffc21a';
const WHITE = '#f7f8f5';

const SEATS = {
  none: { shell: '#aab2c4', shade: '#8690a6' },
  torcida: { shell: '#3d6fe0', shade: '#2c52ad' },
  cadeira: { shell: YELLOW, shade: '#d99e00' },
};

/** A stadium chair: bare, then with the club scarf, then reserved with a name plate. */
export function Chair({ plan }) {
  const { shell, shade } = SEATS[plan];
  return (
    <svg className="chair" viewBox="0 0 200 190" aria-hidden="true">
      <ellipse cx="100" cy="178" rx="72" ry="8" fill="#000" opacity="0.14" />
      <path d="M58 138h16v40H58zM126 138h16v40h-16z" fill={INK} />
      <path d="M52 22q0-12 12-12h72q12 0 12 12l-4 92H56z" fill={shell} />
      <path d="M68 28h64M68 44h64" stroke={shade} strokeWidth="7" strokeLinecap="round" />
      <path d="M44 112h112q10 0 10 10l-3 16q-2 8-10 8H47q-8 0-10-8l-3-16q0-10 10-10z" fill={shell} />
      <path d="M37 132h126l-1 6q-2 8-10 8H47q-8 0-10-8z" fill={shade} />
      {plan === 'torcida' && (
        <g transform="rotate(-9 100 66)">
          <rect x="34" y="56" width="132" height="30" fill={YELLOW} />
          <path d="M60 56h18v30H60zM96 56h18v30H96zM132 56h18v30h-18z" fill={INK} />
          <path d="M34 59h-14M34 66h-14M34 73h-14M34 80h-14M180 59h-14M180 66h-14M180 73h-14M180 80h-14" stroke={YELLOW} strokeWidth="4" />
        </g>
      )}
      {plan === 'cadeira' && (
        <g>
          <rect x="66" y="60" width="68" height="30" rx="4" fill={INK} />
          <path d="M100 64l3.6 7.4 8.1 1.1-5.9 5.7 1.4 8.1-7.2-3.9-7.2 3.9 1.4-8.1-5.9-5.7 8.1-1.1z" fill={YELLOW} />
          <path d="M174 22l4 12 12 4-12 4-4 12-4-12-12-4 12-4zM26 70l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill={YELLOW} />
        </g>
      )}
    </svg>
  );
}

export function Icon({ name }) {
  return (
    <svg className="icon" viewBox="0 0 64 64" aria-hidden="true">
      {name === 'arrive' && (
        <g>
          <rect x="14" y="6" width="36" height="42" rx="9" fill={INK} />
          <rect x="20" y="13" width="24" height="15" rx="3" fill={YELLOW} />
          <circle cx="23" cy="38" r="4" fill={WHITE} />
          <circle cx="41" cy="38" r="4" fill={WHITE} />
          <path d="M22 48l-8 12M42 48l8 12M18 55h28" stroke={INK} strokeWidth="4" strokeLinecap="round" />
        </g>
      )}
      {name === 'gate' && (
        <g stroke={INK} strokeWidth="5" fill="none" strokeLinecap="round">
          <path d="M8 58V10h48v48" />
          <path d="M20 58V22M32 58V22M44 58V22M14 36h36" />
        </g>
      )}
      {name === 'ball' && (
        <g>
          <circle cx="32" cy="32" r="26" fill={WHITE} stroke={INK} strokeWidth="4" />
          <path d="M32 21l10.5 7.6-4 12.4h-13l-4-12.4z" fill={INK} />
          <path d="M32 21V7M42.500 28.6L55 23M38.500 41L47 53M25.500 41L17 53M21.500 28.6L9 23" stroke={INK} strokeWidth="3" />
        </g>
      )}
    </svg>
  );
}

// the four gates a home fan can use, and the stand each one leads to
const GATE_AT = { A: [160, 250], B: [300, 350], D: [440, 250], E: [300, 150] };
const STANDS = {
  A: 'M178 180 L222 212 V288 L178 320 Z',
  B: 'M190 332 L232 296 H368 L410 332 Z',
  D: 'M422 180 L378 212 V288 L422 320 Z',
  E: 'M190 168 L232 204 H368 L410 168 Z',
};

/** The ground alone, flat: stands in for the 3D where it cannot be drawn. */
export function Ground({ sector }) {
  const lit = sector ? { N: 'E', S: 'B', L: 'D', O: 'A' }[sector[0].toUpperCase()] : null;
  return (
    <svg className="ground" viewBox="150 140 300 220" aria-hidden="true">
      <rect x="160" y="150" width="280" height="200" rx="70" fill="#1d2744" stroke="#52607f" strokeWidth="3" />
      {Object.entries(STANDS).map(([id, d]) => (
        <path key={id} d={d} fill={id === lit ? YELLOW : '#3a4674'} />
      ))}
      <rect x="232" y="212" width="136" height="76" fill="#2f9a5a" />
      <path d="M300 212v76M232 232h18v36h-18M368 232h-18v36h18" stroke={WHITE} strokeWidth="2" fill="none" />
      <circle cx="300" cy="250" r="16" stroke={WHITE} strokeWidth="2" fill="none" />
    </svg>
  );
}

/** The ground seen from above, with one gate and its stand lit. */
export function ArrivalMap({ gate, label }) {
  return (
    <svg className="map" viewBox="134 124 332 252" role="img" aria-label={label}>
      <rect x="160" y="150" width="280" height="200" rx="70" fill={INK} />
      {Object.entries(STANDS).map(([id, d]) => (
        <path key={id} d={d} fill={id === gate ? YELLOW : '#3a4674'} />
      ))}
      <rect x="232" y="212" width="136" height="76" fill="#2f9a5a" />
      <path d="M300 212v76M232 232h18v36h-18M368 232h-18v36h18" stroke={WHITE} strokeWidth="2" fill="none" />
      <circle cx="300" cy="250" r="16" stroke={WHITE} strokeWidth="2" fill="none" />
      {Object.entries(GATE_AT).map(([id, [x, y]]) => (
        <g key={id} className={id === gate ? 'gate on' : 'gate'} transform={`translate(${x} ${y})`}>
          <circle r={id === gate ? 22 : 14} />
          <text y={id === gate ? 7 : 5} textAnchor="middle">
            {id}
          </text>
        </g>
      ))}
    </svg>
  );
}
