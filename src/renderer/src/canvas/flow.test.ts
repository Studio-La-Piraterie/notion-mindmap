import { describe, expect, it } from 'vitest';
import type { MindmapNode } from '@shared/types';
import { toFlow, UNPLACED_GAP_X, UNPLACED_STEP_Y } from './flow';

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
