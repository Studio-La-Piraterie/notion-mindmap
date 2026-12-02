import { describe, expect, it } from 'vitest';
import type { MindmapNode } from '@shared/types';
import { mergeEdges, mergeNodes, toFlow, UNPLACED_GAP_X, UNPLACED_STEP_Y } from './flow';

const n = (id: string, x: number | null, y: number | null, links: string[] = []): MindmapNode => ({
  id,
  name: id,
  kind: 'page',
  target: null,
  x,
  y,
  color: null,
  links,
  icon: null,
  url: `https://app.notion.com/p/${id}`,
  lastEditedTime: '2026-12-02T00:00:00.000Z',
});

describe('toFlow', () => {
  it('garde les positions et crée une arête par lien', () => {
    const g = toFlow([n('r', 0, 0, ['a', 'b']), n('a', 320, -120), n('b', 320, 120)]);
    expect(g.nodes.map((x) => x.position)).toEqual([{ x: 0, y: 0 }, { x: 320, y: -120 }, { x: 320, y: 120 }]);
    expect(g.edges.map((e) => [e.source, e.target])).toEqual([['r', 'a'], ['r', 'b']]);
    expect(g.unplaced).toBe(0);
  });

  it('ignore les liens vers des nœuds absents, vers soi-même et les doublons', () => {
    const g = toFlow([n('r', 0, 0, ['a', 'a', 'r', 'hors-base']), n('a', 10, 10)]);
    expect(g.edges).toHaveLength(1);
  });

  it('place les nœuds sans position en colonne à droite', () => {
    const g = toFlow([n('r', 0, -50), n('a', 400, 100), n('p', null, null), n('q', 5, null)]);
    expect(g.unplaced).toBe(2);
    expect(g.nodes[2].position).toEqual({ x: 400 + UNPLACED_GAP_X, y: -50 });
    expect(g.nodes[3].position).toEqual({ x: 400 + UNPLACED_GAP_X, y: -50 + UNPLACED_STEP_Y });
  });

  it('gère une mindmap où aucun nœud n’est placé', () => {
    const g = toFlow([n('p', null, null), n('q', null, null)]);
    expect(g.nodes.map((x) => x.position)).toEqual([{ x: 0, y: 0 }, { x: 0, y: UNPLACED_STEP_Y }]);
  });
});

describe('mergeNodes / mergeEdges', () => {
  it('garde la sélection et la taille mesurée, sélectionne le nœud en cours de saisie', () => {
    const prev = toFlow([n('a', 0, 0), n('b', 10, 10)]).nodes.map((x) => (x.id === 'a' ? { ...x, selected: true, measured: { width: 100, height: 40 } } : x));
    const next = mergeNodes(toFlow([n('a', 5, 5), n('b', 10, 10), n('c', 0, 0)], 'c').nodes, prev);
    expect(next.map((x) => [x.id, x.selected])).toEqual([['a', true], ['b', false], ['c', true]]);
    expect(next[0].measured).toEqual({ width: 100, height: 40 });
    expect(next[0].position).toEqual({ x: 5, y: 5 });
  });
  it("reprend la taille d'un nœud provisoire devenu vrai nœud", () => {
    const prev = toFlow([n('tmp-1', 0, 0)]).nodes.map((x) => ({ ...x, measured: { width: 80, height: 36 } }));
    const next = mergeNodes(toFlow([n('real', 0, 0)]).nodes, prev, new Map([['tmp-1', 'real']]));
    expect(next[0].measured).toEqual({ width: 80, height: 36 });
  });
  it('applique la taille fixée et le style des flèches', () => {
    const a = { ...n('a', 0, 0, ['b']), width: 200, height: 80, edgeStyles: { b: { color: 'red' as const, dir: 'both' as const, head: 'open' as const } } };
    const g = toFlow([a, n('b', 300, 0)]);
    expect(g.nodes[0]).toMatchObject({ width: 200, height: 80 });
    expect(g.nodes[1].width).toBeUndefined();
    expect(g.edges[0].markerEnd).toMatchObject({ type: 'arrow', color: '#e03e3e' });
    expect(g.edges[0].markerStart).toMatchObject({ type: 'arrow' });
  });
  it("flèche par défaut : pointe pleine vers l'enfant, rien au départ", () => {
    const g = toFlow([n('a', 0, 0, ['b']), n('b', 1, 1)]);
    expect(g.edges[0].markerEnd).toMatchObject({ type: 'arrowclosed' });
    expect(g.edges[0].markerStart).toBeUndefined();
  });
  it('garde la sélection des flèches', () => {
    const g = toFlow([n('a', 0, 0, ['b']), n('b', 1, 1)]);
    const prev = g.edges.map((e) => ({ ...e, selected: true }));
    expect(mergeEdges(g.edges, prev)[0].selected).toBe(true);
  });
});
