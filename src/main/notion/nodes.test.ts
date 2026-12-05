import { describe, expect, it } from 'vitest';
import { pageToNode, type RawPage } from './nodes';

const page = (properties: Record<string, unknown>, extra: Partial<RawPage> = {}): RawPage => ({
  id: '42a6f18e-4aec-81ed-b554-e826ad378ba7',
  last_edited_time: '2026-12-02T14:44:00.000Z',
  icon: null,
  properties,
  ...extra,
});

describe('pageToNode', () => {
  it('lit toutes les propriétés d’un nœud', () => {
    const { node, linksTruncated } = pageToNode(
      page(
        {
          Nom: { id: 'title', type: 'title', title: [{ plain_text: 'Idée ' }, { plain_text: 'A' }] },
          Type: { id: 't', type: 'select', select: { name: 'Page', color: 'blue' } },
          Cible: { id: 'c', type: 'url', url: null },
          X: { id: 'x', type: 'number', number: 320 },
          Y: { id: 'y', type: 'number', number: -120 },
          Couleur: { id: 'k', type: 'select', select: { name: 'Jaune', color: 'yellow' } },
          Liens: { id: 'l', type: 'relation', relation: [{ id: 'b' }, { id: 'c' }], has_more: false },
        },
        { icon: { type: 'emoji', emoji: '💡' } },
      ),
    );
    expect(node).toMatchObject({
      name: 'Idée A',
      kind: 'page',
      target: null,
      x: 320,
      y: -120,
      color: 'yellow',
      links: ['b', 'c'],
      icon: '💡',
      url: 'https://app.notion.com/p/42a6f18e4aec81edb554e826ad378ba7',
    });
    expect(linksTruncated).toBeNull();
  });

  it('reconnaît un raccourci et sa cible', () => {
    const { node } = pageToNode(
      page({
        Nom: { type: 'title', title: [{ plain_text: 'Vers la doc' }] },
        Type: { type: 'select', select: { name: 'Raccourci' } },
        Cible: { type: 'url', url: 'https://www.notion.so/abc' },
      }),
    );
    expect(node.kind).toBe('shortcut');
    expect(node.target).toBe('https://www.notion.so/abc');
  });

  it('tolère une ligne incomplète (ajoutée à la main dans Notion)', () => {
    const { node } = pageToNode(page({ Nom: { type: 'title', title: [] }, X: { type: 'number', number: null } }));
    expect(node).toMatchObject({ name: '', kind: 'page', x: null, y: null, color: null, links: [] });
  });

  it('traite la couleur « default » comme aucune couleur', () => {
    const { node } = pageToNode(page({ Couleur: { type: 'select', select: { name: 'Défaut', color: 'default' } } }));
    expect(node.color).toBeNull();
  });

  it('signale des liens tronqués par l’API', () => {
    const { linksTruncated } = pageToNode(page({ Liens: { id: 'l%3D', type: 'relation', relation: [], has_more: true } }));
    expect(linksTruncated).toEqual({ propertyId: 'l%3D' });
  });
});

describe('pageToNode — styles', () => {
  const ID = '42a6f18e-4aec-81ed-b554-e826ad378ba7';
  it('lit forme, taille, taille du texte et styles des flèches', () => {
    const json = JSON.stringify({ [ID]: { color: 'red', label: 'cause' } });
    const { node } = pageToNode(
      page({
        Type: { type: 'select', select: { name: 'Texte' } },
        Forme: { type: 'select', select: { name: 'Losange' } },
        Largeur: { type: 'number', number: 220.6 },
        Hauteur: { type: 'number', number: 90 },
        'Taille du texte': { type: 'number', number: 24 },
        'Style des liens': { type: 'rich_text', rich_text: [{ plain_text: json.slice(0, 10) }, { plain_text: json.slice(10) }] },
      }),
    );
    expect(node).toMatchObject({ kind: 'text', shape: 'diamond', width: 221, height: 90, fontSize: 24, edgeStyles: { [ID]: { color: 'red', label: 'cause' } } });
  });
  it('lit le type Cadre', () => {
    expect(pageToNode(page({ Type: { type: 'select', select: { name: 'Cadre' } } })).node.kind).toBe('frame');
    expect(pageToNode(page({ Type: { type: 'select', select: { name: 'Autre' } } })).node.kind).toBe('page');
  });
  it('ignore des valeurs absurdes', () => {
    const { node } = pageToNode(
      page({ Largeur: { type: 'number', number: -5 }, 'Taille du texte': { type: 'number', number: 9999 }, Forme: { type: 'select', select: { name: '???' } } }),
    );
    expect(node).toMatchObject({ width: null, fontSize: null, shape: null, edgeStyles: {} });
  });
});
