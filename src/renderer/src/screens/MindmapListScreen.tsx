import { useCallback, useEffect, useState } from 'react';
import type { AppError, MindmapSummary, PageRef } from '@shared/types';
import { NewMindmapDialog } from './NewMindmapDialog';

type Props = {
  rootPage: PageRef | null;
  /** Erreur d'un lien « Ouvrir dans Mindmap » à afficher. */
  notice: AppError | null;
  onDismissNotice: () => void;
  onAuthError: (e: AppError) => void;
  onOpen: (m: MindmapSummary) => void;
};

const dateFmt = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

export const trashQuestion = (title: string) =>
  `Supprimer la mindmap « ${title} » ?

Elle part à la corbeille Notion avec tous ses nœuds (récupérable depuis la corbeille de Notion).`;

export function MindmapListScreen({ rootPage, notice, onDismissNotice, onAuthError, onOpen }: Props) {
  const [items, setItems] = useState<MindmapSummary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  /** Mindmap en cours de suppression, et message une fois supprimée. */
  const [trashing, setTrashing] = useState<string | null>(null);
  const [trashed, setTrashed] = useState<string | null>(null);

  async function trash(m: MindmapSummary) {
    if (!confirm(trashQuestion(m.title))) return;
    setTrashing(m.dataSourceId);
    setError(null);
    setTrashed(null);
    const r = await window.api.trashMindmap(m);
    setTrashing(null);
    if (!r.ok) {
      if (r.error.code === 'unauthorized' || r.error.code === 'no_token') return onAuthError(r.error);
      return setError(r.error);
    }
    setItems((list) => list && list.filter((x) => x.dataSourceId !== m.dataSourceId));
    setTrashed(
      r.data.wholePage
        ? `« ${m.title} » est dans la corbeille Notion.`
        : `Mindmap retirée de la page « ${m.title} » (la page et son autre contenu sont gardés ; la base « Nœuds » est dans la corbeille Notion).`,
    );
  }

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const r = await window.api.listMindmaps();
    setLoading(false);
    if (r.ok) return setItems(r.data);
    if (r.error.code === 'unauthorized' || r.error.code === 'no_token') return onAuthError(r.error);
    setError(r.error);
  }, [onAuthError]);

  // Liste du cache affichée tout de suite, puis actualisée depuis Notion.
  useEffect(() => {
    window.api.cachedMindmaps().then((r) => {
      if (r.ok && r.data) setItems((current) => current ?? r.data!.data);
    });
    load();
  }, [load]);

  return (
    <div className="list">
      <div className="row">
        <h1>Mes mindmaps</h1>
        <span className="spacer" />
        <button onClick={load} disabled={loading}>
          {loading ? 'Actualisation…' : '↻ Actualiser'}
        </button>
        <button className="primary" onClick={() => setCreating(true)}>
          + Nouvelle mindmap
        </button>
      </div>

      {notice && (
        <div className="alert error">
          {notice.message}{' '}
          <button className="link" onClick={onDismissNotice}>
            Fermer
          </button>
        </div>
      )}

      {creating && (
        <NewMindmapDialog
          rootPage={rootPage}
          onAuthError={onAuthError}
          onClose={() => setCreating(false)}
          onCreated={(m) => {
            setCreating(false);
            onOpen(m);
          }}
        />
      )}

      {trashed && (
        <div className="alert ok" role="status">
          {trashed}{' '}
          <button className="link" onClick={() => setTrashed(null)}>
            Fermer
          </button>
        </div>
      )}

      {error && (
        <div className="alert error">
          {error.message}{' '}
          <button className="link" onClick={load}>
            Réessayer
          </button>
        </div>
      )}

      {items === null && !error && <p className="muted">Recherche des mindmaps dans Notion…</p>}

      {items?.length === 0 && (
        <div className="empty">
          <p>Aucune mindmap trouvée.</p>
          <p className="hint">
            Crée-en une avec « + Nouvelle mindmap ». L’app reconnaît une mindmap à sa base « Nœuds » (propriétés Type, X, Y et Liens),
            où qu’elle soit dans les pages partagées avec la connexion.
          </p>
        </div>
      )}

      {items && items.length > 0 && (
        <ul className="mindmaps">
          {items.map((m) => (
            <li key={m.dataSourceId} className="card mindmap clickable" onClick={() => onOpen(m)} title="Ouvrir le canva">
              <span className="icon">{m.icon ?? '🧠'}</span>
              <div className="meta">
                <div className="title">{m.title}</div>
                <div className="muted">Modifiée le {dateFmt.format(new Date(m.lastEditedTime))}</div>
              </div>
              <span className="spacer" />
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  window.api.openExternal(m.url);
                }}
                title="Ouvrir la page dans Notion"
              >
                Notion ↗
              </button>
              <button
                className="danger"
                disabled={trashing !== null}
                onClick={(e) => {
                  e.stopPropagation();
                  void trash(m);
                }}
                title="Mettre la mindmap à la corbeille Notion"
              >
                {trashing === m.dataSourceId ? 'Suppression…' : 'Supprimer'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
