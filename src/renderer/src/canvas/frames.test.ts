import { describe, expect, it } from 'vitest';
import { carried, frameAround, FRAME_PADDING, FRAME_Z, isIn, type Box } from './frames';
import { toFlow } from './flow';
import { draftNode } from './editing';

const box = (id: string, x: number, y: number, width: number, height: number, frame = false): Box => ({ id, x, y, width, height, frame });

describe('cadres', () => {
  const F = box('F', 0, 0, 400, 300, true);
  it('un nœud est dedans si son centre y est', () => {
    expect(isIn(box('a', 350, 10, 100, 40), F)).toBe(true); // centre (400, 30) sur le bord
    expect(isIn(box('b', 380, 10, 100, 40), F)).toBe(false);
    expect(isIn(F, F)).toBe(false);
  });
  it('un cadre est dedans s’il y est entièrement', () => {
    expect(isIn(box('G', 20, 40, 200, 100, true), F)).toBe(true);
    expect(isIn(box('H', 300, 40, 200, 100, true), F)).toBe(false);
  });
  it('glisser un cadre emporte son contenu, cadres imbriqués compris, sauf ce qui est déjà glissé', () => {
    const G = box('G', 20, 40, 200, 150, true);
    const boxes = [F, G, box('a', 30, 60, 80, 30), box('b', 250, 200, 80, 30), box('c', 600, 0, 80, 30)];
    expect(carried(['F'], boxes)).toEqual(new Map([['G', 'F'], ['a', 'F'], ['b', 'F']]));
    expect(carried(['F', 'a'], boxes).has('a')).toBe(false);
    expect(carried(['a'], boxes).size).toBe(0);
    expect(carried(['G'], boxes)).toEqual(new Map([['a', 'G']]));
  });
  it('un cadre autour de la sélection laisse une marge (plus haute pour le titre)', () => {
    expect(frameAround([box('a', 100, 100, 50, 20), box('b', 300, 200, 60, 40)])).toEqual({
      x: 100 - FRAME_PADDING.side,
      y: 100 - FRAME_PADDING.top,
      width: 260 + 2 * FRAME_PADDING.side,
      height: 140 + FRAME_PADDING.top + FRAME_PADDING.side,
    });
    expect(frameAround([])).toBeNull();
  });
  it('toFlow : cadres en premier (grands d’abord), sous le reste, déplacés par le titre, sans flèche', () => {
    const nodes = [
      draftNode('n1', 0, 0),
      { ...draftNode('small', 0, 0, 'frame'), width: 200, height: 100 },
      { ...draftNode('big', 0, 0, 'frame'), width: 800, height: 600 },
      draftNode('nosize', 0, 0, 'frame'),
    ];
    const { nodes: out } = toFlow(nodes.map((n) => ({ ...n, id: n.id.padEnd(8, '0') })));
    expect(out.map((n) => n.id.replace(/0+$/, ''))).toEqual(['big', 'small', 'nosize', 'n1']);
    expect(out[0]).toMatchObject({ type: 'frame', zIndex: FRAME_Z, connectable: false, dragHandle: '.frame-title' });
    expect(out[2]).toMatchObject({ width: 640, height: 420 });
    expect(out[3].type).toBe('mind');
  });
});
