// Fenêtre « Nouvelle mindmap » : un nom et l'endroit où la créer — sous une page (page racine par défaut),
// comme nouvelle ligne d'une base, ou directement dans une page existante.
import { SHARE_HOWTO } from '@shared/help';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AppError, MindmapSummary, PageRef, PlaceHit, PlaceNode } from '@shared/types';
import { placeKey, treeRows, type ChildrenState } from './placeTree';

const DEBOUNCE_MS = 250;

type Props = {
  rootPage: PageRef | null;
  onCreated: (m: MindmapSummary) => void;
  onAuthError: (e: AppError) => void;
  onClose: () => void;
};

/** Ce que l'app va faire, en une phrase. */
export function creationSummary(name: string, place: PlaceHit, inPlace: boolean): string {
  const n = name.trim() || 'Nom';
  if (place.kind === 'database') {
    return `L’app ajoute la ligne « ${n} » à la base « ${place.title} » (ses autres propriétés restent à remplir dans Notion), avec la base « Nœuds » et un lien « Ouvrir dans Mindmap » dans sa page.`;
  }
  if (inPlace) {
    return `L’app ajoute à la fin de la page « ${place.title} » un lien « Ouvrir dans Mindmap » et la base « Nœuds ». La mindmap prend le titre de la page.`;
  }
  return `L’app crée la sous-page « ${n} » avec la base « Nœuds » et un lien « Ouvrir dans Mindmap ».`;
}

export function NewMindmapDialog({ rootPage, onCreated, onAuthError, onClose }: Props) {
  const [name, setName] = useState('');
  const [place, setPlace] = useState<PlaceHit | null>(rootPage ? { ...rootPage, icon: null, kind: 'page' } : null);
  const [inPlace, setInPlace] = useState(false);
  const [choosing, setChoosing] = useState(!rootPage);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PlaceHit[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  // Arbre de la page racine (champ de recherche vide), déplié à la demande.
  const root: PlaceNode | null = rootPage ? { ...rootPage, icon: null, kind: 'page', hasChildren: true } : null;
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(rootPage ? [placeKey({ kind: 'page', id: rootPage.id })] : []));
  const [children, setChildren] = useState<Map<string, ChildrenState>>(() => new Map());
  const requested = useRef(new Set<string>());
  const treeMode = choosing && !!root && query.trim() === '';

  // Lit les enfants des pages dépliées qui ne l'ont pas encore été.
  useEffect(() => {
    if (!treeMode) return;
    for (const key of expanded) {
      if (requested.current.has(key)) continue;
      requested.current.add(key);
      const [kind, id] = key.split(':') as ['page' | 'database', string];
      void window.api.placeChildren(kind, id).then((r) => {
        setChildren((m) => new Map(m).set(key, r.ok ? r.data : { error: r.error.message }));
        if (!r.ok) requested.current.delete(key); // on pourra réessayer en repliant / dépliant
      });
    }
  }, [expanded, treeMode]);

  const toggle = (id: string) => {
    const opening = !expanded.has(id);
    const known = children.get(id);
    // Rouvrir une page dont la lecture a échoué : on relit.
    if (opening && known && 'error' in known) {
      setChildren((m) => {
        const next = new Map(m);
        next.delete(id);
        return next;
      });
    }
    setExpanded((s) => {
      const next = new Set(s);
      if (opening) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  useEffect(() => nameInput.current?.focus(), []);

  // Recherche de l'endroit (pages et bases partagées avec la connexion), après une courte pause de frappe.
  useEffect(() => {
    if (!choosing || treeMode) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const r = await window.api.searchPlaces(query);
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
  }, [query, choosing, treeMode]);

  const direct = inPlace && place?.kind === 'page';

  const pick = (h: PlaceHit) => {
    setPlace(h);
    setChoosing(false);
    setQuery('');
    if (h.kind !== 'page') setInPlace(false);
    nameInput.current?.focus();
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if ((!direct && !name.trim()) || !place || busy) return;
    setBusy(true);
    setError(null);
    const r = await window.api.createMindmap({ name, place: { kind: place.kind, id: place.id }, inPlace: direct });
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

        {!direct && (
          <>
            <label htmlFor="new-mindmap-name">Nom</label>
            <input id="new-mindmap-name" ref={nameInput} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Ex. Projet X" disabled={busy} />
          </>
        )}

        <label>Dans</label>
        {place && !choosing ? (
          <div className="row">
            <span className="place" title={place.url}>
              {place.icon ?? (place.kind === 'database' ? '🗃️' : '📄')} {place.title}
              {place.kind === 'database' && <span className="muted"> — base : nouvelle ligne</span>}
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
              placeholder="Chercher une page ou une base Notion, ou coller son lien…"
              aria-label="Chercher la page ou la base où créer la mindmap"
              autoFocus={!!place}
            />
            {treeMode && root ? (
              <ul className="picker-list place-tree">
                {treeRows(root, expanded, children).map((row) =>
                  row.type === 'node' ? (
                    <li key={placeKey(row.node) + ':' + row.depth} style={{ paddingLeft: row.depth * 16 }}>
                      <span className="tree-toggle">
                        {row.expandable && (
                          <button type="button" onClick={() => toggle(placeKey(row.node))} aria-label={row.open ? 'Replier' : 'Déplier'} title={row.open ? 'Replier' : 'Déplier'}>
                            {row.open ? '▾' : '▸'}
                          </button>
                        )}
                      </span>
                      <button type="button" onClick={() => pick(row.node)} title={row.node.url} className={row.node.id === place?.id ? 'active' : undefined}>
                        <span className="picker-icon">{row.node.icon ?? (row.node.kind === 'database' ? '🗃️' : '📄')}</span>
                        <span className="picker-name">{row.node.title}</span>
                        {row.node.kind === 'database' && <span className="muted">base</span>}
                      </button>
                    </li>
                  ) : (
                    <li key={row.type + row.key} className={row.type === 'error' ? 'sync-error picker-empty' : 'muted picker-empty'} style={{ paddingLeft: row.depth * 16 + 24 }}>
                      {row.type === 'error' ? row.message : row.type === 'loading' ? 'Chargement…' : 'Rien dedans'}
                    </li>
                  ),
                )}
              </ul>
            ) : (
            <ul className="picker-list">
              {hits?.map((h) => (
                <li key={h.kind + h.id}>
                  <button type="button" onClick={() => pick(h)} title={h.url} className={h.id === place?.id ? 'active' : undefined}>
                    <span className="picker-icon">{h.icon ?? (h.kind === 'database' ? '🗃️' : '📄')}</span>
                    <span className="picker-name">{h.title}</span>
                    {h.kind === 'database' && <span className="muted">base</span>}
                  </button>
                </li>
              ))}
              {hits === null && !searchError && <li className="muted picker-empty">Recherche…</li>}
              {hits?.length === 0 && <li className="muted picker-empty">Aucune page ni base trouvée. Seules celles partagées avec la connexion Notion sont visibles. {SHARE_HOWTO}</li>}
              {searchError && <li className="sync-error picker-empty">{searchError}</li>}
            </ul>
            )}
            <p className="hint">
              {root ? 'Arbre de la page racine, ou tape pour chercher dans tout ce qui est partagé avec la connexion Notion.' : 'Seules les pages et bases partagées avec la connexion Notion sont proposées.'} Une base : la mindmap en devient une ligne.
            </p>
          </>
        )}

        {place?.kind === 'page' && !choosing && (
          <label className="check">
            <input type="checkbox" checked={inPlace} onChange={(e) => setInPlace(e.target.checked)} disabled={busy} />
            Directement dans cette page (sans sous-page) — par exemple une ligne de base existante
          </label>
        )}

        {place && <p className="hint">{creationSummary(name, place, direct)}</p>}
        {error && <div className="alert error">{error}</div>}

        <div className="row">
          <span className="spacer" />
          <button type="button" onClick={onClose} disabled={busy}>
            Annuler
          </button>
          <button type="submit" className="primary" disabled={(!direct && !name.trim()) || !place || busy}>
            {busy ? 'Création…' : 'Créer'}
          </button>
        </div>
      </form>
    </div>
  );
}
