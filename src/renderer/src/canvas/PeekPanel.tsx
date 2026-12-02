// Panneau latéral : l'interface réserve la place et l'en-tête ; le processus principal y pose le vrai Notion
// (WebContentsView) aux coordonnées de `.peek-host`.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { PeekBounds, PeekState } from '@shared/types';

const WIDTH_KEY = 'peek-width';
const MIN_WIDTH = 360;
const MIN_CANVAS = 300;

function storedWidth(): number {
  try {
    const w = Number(localStorage.getItem(WIDTH_KEY));
    return Number.isFinite(w) && w >= MIN_WIDTH ? w : 600;
  } catch {
    return 600;
  }
}

const clampWidth = (w: number) => Math.max(MIN_WIDTH, Math.min(w, window.innerWidth - MIN_CANVAS));

function boundsOf(el: HTMLElement | null): PeekBounds | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height };
}

/** Titre de l'onglet Notion sans le suffixe « | Notion ». */
const cleanTitle = (t: string) => t.replace(/\s*[|–-]\s*Notion\s*$/i, '').trim();

type Props = { url: string; onClose: () => void };

export function PeekPanel({ url, onClose }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<PeekState | null>(null);
  const [width, setWidth] = useState(() => clampWidth(storedWidth()));
  const resizing = useRef(false);

  useEffect(() => window.api.onPeekState(setState), []);

  // Ouvre (ou change) la page affichée.
  useLayoutEffect(() => {
    const b = boundsOf(hostRef.current);
    if (b) void window.api.peekOpen(url, b);
  }, [url]);

  // Le panneau suit la place réservée : redimensionnement de la fenêtre ou du panneau.
  useEffect(() => {
    const sync = () => {
      const b = boundsOf(hostRef.current);
      if (b && !resizing.current) void window.api.peekBounds(b);
    };
    const ro = new ResizeObserver(sync);
    if (hostRef.current) ro.observe(hostRef.current);
    window.addEventListener('resize', sync);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, []);

  useEffect(() => {
    const onResize = () => setWidth((w) => clampWidth(w));
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Fermeture du panneau quand on quitte l'écran.
  useEffect(() => () => void window.api.peekClose(), []);

  // Poignée de redimensionnement : pendant le glisser, la vue Notion est réduite à rien
  // (sinon elle capterait la souris en passant dessous).
  const startResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    resizing.current = true;
    const b = boundsOf(hostRef.current);
    if (b) void window.api.peekBounds({ ...b, width: 0 });
  };
  const moveResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (resizing.current) setWidth(clampWidth(window.innerWidth - e.clientX));
  };
  const endResize = () => {
    if (!resizing.current) return;
    resizing.current = false;
    try {
      localStorage.setItem(WIDTH_KEY, String(Math.round(width)));
    } catch {
      /* préférence non mémorisée : sans gravité */
    }
    // La largeur affichée est déjà à jour (rendue pendant le glisser) : on replace la vue tout de suite.
    const b = boundsOf(hostRef.current);
    if (b) void window.api.peekBounds(b);
  };

  const title = state?.visible ? cleanTitle(state.title) : '';
  return (
    <aside className="peek" style={{ width }}>
      <div
        className="peek-resizer"
        onPointerDown={startResize}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        title="Glisser pour élargir ou réduire le panneau"
      />
      <div className="peek-bar">
        <button onClick={() => window.api.peekBack()} disabled={!state?.canGoBack} title="Page précédente">
          ←
        </button>
        <span className="peek-title" title={title}>
          {state?.loading ? <span className="muted">Chargement…</span> : title || ' '}
        </span>
        <button onClick={() => window.api.peekReload()} title="Recharger la page">
          ↻
        </button>
        <button onClick={() => window.api.peekOpenInNotion()} title="Ouvrir cette page dans l'app Notion">
          Notion ↗
        </button>
        <button onClick={onClose} title="Fermer le panneau (Échap sur le canva)">
          ✕
        </button>
      </div>
      <div className="peek-host" ref={hostRef} />
    </aside>
  );
}
