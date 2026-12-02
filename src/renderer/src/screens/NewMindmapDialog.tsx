// Fenêtre « Nouvelle mindmap » : un nom et la page Notion où la créer (page racine par défaut).
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AppError, MindmapSummary, PageHit, PageRef } from '@shared/types';

const DEBOUNCE_MS = 250;

type Props = {
  rootPage: PageRef | null;
  onCreated: (m: MindmapSummary) => void;
  onAuthError: (e: AppError) => void;
  onClose: () => void;
};

export function NewMindmapDialog({ rootPage, onCreated, onAuthError, onClose }: Props) {
  const [name, setName] = useState('');
  const [place, setPlace] = useState<PageHit | null>(rootPage ? { ...rootPage, icon: null } : null);
  const [choosing, setChoosing] = useState(!rootPage);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PageHit[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => nameInput.current?.focus(), []);

  // Recherche de l'endroit (pages partagées avec la connexion), après une courte pause de frappe.
  useEffect(() => {
    if (!choosing) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const r = await window.api.searchPages(query);
      if (stale) return;
      if (r.ok) {
        setHits(r.data);
        setSearchError(null);
      } else setSearchError(r.error.message);
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query, choosing]);

  const pick = (h: PageHit) => {
    setPlace(h);
    setChoosing(false);
    setQuery('');
    nameInput.current?.focus();
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!name.trim() || !place || busy) return;
    setBusy(true);
    setError(null);
    const r = await window.api.createMindmap(name, place.id);
    setBusy(false);
    if (r.ok) return onCreated(r.data);
    if (r.error.code === 'unauthorized' || r.error.code === 'no_token') return onAuthError(r.error);
    setError(r.error.message);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && !busy) {
      e.preventDefault();
      if (choosing && place) setChoosing(false);
      else onClose();
    }
  };

  return (
    <div className="picker-backdrop modal" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()} onKeyDown={onKeyDown}>
      <form className="picker new-mindmap" role="dialog" aria-label="Nouvelle mindmap" onSubmit={submit}>
        <div className="picker-title">Nouvelle mindmap</div>

        <label htmlFor="new-mindmap-name">Nom</label>
        <input id="new-mindmap-name" ref={nameInput} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Ex. Projet X" disabled={busy} />

        <label>Dans la page</label>
        {place && !choosing ? (
          <div className="row">
            <span className="place" title={place.url}>
              {place.icon ?? '📄'} {place.title}
            </span>
            <span className="spacer" />
            <button type="button" onClick={() => setChoosing(true)} disabled={busy}>
              Changer
            </button>
          </div>
        ) : (
          <>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Chercher une page Notion, ou coller son lien…"
              aria-label="Chercher la page où créer la mindmap"
              autoFocus={!!place}
            />
            <ul className="picker-list">
              {hits?.map((h) => (
                <li key={h.id}>
                  <button type="button" onClick={() => pick(h)} title={h.url} className={h.id === place?.id ? 'active' : undefined}>
                    <span className="picker-icon">{h.icon ?? '📄'}</span>
                    <span className="picker-name">{h.title}</span>
                  </button>
                </li>
              ))}
              {hits === null && !searchError && <li className="muted picker-empty">Recherche…</li>}
              {hits?.length === 0 && <li className="muted picker-empty">Aucune page trouvée.</li>}
              {searchError && <li className="sync-error picker-empty">{searchError}</li>}
            </ul>
            <p className="hint">Seules les pages partagées avec la connexion Notion sont proposées (la page racine et ses sous-pages).</p>
          </>
        )}

        <p className="hint">
          L’app crée une sous-page « {name.trim() || 'Nom'} » avec la base « Nœuds » et un lien « Ouvrir dans Mindmap ».
        </p>
        {error && <div className="alert error">{error}</div>}

        <div className="row">
          <span className="spacer" />
          <button type="button" onClick={onClose} disabled={busy}>
            Annuler
          </button>
          <button type="submit" className="primary" disabled={!name.trim() || !place || busy}>
            {busy ? 'Création…' : 'Créer'}
          </button>
        </div>
      </form>
    </div>
  );
}
