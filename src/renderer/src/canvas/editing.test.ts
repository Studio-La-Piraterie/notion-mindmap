import { describe, expect, it } from 'vitest';
import type { MindmapData, MindmapNode } from '@shared/types';
import {
  addLink,
  addNode,
  childPosition,
  draftNode,
  isTemp,
  moveNodes,
  newTempId,
  removeLinks,
  removeNodes,
  renameNode,
  replaceTemp,
  resizeNode,
  savedEdgeStyles,
  savedLinks,
  styleEdges,
  styleNodes,
} from './editing';

const node = (id: string, links: string[] = [], x: number | null = 0, y: number | null = 0): MindmapNode => ({
  ...draftNode(id, 0, 0),
  name: id,
  links,
  x,
  y,
});
const data = (...nodes: MindmapNode[]): MindmapData => ({ dataSourceId: 'ds', nodes, fetchedAt: '' });
const get = (d: MindmapData, id: string) => d.nodes.find((n) => n.id === id)!;

describe('édition locale', () => {
  it('ajoute un nœud et le relie à son parent', () => {
    const d = addNode(node('c'), 'a')(data(node('a', ['b']), node('b')));
    expect(get(d, 'a').links).toEqual(['b', 'c']);
    expect(d.nodes.map((n) => n.id)).toEqual(['a', 'b', 'c']);
  });

  it('supprime des nœuds et les flèches qui les visent', () => {
    const d = removeNodes(['b'])(data(node('a', ['b', 'c']), node('b'), node('c')));
    expect(d.nodes.map((n) => n.id)).toEqual(['a', 'c']);
    expect(get(d, 'a').links).toEqual(['c']);
  });

  it('renomme, déplace (positions arrondies)', () => {
    let d = renameNode('a', 'Nouveau')(data(node('a'), node('b')));
    d = moveNodes([{ id: 'b', x: 10.6, y: -3.2 }])(d);
    expect(get(d, 'a').name).toBe('Nouveau');
    expect([get(d, 'b').x, get(d, 'b').y]).toEqual([11, -3]);
  });

  it('ajoute une flèche sans doublon et en retire', () => {
    let d = addLink('a', 'b')(data(node('a'), node('b')));
    d = addLink('a', 'b')(d);
    expect(get(d, 'a').links).toEqual(['b']);
    expect(get(removeLinks('a', ['b'])(d), 'a').links).toEqual([]);
  });

  it('remplace un nœud provisoire par le vrai, y compris dans les liens', () => {
    const tmp = newTempId();
    expect(isTemp(tmp)).toBe(true);
    const d = replaceTemp(tmp, { ...node('real'), name: 'Créé' })(data(node('a', [tmp]), { ...node(tmp), name: 'Créé' }));
    expect(get(d, 'a').links).toEqual(['real']);
    expect(get(d, 'real').name).toBe('Créé');
    expect(savedLinks(data(node('a', ['b', tmp])), 'a')).toEqual(['b']);
  });

  it('place un enfant à droite du parent, sous ses frères', () => {
    const parent = node('p', ['c1', 'c2'], 0, 0);
    const d = data(parent, node('c1', [], 300, -50), node('c2', [], 300, 40));
    expect(childPosition(d, parent, { x: 0, y: 0 }, 120)).toEqual({ x: 300, y: 110 });
    const alone = node('q', [], 0, 0);
    expect(childPosition(data(alone), alone, { x: 0, y: 0 }, 120)).toEqual({ x: 210, y: 0 });
  });
});

describe('styles locaux', () => {
  it("stylise des flèches et retire le style d'une flèche supprimée", () => {
    let d = data(node('a', ['b', 'c']), node('b'), node('c'));
    d = styleEdges(
      [
        { source: 'a', target: 'b' },
        { source: 'a', target: 'c' },
      ],
      { color: 'red' },
    )(d);
    expect(get(d, 'a').edgeStyles).toEqual({ b: { color: 'red' }, c: { color: 'red' } });
    d = styleEdges([{ source: 'a', target: 'b' }], { color: null })(d);
    expect(get(d, 'a').edgeStyles).toEqual({ c: { color: 'red' } });
    d = removeLinks('a', ['c'])(d);
    expect(get(d, 'a')).toMatchObject({ links: ['b'], edgeStyles: {} });
  });
  it("n'écrit pas le style d'une flèche vers un nœud provisoire", () => {
    const d = data({ ...node('a', ['b', 'tmp-1']), edgeStyles: { b: { color: 'red' }, 'tmp-1': { color: 'blue' } } });
    expect(savedEdgeStyles(d, 'a')).toEqual({ b: { color: 'red' } });
  });
  it("garde le style d'un post-it quand il devient un vrai nœud", () => {
    const d = data(draftNode('tmp-1', 0, 0, 'page', { shape: 'sticky', width: 160, height: 160 }));
    const real = { ...node('real'), shape: null, width: null, height: null };
    expect(get(replaceTemp('tmp-1', real)(d), 'real')).toMatchObject({ shape: 'sticky', width: 160, height: 160 });
  });
  it('redimensionne et stylise des nœuds', () => {
    let d = data(node('a'), node('b'));
    d = resizeNode('a', { x: -10.2, y: 5, width: 200.4, height: 90 })(d);
    d = styleNodes(['a', 'b'], { color: 'blue', shape: 'ellipse' })(d);
    expect(get(d, 'a')).toMatchObject({ x: -10, y: 5, width: 200, height: 90, color: 'blue', shape: 'ellipse' });
    expect(get(d, 'b')).toMatchObject({ color: 'blue', shape: 'ellipse' });
  });
});
