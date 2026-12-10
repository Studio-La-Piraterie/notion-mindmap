import { describe, expect, it } from 'vitest';
import type { InboxComment } from '@shared/types';
import { initialState, markRead, MAX_READ, threads, timeAgo } from './inbox';

const c = (id: string, over: Partial<InboxComment> = {}): InboxComment => ({
  id,
  discussionId: 'd1',
  pageId: 'p1',
  authorId: 'alice',
  author: 'Alice',
  text: id,
  mentions: [],
  createdTime: '2026-12-10T10:00:00.000Z',
  ...over,
});

describe('threads', () => {
  it('regroupe par discussion, la plus récente d’abord, commentaires dans l’ordre', () => {
    const list = [
      c('b', { createdTime: '2026-12-10T10:05:00.000Z' }),
      c('a'),
      c('x', { discussionId: 'd2', pageId: 'p2', createdTime: '2026-12-10T11:00:00.000Z' }),
    ];
    const t = threads(list, { read: [] }, null);
    expect(t.map((x) => x.id)).toEqual(['d2', 'd1']);
    expect(t[1].comments.map((x) => x.id)).toEqual(['a', 'b']);
    expect(t[1].last.id).toBe('b');
    expect(t[1].pageId).toBe('p1');
  });

  it('non lu : un commentaire pas encore lu, sauf les miens', () => {
    const list = [c('a'), c('mine', { authorId: 'me' })];
    expect(threads(list, { read: ['a'] }, 'me')[0].unread).toBe(false);
    expect(threads(list, { read: [] }, 'me')[0].unread).toBe(true);
    // Sans compte Notion choisi, on ne sait pas lesquels sont les miens.
    expect(threads(list, { read: ['a'] }, null)[0].unread).toBe(true);
  });

  it('mention : un commentaire non lu me mentionne', () => {
    const list = [c('a', { mentions: ['me'] })];
    expect(threads(list, { read: [] }, 'me')[0].mention).toBe(true);
    expect(threads(list, { read: ['a'] }, 'me')[0].mention).toBe(false);
    expect(threads(list, { read: [] }, null)[0].mention).toBe(false);
  });
});

describe('état de lecture', () => {
  it('au départ, tout ce qui existe est lu', () => {
    const list = [c('a'), c('b')];
    expect(threads(list, initialState(list), null)[0].unread).toBe(false);
  });

  it('markRead ajoute sans doublon et oublie les plus anciens au-delà de la limite', () => {
    expect(markRead({ read: ['a', 'b'] }, ['b', 'c'])).toEqual({ read: ['a', 'b', 'c'] });
    const many = Array.from({ length: MAX_READ }, (_, i) => `id${i}`);
    const next = markRead({ read: many }, ['new']);
    expect(next.read).toHaveLength(MAX_READ);
    expect(next.read[0]).toBe('id1');
    expect(next.read.at(-1)).toBe('new');
  });
});

describe('timeAgo', () => {
  const now = Date.parse('2026-12-10T12:00:00.000Z');
  it('formate comme Notion', () => {
    expect(timeAgo('2026-12-10T11:59:40.000Z', now)).toBe('à l’instant');
    expect(timeAgo('2026-12-10T11:55:00.000Z', now)).toBe('il y a 5 min');
    expect(timeAgo('2026-12-10T09:00:00.000Z', now)).toBe('il y a 3 h');
    expect(timeAgo('2026-12-09T08:00:00.000Z', now)).toBe('hier');
    expect(timeAgo('2026-12-04T08:00:00.000Z', now)).toBe('4 déc.');
    expect(timeAgo('2025-12-04T08:00:00.000Z', now)).toBe('4 déc. 2025');
    expect(timeAgo('pas une date', now)).toBe('');
  });
});
