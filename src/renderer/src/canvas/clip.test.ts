import { describe, expect, it } from 'vitest';
import { copiesBounds, copyIds, draftFromCopy, placeCopies, toCopies } from './clip';
import { draftNode } from './editing';
import type { MindmapNode } from '@shared/types';

const node = (id: string, extra: Partial<MindmapNode> = {}): MindmapNode => ({ ...draftNode(id, 0, 0), name: id.toUpperCase(), ...extra });

describe('copier-coller', () => {
  it('un cadre copié emporte ce qu’il contient', () => {
    const boxes = [
      { id: 'f', x: 0, y: 0, width: 300, height: 200, frame: true },
      { id: 'a', x: 20, y: 40, width: 80, height: 30, frame: false },
      { id: 'b', x: 500, y: 0, width: 80, height: 30, frame: false },
    ];
    expect(copyIds(['f'], boxes)).toEqual(['f', 'a']);
    expect(copyIds(['b'], boxes)).toEqual(['b']);
  });
  it('garde style, valeurs, flèches et styles de flèches entre nœuds copiés seulement', () => {
    const nodes = [
      node('a', { links: ['b', 'c'], edgeStyles: { b: { color: 'red' }, c: { color: 'blue' } }, color: 'green', width: 200, height: 90, description: 'Desc', tags: ['x'], props: { Prix: 3, Vide: null } }),
      node('b'),
      node('c'),
    ];
    const [a, b] = toCopies(nodes, ['a', 'b'], new Map([['a', { x: 10.4, y: 20 }]]));
    expect(a).toMatchObject({ key: 'a', name: 'A', x: 10, y: 20, color: 'green', width: 200, links: ['b'], edgeStyles: { b: { color: 'red' } } });
    expect(a.values).toEqual({ Description: 'Desc', Tags: ['x'], Prix: 3 });
    expect(b.links).toEqual([]);
  });
  it('place les copies avec de nouvelles clés, liens renommés', () => {
    const items = toCopies([node('a', { links: ['b'], edgeStyles: { b: { label: 'cause' } } }), node('b', { x: 100, y: 50 })], ['a', 'b'], new Map());
    let n = 0;
    const { items: out, keys } = placeCopies(items, 300, 10, () => `t${++n}`);
    expect(keys).toEqual(new Map([['a', 't1'], ['b', 't2']]));
    expect(out[0]).toMatchObject({ key: 't1', x: 300, y: 10, links: ['t2'], edgeStyles: { t2: { label: 'cause' } } });
    expect(out[1]).toMatchObject({ key: 't2', x: 400, y: 60 });
  });
  it('boîte englobante (tailles mesurées sinon fixées)', () => {
    const items = toCopies([node('a', { x: 0, y: 0 }), node('b', { x: 100, y: 50, width: 60, height: 40 })], ['a', 'b'], new Map());
    expect(copiesBounds(items, new Map([['a', { width: 80, height: 30 }]]))).toEqual({ x: 0, y: 0, width: 160, height: 90 });
  });
  it('nœud provisoire : Description et Tags à leur place', () => {
    const [c] = toCopies([node('a', { description: 'D', tags: ['t'], props: { P: 'v' } })], ['a'], new Map());
    expect(draftFromCopy(c)).toMatchObject({ id: 'a', description: 'D', tags: ['t'], props: { P: 'v' } });
  });
});
