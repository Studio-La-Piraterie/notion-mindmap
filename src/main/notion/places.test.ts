import { describe, expect, it } from 'vitest';
import type { DatabaseObjectResponse, DataSourceObjectResponse } from '@notionhq/client';
import { blockPlaceKind, databaseEntryPlaces, dataSourcePlace, titlePropertyName } from './places';
import { linksProperty, newNodesProperties } from './new-mindmap';

const DS = '42a6f18e-4aec-8154-95db-000b101ff9da';
const ds = (extra: object = {}) =>
  ({
    object: 'data_source',
    id: DS,
    title: [{ plain_text: 'Projets' }],
    parent: { type: 'database_id', database_id: '42a6f18e-4aec-81ed-b554-e826ad378ba7' },
    in_trash: false,
    icon: { type: 'emoji', emoji: '📁' },
    properties: { Projet: { type: 'title' }, Statut: { type: 'status' } },
    ...extra,
  }) as unknown as DataSourceObjectResponse;

describe('endroits où créer une mindmap', () => {
  it('une base devient un endroit « nouvelle ligne » (id = sa data source, lien = la base)', () => {
    expect(dataSourcePlace(ds())).toEqual({
      kind: 'database',
      id: DS,
      title: 'Projets',
      icon: '📁',
      url: 'https://app.notion.com/p/42a6f18e4aec81edb554e826ad378ba7',
    });
  });
  it('base sans titre ni emoji', () => {
    expect(dataSourcePlace(ds({ title: [], icon: null }))).toMatchObject({ title: 'Base sans titre', icon: null });
  });
  it('écarte les bases « Nœuds » des mindmaps, les bases à la corbeille et les bases synchronisées', () => {
    expect(dataSourcePlace(ds({ properties: { ...newNodesProperties(), ...linksProperty(DS) } }))).toBeNull();
    expect(dataSourcePlace(ds({ in_trash: true }))).toBeNull();
    expect(dataSourcePlace(ds({ sync_metadata: { health: null } }))).toBeNull();
  });
  it('trouve la propriété titre, quel que soit son nom', () => {
    expect(titlePropertyName({ Statut: { type: 'status' }, Projet: { type: 'title' } })).toBe('Projet');
    expect(titlePropertyName({})).toBeNull();
  });
});

describe('blocs dans l’arbre des endroits', () => {
  it('sous-page, base, et blocs à explorer seulement s’ils ont un contenu', () => {
    expect(blockPlaceKind({ type: 'child_page' })).toBe('page');
    expect(blockPlaceKind({ type: 'child_database' })).toBe('database');
    expect(blockPlaceKind({ type: 'column_list', has_children: true })).toBe('container');
    expect(blockPlaceKind({ type: 'toggle', has_children: false })).toBeNull();
    expect(blockPlaceKind({ type: 'paragraph', has_children: true })).toBeNull();
  });
});

describe('base lue sans son schéma (arbre)', () => {
  const db = (extra: object = {}) =>
    ({
      object: 'database',
      id: '42a6f18e-4aec-81ed-b554-e826ad378ba7',
      in_trash: false,
      title: [{ plain_text: 'Projets' }],
      icon: { type: 'emoji', emoji: '📁' },
      data_sources: [{ id: DS, name: 'Projets' }],
      ...extra,
    }) as unknown as DatabaseObjectResponse;
  it('une entrée par data source, nommée comme la base', () => {
    expect(databaseEntryPlaces(db(), new Set())).toEqual([
      { kind: 'database', id: DS, title: 'Projets', icon: '📁', url: 'https://app.notion.com/p/42a6f18e4aec81edb554e826ad378ba7' },
    ]);
  });
  it('plusieurs data sources : leur nom est ajouté', () => {
    const two = db({ data_sources: [{ id: DS, name: 'Jeux' }, { id: 'autre', name: 'Films' }] });
    expect(databaseEntryPlaces(two, new Set()).map((p) => p.title)).toEqual(['Projets — Jeux', 'Projets — Films']);
  });
  it('écarte les bases « Nœuds » connues, les data sources synchronisées et les bases à la corbeille', () => {
    expect(databaseEntryPlaces(db(), new Set([DS]))).toEqual([]);
    expect(databaseEntryPlaces(db({ data_sources: [{ id: DS, name: 'x', sync_metadata: {} }] }), new Set())).toEqual([]);
    expect(databaseEntryPlaces(db({ in_trash: true }), new Set())).toEqual([]);
  });
});
