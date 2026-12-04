import { describe, expect, it } from 'vitest';
import { conflictMessage, shortValue } from './editing';
import { History } from './history';

describe('conflit : message', () => {
  it('nomme le champ, le nœud, la personne et sa version', () => {
    expect(conflictMessage('Idée', [{ name: 'Description', theirs: 'Sa description' }], ['Bob'])).toBe(
      '« Description » de « Idée » avait été modifié(e) par Bob en même temps (sa version : « Sa description »). Ta version l’a remplacée ; Ctrl+Z remet la sienne.',
    );
    expect(conflictMessage('', [{ name: 'Statut', theirs: null }, { name: 'Prix', theirs: 3 }], [])).toContain(
      '« Statut », « Prix » de « Sans titre » avaient été modifiées par quelqu’un d’autre en même temps (sa version : Statut : vide ; Prix : « 3 »)',
    );
  });
  it('valeurs raccourcies', () => {
    expect(shortValue('x'.repeat(80))).toBe(`« ${'x'.repeat(59)}… »`);
    expect(shortValue(true)).toBe('cochée');
    expect(shortValue(['A', 'B'])).toBe('« A, B »');
  });
});

describe('conflit : Ctrl+Z remet la version de l’autre', () => {
  it('nom', () => {
    const h = new History();
    h.record({ undo: [{ t: 'rename', id: 'n', name: 'Avant', base: 'Moi' }], redo: [{ t: 'rename', id: 'n', name: 'Moi', base: 'Avant' }] });
    expect(h.theirsOnUndo('n', { name: 'Bob' })).toBe(true);
    expect(h.undo()).toEqual([{ t: 'rename', id: 'n', name: 'Bob', base: 'Moi' }]);
  });
  it('valeurs : seules celles en conflit changent, l’étape la plus récente', () => {
    const h = new History();
    h.record({ undo: [{ t: 'values', id: 'n', values: { Description: 'v0' } }], redo: [{ t: 'values', id: 'n', values: { Description: 'v1' } }] });
    h.record({
      undo: [{ t: 'values', id: 'n', values: { Description: 'v1', Prix: 1 }, base: { Description: 'v2', Prix: 2 } }],
      redo: [{ t: 'values', id: 'n', values: { Description: 'v2', Prix: 2 }, base: { Description: 'v1', Prix: 1 } }],
    });
    expect(h.theirsOnUndo('n', { values: { Description: 'Bob' } })).toBe(true);
    expect(h.undo()).toEqual([{ t: 'values', id: 'n', values: { Description: 'Bob', Prix: 1 }, base: { Description: 'v2', Prix: 2 } }]);
    expect(h.undo()).toEqual([{ t: 'values', id: 'n', values: { Description: 'v0' } }]);
    expect(h.theirsOnUndo('autre', { name: 'x' })).toBe(false);
  });
});
