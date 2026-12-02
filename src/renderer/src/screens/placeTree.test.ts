import { describe, expect, it } from 'vitest';
import type { PlaceNode } from '@shared/types';
import { treeRows, type ChildrenState } from './placeTree';

const page = (id: string, hasChildren = true): PlaceNode => ({ kind: 'page', id, title: id, icon: null, url: '', hasChildren });
const base = (id: string): PlaceNode => ({ kind: 'database', id, title: id, icon: null, url: '', hasChildren: true });
const k = (id: string) => 'page:' + id;
const show = (rows: ReturnType<typeof treeRows>) =>
  rows.map((r) => '  '.repeat(r.depth) + (r.type === 'node' ? (r.expandable ? (r.open ? '▾ ' : '▸ ') : '· ') + r.node.id : `(${r.type})`));

describe('arbre des endroits', () => {
  const root = page('racine');
  it('page racine dépliée, enfants en cours de lecture', () => {
    expect(show(treeRows(root, new Set([k('racine')]), new Map()))).toEqual(['▾ racine', '  (loading)']);
  });
  it('sous-pages et bases (dépliables : leurs lignes) ; une page sans contenu ne se déplie pas', () => {
    const children = new Map<string, ChildrenState>([
      [k('racine'), [page('A'), page('vide', false), base('Projets')]],
      [k('A'), [page('A1')]],
      ['database:Projets', [page('The crossing')]],
    ]);
    expect(show(treeRows(root, new Set([k('racine'), k('A'), 'database:Projets']), children))).toEqual([
      '▾ racine',
      '  ▾ A',
      '    ▸ A1',
      '  · vide',
      '  ▾ Projets',
      '    ▸ The crossing',
    ]);
  });
  it('page repliée : ses enfants ne s’affichent pas ; liste vide et erreur signalées', () => {
    const children = new Map<string, ChildrenState>([
      [k('racine'), [page('A'), page('B')]],
      [k('A'), []],
      [k('B'), { error: 'Notion injoignable' }],
    ]);
    expect(show(treeRows(root, new Set([k('racine'), k('A'), k('B')]), children))).toEqual(['▾ racine', '  ▾ A', '    (empty)', '  ▾ B', '    (error)']);
    expect(show(treeRows(root, new Set(), children))).toEqual(['▸ racine']);
  });
  it('une page qui se contiendrait elle-même ne boucle pas', () => {
    const children = new Map<string, ChildrenState>([[k('racine'), [page('racine')]]]);
    expect(show(treeRows(root, new Set([k('racine')]), children))).toEqual(['▾ racine', '  · racine']);
  });
});
