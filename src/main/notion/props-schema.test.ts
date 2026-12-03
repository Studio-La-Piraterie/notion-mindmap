import { describe, expect, it } from 'vitest';
import { addOptionsUpdate, newPropConfig, readSchema, readValues, valuePayload } from './props-schema';
import { propDescription } from '@shared/props';

describe('readSchema', () => {
  it('Tags + seules les propriétés marquées par l’app, de type géré', () => {
    const schema = readSchema({
      Nom: { type: 'title' },
      Tags: { type: 'multi_select', multi_select: { options: [{ id: '1', name: 'Visuel', color: 'brown' }, { name: 'X', color: 'weird' }] } },
      Avancement: { type: 'status', description: propDescription(true), status: { options: [{ name: 'Fini', color: 'green' }] } },
      Budget: { type: 'number', description: propDescription(false) },
      'À la main': { type: 'number', description: null },
      Personne: { type: 'people', description: propDescription(false) },
      Couleur: { type: 'select', description: propDescription(false), select: { options: [] } },
    });
    expect(schema.tags).toEqual([{ name: 'Visuel', color: 'brown' }, { name: 'X', color: 'default' }]);
    expect(schema.props).toEqual([
      { name: 'Avancement', type: 'status', options: [{ name: 'Fini', color: 'green' }], hidden: true },
      { name: 'Budget', type: 'number', options: [], hidden: false },
    ]);
  });
});

describe('readValues', () => {
  it('lit Description, Tags et les autres propriétés gérées', () => {
    const v = readValues({
      Nom: { type: 'title', title: [] },
      Description: { type: 'rich_text', rich_text: [{ plain_text: 'Réf ' }, { plain_text: 'visuelle' }] },
      Tags: { type: 'multi_select', multi_select: [{ name: 'Visuel' }] },
      Avancement: { type: 'status', status: { name: 'Need Review' } },
      Budget: { type: 'number', number: 12 },
      Fait: { type: 'checkbox', checkbox: true },
      Le: { type: 'date', date: { start: '2026-12-03' } },
      Site: { type: 'url', url: null },
      Gens: { type: 'people', people: [] },
      X: { type: 'number', number: 3 },
    });
    expect(v.description).toBe('Réf visuelle');
    expect(v.tags).toEqual(['Visuel']);
    expect(v.props).toEqual({ Avancement: 'Need Review', Budget: 12, Fait: true, Le: '2026-12-03', Site: null });
  });
  it('base sans Description ni Tags', () => {
    expect(readValues({})).toEqual({ description: null, tags: [], props: {} });
  });
});

describe('écritures', () => {
  it('valeurs', () => {
    expect(valuePayload('text', 'a')).toEqual({ rich_text: [{ type: 'text', text: { content: 'a' } }] });
    expect(valuePayload('text', null)).toEqual({ rich_text: [] });
    expect(valuePayload('status', 'Fini')).toEqual({ status: { name: 'Fini' } });
    expect(valuePayload('select', null)).toEqual({ select: null });
    expect(valuePayload('multi_select', ['A'])).toEqual({ multi_select: [{ name: 'A' }] });
    expect(valuePayload('date', '2026-12-03')).toEqual({ date: { start: '2026-12-03' } });
    expect(valuePayload('checkbox', false)).toEqual({ checkbox: false });
  });
  it('nouvelle propriété marquée', () => {
    expect(newPropConfig('number')).toEqual({ type: 'number', number: { format: 'number' }, description: propDescription(false) });
    expect((newPropConfig('status') as { status: { options: unknown[] } }).status.options).toHaveLength(3);
    expect(newPropConfig('text')).toMatchObject({ type: 'rich_text', rich_text: {} });
  });
  it('ajout d’options en gardant les existantes', () => {
    const up = addOptionsUpdate({ type: 'status', status: { options: [{ id: 's1', name: 'Fini', color: 'green' }] } }, ['Revue'], () => 'yellow');
    expect(up).toEqual({ status: { options: [{ id: 's1', name: 'Fini', color: 'green' }, { name: 'Revue', color: 'yellow' }] } });
  });
});
