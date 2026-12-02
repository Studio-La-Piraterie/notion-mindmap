import { describe, expect, it } from 'vitest';
import type { PageObjectResponse } from '@notionhq/client';
import { isPageHit, pageHit } from './service';

const page = (parent: object, extra: object = {}) =>
  ({
    object: 'page',
    id: '42a6f18e-4aec-81ed-b554-e826ad378ba7',
    in_trash: false,
    icon: { type: 'emoji', emoji: '📘' },
    parent,
    properties: { Nom: { type: 'title', title: [{ plain_text: 'Doc projet' }] } },
    ...extra,
  }) as unknown as PageObjectResponse;

describe('recherche de pages pour un raccourci', () => {
  it('donne titre, icône et lien de la page', () => {
    expect(pageHit(page({ type: 'page_id', page_id: 'x' }))).toEqual({
      id: '42a6f18e-4aec-81ed-b554-e826ad378ba7',
      title: 'Doc projet',
      icon: '📘',
      url: 'https://app.notion.com/p/42a6f18e4aec81edb554e826ad378ba7',
    });
  });
  it('écarte les nœuds de la mindmap ouverte et les pages à la corbeille', () => {
    expect(isPageHit(page({ type: 'data_source_id', data_source_id: 'ds' }), 'ds')).toBe(false);
    expect(isPageHit(page({ type: 'data_source_id', data_source_id: 'autre' }), 'ds')).toBe(true);
    expect(isPageHit(page({ type: 'page_id', page_id: 'x' }, { in_trash: true }))).toBe(false);
  });
});
