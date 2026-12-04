import { describe, expect, it } from 'vitest';
import { mergeMulti, resolveWrite, sameValue } from './concurrent';

describe('modifications en même temps', () => {
  it('Tags : les ajouts et retraits des deux sont gardés', () => {
    // J'ajoute « Client », l'autre a ajouté « Urgent » entre-temps.
    expect(mergeMulti(['A', 'Urgent'], ['A'], ['A', 'Client'])).toEqual(['A', 'Urgent', 'Client']);
    // Je retire « A », l'autre a ajouté « B ».
    expect(mergeMulti(['A', 'B'], ['A'], [])).toEqual(['B']);
    // L'autre a déjà retiré ce que je retire : rien ne revient.
    expect(mergeMulti([], ['A'], [])).toEqual([]);
    expect(resolveWrite('multi_select', ['X'], [], ['Y'])).toEqual({ value: ['X', 'Y'] });
  });

  it('texte : pas de conflit si personne d’autre n’a touché, ou s’il a écrit la même chose', () => {
    expect(resolveWrite('text', 'avant', 'avant', 'moi')).toEqual({ value: 'moi' });
    expect(resolveWrite('text', 'moi', 'avant', 'moi')).toEqual({ value: 'moi' });
    expect(resolveWrite('text', null, '', 'moi')).toEqual({ value: 'moi' });
  });

  it('texte, nom, nombre : la mienne est écrite, la sienne est signalée', () => {
    expect(resolveWrite('text', 'lui', 'avant', 'moi')).toEqual({ value: 'moi', theirs: 'lui' });
    expect(resolveWrite('title', 'Nom de Bob', 'Nom', 'Mon nom')).toEqual({ value: 'Mon nom', theirs: 'Nom de Bob' });
    expect(resolveWrite('number', 3, 1, 2)).toEqual({ value: 2, theirs: 3 });
    expect(resolveWrite('text', null, 'avant', 'moi')).toEqual({ value: 'moi', theirs: null });
  });

  it('valeurs égales', () => {
    expect(sameValue(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(sameValue('', null)).toBe(true);
    expect(sameValue(0, null)).toBe(false);
    expect(sameValue(false, null)).toBe(false);
  });
});
