import { describe, expect, it } from 'vitest';
import type { MindmapData, MindmapNode } from '@shared/types';
import { draftNode } from './editing';
import { deleteStep, edgeStylesBefore, History, mapOpIds, opPatch, styleBefore, type Op } from './history';

const node = (id: string, links: string[] = [], extra: Partial<MindmapNode> = {}): MindmapNode => ({ ...draftNode(id, 0, 0), name: id, links, ...extra });
const data = (...nodes: MindmapNode[]): MindmapData => ({ dataSourceId: 'ds', nodes, fetchedAt: '' });
const get = (d: MindmapData, id: string) => d.nodes.find((n) => n.id === id)!;
const run = (d: MindmapData, ops: Op[], graveyard = new Map<string, MindmapNode>()) => ops.reduce((acc, op) => opPatch(op, graveyard)(acc), d);

describe('historique', () => {
  it('annule et rétablit dans l’ordre, et oublie le futur après une nouvelle action', () => {
    const h = new History();
    const a = { undo: [{ t: 'rename' as const, id: 'a', name: '1' }], redo: [{ t: 'rename' as const, id: 'a', name: '2' }] };
    const b = { undo: [{ t: 'rename' as const, id: 'b', name: '1' }], redo: [{ t: 'rename' as const, id: 'b', name: '2' }] };
    h.record(a);
    h.record(b);
    expect(h.undo()).toBe(b.undo);
    expect(h.canRedo).toBe(true);
    expect(h.redo()).toBe(b.redo);
    h.undo();
    h.record(a);
    expect(h.canRedo).toBe(false);
    expect(h.undo()).toBe(a.undo);
    expect(h.undo()).toBe(a.undo);
    expect(h.undo()).toBeNull();
  });

  it('remet le style et la taille d’avant (null = défaut)', () => {
    const d = data(node('a', [], { color: 'red', x: 5, y: 6 }), node('b'));
    expect(styleBefore(d, ['a', 'b'], { color: 'blue' })).toEqual([
      { id: 'a', color: 'red' },
      { id: 'b', color: null },
    ]);
    expect(styleBefore(d, ['a'], { x: 0, y: 0, width: 100, height: 50 })).toEqual([{ id: 'a', x: 5, y: 6, width: null, height: null }]);
    const back = run(data(node('a', [], { color: 'blue', width: 100 })), [{ t: 'style', patches: [{ id: 'a', color: 'red', width: null }] }]);
    expect(get(back, 'a')).toMatchObject({ color: 'red', width: null });
  });

  it('ajoute et retire des liens sans toucher aux autres', () => {
    const d = data(node('a', ['b', 'x']), node('b'), node('c'));
    const out = run(d, [{ t: 'links', id: 'a', add: ['c', 'a'], remove: ['b'] }]);
    expect(get(out, 'a').links).toEqual(['x', 'c']);
  });

  it('style des flèches : avant / après, null = défaut', () => {
    const d = data(node('a', ['b', 'c'], { edgeStyles: { b: { color: 'red' } } }), node('b'), node('c'));
    const before = edgeStylesBefore(d, [
      { source: 'a', target: 'b' },
      { source: 'a', target: 'c' },
    ]);
    expect(before).toEqual([{ t: 'edgeStyles', id: 'a', set: { b: { color: 'red' }, c: null } }]);
    const changed = run(d, [{ t: 'edgeStyles', id: 'a', set: { b: null, c: { line: 'dashed' } } }]);
    expect(get(changed, 'a').edgeStyles).toEqual({ c: { line: 'dashed' } });
    expect(get(run(changed, before), 'a').edgeStyles).toEqual({ b: { color: 'red' } });
  });

  it('supprimer puis annuler remet les nœuds, les flèches entrantes et les flèches choisies', () => {
    const d = data(node('p', ['g', 'k'], { edgeStyles: { k: { color: 'red' } } }), node('g', ['k']), node('k'));
    const step = deleteStep(d, ['g'], [{ source: 'p', target: 'k' }]);
    const graveyard = new Map([['g', get(d, 'g')]]);
    const deleted = run(d, step.redo, graveyard);
    expect(deleted.nodes.map((n) => n.id)).toEqual(['p', 'k']);
    expect(get(deleted, 'p')).toMatchObject({ links: [], edgeStyles: {} });
    const back = run(deleted, step.undo, graveyard);
    expect(back.nodes.map((n) => n.id).sort()).toEqual(['g', 'k', 'p']);
    expect(get(back, 'p').links.sort()).toEqual(['g', 'k']);
    expect(get(back, 'p').edgeStyles).toEqual({ k: { color: 'red' } });
    expect(get(back, 'g').links).toEqual(['k']);
  });

  it('restaurer un nœud déjà présent ne le duplique pas', () => {
    const d = data(node('a'));
    expect(run(d, [{ t: 'restore', ids: ['a'] }], new Map([['a', node('a')]])).nodes).toHaveLength(1);
  });

  it('remplace les IDs provisoires par les vrais', () => {
    const f = (id: string) => (id === 'tmp-1' ? 'real' : id);
    expect(mapOpIds({ t: 'links', id: 'p', add: ['tmp-1'], remove: [] }, f)).toEqual({ t: 'links', id: 'p', add: ['real'], remove: [] });
    expect(mapOpIds({ t: 'trash', ids: ['tmp-1'] }, f)).toEqual({ t: 'trash', ids: ['real'] });
    expect(mapOpIds({ t: 'edgeStyles', id: 'p', set: { 'tmp-1': null } }, f)).toEqual({ t: 'edgeStyles', id: 'p', set: { real: null } });
  });
});
