import { describe, expect, it } from 'vitest';
import { COLORS, COLOR_LABELS, type ColorName } from '@shared/styles';
import { applyLinkDelta, edgeStylesProps, newNodeProps, nodeStyleProps, textChunks } from './writes';

const colors = Object.fromEntries(COLORS.map((c) => [c, COLOR_LABELS[c]])) as Record<ColorName, string>;
const ID = '42a6f18e-4aec-81ed-b554-e826ad378ba7';

describe('écritures de style', () => {
  it("n'écrit que les champs modifiés", () => {
    expect(nodeStyleProps({ id: ID, color: 'green', shape: null }, colors)).toEqual({
      Couleur: { select: { name: 'Vert' } },
      Forme: { select: null },
    });
    expect(nodeStyleProps({ id: ID, x: 10.4, y: -3.6, width: 200.2, height: 80 }, colors)).toEqual({
      X: { number: 10 },
      Y: { number: -4 },
      Largeur: { number: 200 },
      Hauteur: { number: 80 },
    });
    expect(nodeStyleProps({ id: ID, width: null, height: null, fontSize: 24 }, colors)).toEqual({
      Largeur: { number: null },
      Hauteur: { number: null },
      'Taille du texte': { number: 24 },
    });
  });

  it('crée un texte libre avec le type « Texte »', () => {
    expect(newNodeProps('Note', 0, 0, 'text').Type).toEqual({ select: { name: 'Texte' } });
  });

  it('crée un raccourci avec sa cible', () => {
    const p = newNodeProps('Doc', 1, 2, 'shortcut', 'https://app.notion.com/p/abc');
    expect(p.Type).toEqual({ select: { name: 'Raccourci' } });
    expect(p).toMatchObject({ Cible: { url: 'https://app.notion.com/p/abc' } });
    expect(newNodeProps('Nœud', 0, 0)).not.toHaveProperty('Cible');
  });

  it('découpe un long texte sans couper un emoji', () => {
    const text = 'a'.repeat(1999) + '😀' + 'b';
    const chunks = textChunks(text);
    expect(chunks.join('')).toBe(text);
    expect(chunks[0]).toHaveLength(1999);
    expect(chunks.every((c) => c.length <= 2000)).toBe(true);
  });

  it('écrit les styles de flèches en JSON, ou vide', () => {
    const p = edgeStylesProps({ [ID]: { color: 'red' } })['Style des liens'].rich_text;
    expect(JSON.parse(p.map((t) => t.text.content).join(''))).toEqual({ [ID]: { color: 'red' } });
    expect(edgeStylesProps({})['Style des liens'].rich_text).toEqual([]);
  });
});

describe('liens par différence', () => {
  const A = '42a6f18e-4aec-81fd-a03b-c476614b3af6';
  it("garde les flèches ajoutées par quelqu'un d'autre", () => {
    expect(applyLinkDelta(['x', 'autre'], ['y'], ['x'])).toEqual(['autre', 'y']);
  });
  it('sans doublon (même écrit autrement) ni flèche vers soi-même', () => {
    expect(applyLinkDelta([A], [A.replace(/-/g, ''), 'b', 'b', 'self'], [], 'self')).toEqual([A, 'b']);
  });
});
