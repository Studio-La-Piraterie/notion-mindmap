// Inbox : commentaires des pages d'une mindmap, lus avec l'API Notion. Fonctions pures, testées.
import type { InboxComment, NotionPerson } from '@shared/types';

type RawRichText = { type?: string; plain_text?: string; mention?: { type?: string; user?: { id?: string } } };
export type RawComment = {
  id?: string;
  discussion_id?: string;
  created_time?: string;
  created_by?: { id?: string };
  display_name?: { resolved_name?: string | null };
  rich_text?: RawRichText[];
};
type RawUser = { id?: string; type?: string; name?: string | null };

const MAX_TEXT = 2000;

/** Commentaire de la page `pageId` ; null s'il est incomplet. */
export function toInboxComment(c: RawComment, pageId: string): InboxComment | null {
  if (!c.id || !c.created_time) return null;
  const parts = c.rich_text ?? [];
  const mentions = parts.flatMap((t) => (t.type === 'mention' && t.mention?.type === 'user' && t.mention.user?.id ? [t.mention.user.id] : []));
  return {
    id: c.id,
    discussionId: c.discussion_id || c.id,
    pageId,
    authorId: c.created_by?.id ?? '',
    author: c.display_name?.resolved_name?.trim() || 'Quelqu’un',
    text: parts
      .map((t) => t.plain_text ?? '')
      .join('')
      .slice(0, MAX_TEXT),
    mentions: [...new Set(mentions)],
    createdTime: c.created_time,
  };
}

/** Personnes (pas les connexions / bots) de l'espace de travail, par ordre alphabétique. */
export function toPeople(users: RawUser[]): NotionPerson[] {
  return users
    .flatMap((u) => (u.type === 'person' && u.id ? [{ id: u.id, name: u.name?.trim() || 'Sans nom' }] : []))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
