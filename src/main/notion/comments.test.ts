import { describe, expect, it } from 'vitest';
import { toInboxComment, toPeople } from './comments';

describe('toInboxComment', () => {
  it('lit auteur, texte, mentions et discussion', () => {
    const c = toInboxComment(
      {
        id: 'c1',
        discussion_id: 'd1',
        created_time: '2026-12-10T10:00:00.000Z',
        created_by: { id: 'u1' },
        display_name: { resolved_name: ' Alice ' },
        rich_text: [
          { type: 'text', plain_text: 'Salut ' },
          { type: 'mention', plain_text: '@Hugo', mention: { type: 'user', user: { id: 'u2' } } },
          { type: 'mention', plain_text: ' @Hugo', mention: { type: 'user', user: { id: 'u2' } } },
          { type: 'mention', plain_text: ' (page)', mention: { type: 'page' } },
        ],
      },
      'p1',
    );
    expect(c).toEqual({
      id: 'c1',
      discussionId: 'd1',
      pageId: 'p1',
      authorId: 'u1',
      author: 'Alice',
      text: 'Salut @Hugo @Hugo (page)',
      mentions: ['u2'],
      createdTime: '2026-12-10T10:00:00.000Z',
    });
  });

  it('valeurs par défaut, et null si incomplet', () => {
    const c = toInboxComment({ id: 'c1', created_time: '2026-12-10T10:00:00.000Z' }, 'p1');
    expect(c).toMatchObject({ discussionId: 'c1', author: 'Quelqu’un', authorId: '', text: '', mentions: [] });
    expect(toInboxComment({ id: 'c1' }, 'p1')).toBeNull();
    expect(toInboxComment({ created_time: 'x' }, 'p1')).toBeNull();
  });

  it('coupe un texte très long', () => {
    const c = toInboxComment({ id: 'c', created_time: 't', rich_text: [{ plain_text: 'x'.repeat(5000) }] }, 'p');
    expect(c?.text).toHaveLength(2000);
  });
});

describe('toPeople', () => {
  it('garde les personnes, triées par nom', () => {
    expect(
      toPeople([
        { id: 'b', type: 'bot', name: 'Mindmap' },
        { id: 'z', type: 'person', name: 'Zoé' },
        { id: 'h', type: 'person', name: 'Hugo' },
        { id: 'n', type: 'person', name: null },
      ]),
    ).toEqual([
      { id: 'h', name: 'Hugo' },
      { id: 'n', name: 'Sans nom' },
      { id: 'z', name: 'Zoé' },
    ]);
  });
});
