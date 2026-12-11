// Holds a place for a 3D picture and builds it only when the page is idle and the place is on screen.
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import ErrorBoundary from '../ErrorBoundary';
import { useAfterLoadIdle, useOnScreen } from '../HeroStage';

// three.js stays out of the first download
const load = (name) => lazy(() => import('./Scene').then((m) => ({ default: m[name] })));
const CANVAS = { journey: load('JourneyCanvas'), still: load('StillCanvas') };

export default function Stage3D({ kind, ...props }) {
  const ref = useRef(null);
  const idle = useAfterLoadIdle();
  const active = useOnScreen(ref);
  const [mounted, setMounted] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const Canvas = CANVAS[kind];

  useEffect(() => {
    if (!mounted && idle && active) setMounted(true);
  }, [mounted, idle, active]);

  return (
    <div ref={ref} className={`hero-3d ${drawn ? 'is-drawn' : ''}`}>
      {mounted && (
        <ErrorBoundary fallback={null}>
          <Suspense fallback={null}>
            <Canvas {...props} onDrawn={() => setDrawn(true)} />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}
