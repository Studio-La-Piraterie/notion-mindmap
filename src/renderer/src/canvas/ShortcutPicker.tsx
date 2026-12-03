// Fenêtre de recherche pour créer un raccourci : pages Notion visibles par la connexion, ou lien collé.
import { SHARE_HOWTO } from '@shared/help';
import { useEffect, useRef, useState } from 'react';
import type { PageHit } from '@shared/types';

const DEBOUNCE_MS = 250;

/** Lien web collé (hors Notion) : raccourci vers ce lien, ouvert dans le navigateur. */
export function externalHit(query: string): PageHit | null {
  const q = query.trim();
  let url: URL;
  try {
    url = new URL(q);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (/(^|\.)notion\.(so|com)$/i.test(url.hostname)) return null; // lien Notion : résolu par la recherche
  const title = (url.hostname.replace(/^www\./, '') + url.pathname.replace(/\/$/, '')).slice(0, 120);
  return { id: '', title, icon: '🔗', url: url.href };
}

type Props = {
  dataSourceId: string;
  /** Le raccourci deviendra l'enfant de ce nœud (affiché dans le titre). */
  parentName: string | null;
  onPick: (hit: PageHit) => void;
  onClose: () => void;
};

export function ShortcutPicker({ dataSourceId, parentName, onPick, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PageHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => input.current?.focus(), []);

  // Recherche après une courte pause de frappe ; une réponse arrivée trop tard (requête dépassée) est ignorée.
  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      const r = await window.api.searchPages(query, dataSourceId);
      if (stale) return;
      if (r.ok) {
        setHits(r.data);
        setError(null);
      } else {
        setError(r.error.message);
      }
      setActive(0);
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, dataSourceId]);

  const ext = externalHit(query);
  const list = [...(ext ? [ext] : []), ...(hits ?? [])];

  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, list.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && list[active]) {
      e.preventDefault();
      onPick(list[active]);
    }
  };

  return (
    <div className="picker-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="picker" role="dialog" aria-label="Nouveau raccourci">
        <div className="picker-title">
          Raccourci vers une page{parentName ? <span className="muted"> — enfant de « {parentName} »</span> : null}
        </div>
        <input
          ref={input}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Chercher une page Notion, ou coller un lien…"
          aria-label="Chercher une page"
        />
        <ul className="picker-list">
          {list.map((h, i) => (
            <li key={h.id || h.url}>
              <button className={i === active ? 'active' : undefined} onMouseEnter={() => setActive(i)} onClick={() => onPick(h)} title={h.url}>
                <span className="picker-icon">{h.icon ?? '📄'}</span>
                <span className="picker-name">{h.title}</span>
                {!h.id && <span className="muted">lien web</span>}
              </button>
            </li>
          ))}
          {hits === null && !error && <li className="muted picker-empty">Recherche…</li>}
          {hits !== null && list.length === 0 && (
            <li className="muted picker-empty">Aucune page trouvée. Seules les pages partagées avec la connexion Notion sont visibles. {SHARE_HOWTO}</li>
          )}
          {error && <li className="sync-error picker-empty">{error}</li>}
        </ul>
        <div className="picker-help muted">
          <kbd>↑</kbd> <kbd>↓</kbd> pour choisir · <kbd>Entrée</kbd> pour créer · <kbd>Échap</kbd> pour fermer
        </div>
      </div>
    </div>
  );
}
