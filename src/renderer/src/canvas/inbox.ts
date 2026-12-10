// Inbox (comme celle de Notion) : commentaires des pages de la mindmap, regroupés par discussion, avec ce qui est
// déjà lu (gardé sur ce poste). Fonctions pures, testées.
import type { InboxComment } from '@shared/types';

/** Commentaires lus (ids). Les commentaires présents à la première ouverture de l'Inbox comptent comme lus. */
export type InboxReadState = { read: string[] };

/** Au-delà, les plus anciens identifiants lus sont oubliés. */
export const MAX_READ = 5000;

export type InboxThread = {
  /** Discussion Notion. */
  id: string;
  pageId: string;
  /** Du plus ancien au plus récent. */
  comments: InboxComment[];
  last: InboxComment;
  /** Un commentaire de quelqu'un d'autre pas encore lu. */
  unread: boolean;
  /** Un commentaire non lu me mentionne. */
  mention: boolean;
};

export const initialState = (comments: InboxComment[]): InboxReadState => ({ read: comments.map((c) => c.id).slice(-MAX_READ) });

/** Discussions, la plus récente d'abord. `me` : mon compte Notion (mes commentaires ne sont jamais « non lus »). */
export function threads(comments: InboxComment[], state: InboxReadState, me: string | null): InboxThread[] {
  const read = new Set(state.read);
  const byId = new Map<string, InboxComment[]>();
  for (const c of comments) byId.set(c.discussionId, [...(byId.get(c.discussionId) ?? []), c]);
  const out: InboxThread[] = [];
  for (const [id, list] of byId) {
    const sorted = [...list].sort((a, b) => a.createdTime.localeCompare(b.createdTime));
    const unread = sorted.filter((c) => !read.has(c.id) && (!me || c.authorId !== me));
    out.push({
      id,
      pageId: sorted[0].pageId,
      comments: sorted,
      last: sorted[sorted.length - 1],
      unread: unread.length > 0,
      mention: !!me && unread.some((c) => c.mentions.includes(me)),
    });
  }
  return out.sort((a, b) => b.last.createdTime.localeCompare(a.last.createdTime));
}

export function markRead(state: InboxReadState, ids: string[]): InboxReadState {
  const read = [...state.read.filter((id) => !ids.includes(id)), ...ids];
  return { read: read.slice(-MAX_READ) };
}

const dayFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const yearFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

/** « à l'instant », « il y a 5 min », « il y a 3 h », « hier », puis la date. */
export function timeAgo(iso: string, now: number): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const min = Math.floor((now - t) / 60_000);
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  if (h < 48) return 'hier';
  const d = new Date(t);
  return (d.getFullYear() === new Date(now).getFullYear() ? dayFmt : yearFmt).format(d);
}
