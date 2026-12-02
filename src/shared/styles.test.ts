import { describe, expect, it } from 'vitest';
import { canonicalId, cleanEdgeStyles, cleanEdgeStyleSet, edgeLook, mergeEdgeStyles, parseEdgeStyles, patchEdgeStyle, shapeFromLabel } from './styles';

const A = '42a6f18e-4aec-81ed-b554-e826ad378ba7';

describe('styles des flèches', () => {
  it('ne garde que les champs valides, et les IDs Notion', () => {
    const s = cleanEdgeStyles({
      [A.replace(/-/g, '')]: { color: 'red', line: 'dashed', dir: 'both', head: 'open', label: '  oui ', bad: 1 },
      'pas-un-id': { color: 'red' },
      [A.replace('42', '43')]: { color: 'fuchsia', line: 'wavy' },
    });
    expect(s).toEqual({ [A]: { color: 'red', line: 'dashed', dir: 'both', head: 'open', label: 'oui' } });
  });

  it('lit un JSON abîmé sans planter', () => {
    expect(parseEdgeStyles('{"oups"')).toEqual({});
    expect(parseEdgeStyles('')).toEqual({});
    expect(parseEdgeStyles('[1,2]')).toEqual({});
  });

  it('applique une modification et retire les valeurs par défaut', () => {
    const s = patchEdgeStyle({ color: 'blue', line: 'dotted' }, { line: 'solid', dir: 'none' });
    expect(s).toEqual({ color: 'blue', dir: 'none' });
    expect(patchEdgeStyle(s!, { color: null, dir: 'forward' })).toBeNull();
    expect(patchEdgeStyle(undefined, { label: 'pourquoi' })).toEqual({ label: 'pourquoi' });
    expect(patchEdgeStyle({ label: 'x' }, { label: '' })).toBeNull();
  });

  it("complète les valeurs par défaut pour l'affichage", () => {
    expect(edgeLook(undefined)).toEqual({ color: null, line: 'solid', dir: 'forward', head: 'filled', label: '' });
  });
});

describe('divers', () => {
  it('reconnaît une forme par son libellé Notion', () => {
    expect(shapeFromLabel('losange')).toBe('diamond');
    expect(shapeFromLabel('Post-it')).toBe('sticky');
    expect(shapeFromLabel('Étoile')).toBeNull();
  });
  it('normalise un ID Notion', () => {
    expect(canonicalId(A.replace(/-/g, '').toUpperCase())).toBe(A);
    expect(canonicalId('tmp-123')).toBeNull();
  });
});

describe('changements de styles de flèches', () => {
  const A = '42a6f18e-4aec-81fd-a03b-c476614b3af6';
  it('nettoie : IDs canoniques, null gardé, style invalide = défaut', () => {
    expect(cleanEdgeStyleSet({ [A.replace(/-/g, '')]: { color: 'red', bad: 1 }, pasunid: { color: 'red' }, [A.replace('42', '43')]: null })).toEqual({
      [A]: { color: 'red' },
      [A.replace('42', '43')]: null,
    });
  });
  it("fusionne avec les styles relus dans Notion (ceux des autres flèches restent)", () => {
    expect(mergeEdgeStyles({ a: { color: 'red' }, b: { line: 'dashed' } }, { a: null, c: { dir: 'both' } })).toEqual({ b: { line: 'dashed' }, c: { dir: 'both' } });
  });
});
