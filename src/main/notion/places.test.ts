import { describe, expect, it } from 'vitest';
import type { DataSourceObjectResponse } from '@notionhq/client';
import { dataSourcePlace, titlePropertyName } from './places';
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
