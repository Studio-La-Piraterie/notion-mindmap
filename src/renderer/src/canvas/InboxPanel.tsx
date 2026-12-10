// Inbox (comme celle de Notion) : les commentaires des pages de la mindmap, dans un panneau à gauche du canva.
// Relue à l'ouverture de la mindmap puis toutes les 2 min ; ce qui est lu est gardé sur ce poste.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { InboxData, MindmapNode } from '@shared/types';
import { COLORS } from '@shared/styles';
import { initialState, markRead, threads, timeAgo, type InboxReadState, type InboxThread } from './inbox';
import { initials, plainId } from './Presence';
import { PALETTE } from './palette';

const REFRESH_MS = 120_000;
const storageKey = (dsId: string) => `mindmap.inbox.${plainId(dsId)}`;

function loadState(dsId: string): InboxReadState | null {
  try {
    const v = JSON.parse(localStorage.getItem(storageKey(dsId)) ?? 'null');
    return v && Array.isArray(v.read) ? { read: v.read.filter((x: unknown) => typeof x === 'string') } : null;
  } catch {
    return null;
  }
}

/** Couleur d'une personne (toujours la même pour un même compte). */
function personColor(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const colors = COLORS.filter((c) => c !== 'gray');
  return PALETTE[colors[h % colors.length]].stroke;
}

export type Inbox = {
  data: InboxData | null;
  threads: InboxThread[];
  unread: number;
  error: string | null;
  loading: boolean;
  reload(): void;
  read(thread: InboxThread): void;
  readAll(): void;
};

/** `ready` : la mindmap a été lue dans Notion (l'app connaît ses pages) ; `me` : mon compte Notion. */
export function useInbox(dsId: string, ready: boolean, me: string | null): Inbox {
  const [data, setData] = useState<InboxData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [state, setState] = useState<InboxReadState | null>(() => loadState(dsId));
  const stateRef = useRef(state);
  const save = useCallback(
    (s: InboxReadState) => {
      stateRef.current = s;
      setState(s);
      localStorage.setItem(storageKey(dsId), JSON.stringify(s));
    },
    [dsId],
  );

  const reload = useCallback(async () => {
    setLoading(true);
    const r = await window.api.listComments(dsId);
    setLoading(false);
    if (!r.ok) return setError(r.error.message);
    setError(null);
    setData(r.data);
    // Première fois sur cette mindmap : ce qui existe déjà compte comme lu.
    if (!stateRef.current && r.data.access && r.data.pages > 0) save(initialState(r.data.comments));
  }, [dsId, save]);

  useEffect(() => {
    if (!ready) return;
    void reload();
    const t = setInterval(() => void reload(), REFRESH_MS);
    return () => clearInterval(t);
  }, [reload, ready]);

  const list = useMemo(() => (data ? threads(data.comments, state ?? { read: [] }, me) : []), [data, state, me]);
  return {
    data,
    threads: state ? list : list.map((t) => ({ ...t, unread: false, mention: false })),
    unread: state ? list.filter((t) => t.unread).length : 0,
    error,
    loading,
    reload: () => void reload(),
    read: (t) => save(markRead(stateRef.current ?? { read: [] }, t.comments.map((c) => c.id))),
    readAll: () => save(markRead(stateRef.current ?? { read: [] }, list.flatMap((t) => t.comments.map((c) => c.id)))),
  };
}

/** Bouton de la barre du canva, avec le nombre de discussions non lues. */
export function InboxButton({ inbox, open, onToggle }: { inbox: Inbox; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`inbox-btn${open ? ' active' : ''}`} onClick={onToggle} title="Inbox : commentaires des pages de cette mindmap" aria-pressed={open}>
      Inbox
      {inbox.unread > 0 && <span className="inbox-badge">{inbox.unread > 99 ? '99+' : inbox.unread}</span>}
    </button>
  );
}

type PanelProps = {
  inbox: Inbox;
  nodeById: (id: string) => MindmapNode | undefined;
  onOpen: (node: MindmapNode) => void;
  onClose: () => void;
};

export function InboxPanel({ inbox, nodeById, onOpen, onClose }: PanelProps) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const now = Date.now();
  const shown = unreadOnly ? inbox.threads.filter((t) => t.unread) : inbox.threads;
  return (
    <aside className="inbox-panel" aria-label="Inbox">
      <header className="inbox-header">
        <h2>Inbox</h2>
        <button type="button" className="inbox-icon" onClick={inbox.reload} disabled={inbox.loading} title="Relire les commentaires">
          ↻
        </button>
        <button type="button" className="inbox-icon" onClick={inbox.readAll} disabled={!inbox.unread} title="Tout marquer comme lu">
          ✓
        </button>
        <button type="button" className="inbox-icon" onClick={onClose} title="Fermer l’Inbox">
          ✕
        </button>
      </header>
      <div className="inbox-filter" role="tablist">
        <button type="button" role="tab" aria-selected={!unreadOnly} className={!unreadOnly ? 'active' : ''} onClick={() => setUnreadOnly(false)}>
          Tout
        </button>
        <button type="button" role="tab" aria-selected={unreadOnly} className={unreadOnly ? 'active' : ''} onClick={() => setUnreadOnly(true)}>
          Non lus{inbox.unread > 0 && ` (${inbox.unread})`}
        </button>
      </div>
      <div className="inbox-list">
        {inbox.error && <p className="inbox-empty error">{inbox.error}</p>}
        {inbox.data && !inbox.data.access ? (
          <div className="inbox-empty">
            <p>
              <b>La connexion Notion ne peut pas lire les commentaires.</b>
            </p>
            <p>
              Dans Notion, ouvre les réglages de la connexion de l’app (Paramètres → Connexions → Développer ou gérer les connexions), onglet
              « Capacités », coche « Lire les commentaires », puis enregistre.
            </p>
            <button type="button" onClick={inbox.reload} disabled={inbox.loading}>
              Réessayer
            </button>
          </div>
        ) : !inbox.data ? (
          !inbox.error && <p className="inbox-empty muted">Chargement des commentaires…</p>
        ) : shown.length === 0 ? (
          <p className="inbox-empty muted">{unreadOnly ? 'Rien de nouveau.' : 'Aucun commentaire sur les pages de cette mindmap.'}</p>
        ) : (
          shown.map((t) => <ThreadItem key={t.id} thread={t} node={nodeById(t.pageId)} now={now} onOpen={onOpen} onRead={inbox.read} />)
        )}
      </div>
    </aside>
  );
}

function ThreadItem({
  thread: t,
  node,
  now,
  onOpen,
  onRead,
}: {
  thread: InboxThread;
  node: MindmapNode | undefined;
  now: number;
  onOpen: (node: MindmapNode) => void;
  onRead: (t: InboxThread) => void;
}) {
  const replies = t.comments.length - 1;
  // Les deux derniers commentaires de la discussion, comme dans Notion.
  const recent = t.comments.slice(-2);
  return (
    <button
      type="button"
      className={`inbox-item${t.unread ? ' unread' : ''}`}
      onClick={() => {
        onRead(t);
        if (node) onOpen(node);
      }}
      title={node ? 'Ouvrir la page et aller au nœud' : 'Nœud introuvable sur le canva'}
    >
      <span className="inbox-page">
        <span aria-hidden>{node?.icon ?? '📄'}</span> {node?.name || 'Sans titre'}
      </span>
      <span className="inbox-what">
        <span className="inbox-avatar" style={{ background: personColor(t.last.authorId || t.last.author) }} aria-hidden>
          {initials(t.last.author)}
        </span>
        <span>
          <b>{t.last.author}</b> {t.mention ? 't’a mentionné' : replies > 0 ? 'a répondu' : 'a commenté'}
        </span>
        <span className="inbox-time">{timeAgo(t.last.createdTime, now)}</span>
      </span>
      {recent.map((c) => (
        <span key={c.id} className="inbox-text">
          {recent.length > 1 && <b>{c.author} : </b>}
          {c.text || <i className="muted">(pièce jointe)</i>}
        </span>
      ))}
      {replies > 1 && <span className="inbox-more muted">{replies + 1} commentaires</span>}
      {t.unread && <span className="inbox-dot" aria-label="Non lu" />}
    </button>
  );
}
