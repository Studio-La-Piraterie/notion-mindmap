import { describe, expect, it } from 'vitest';
import { controlPoint, edgeBend, onCurve, PAIR_BEND } from './edgeRoute';

describe('tracé des flèches', () => {
  const p = { x: 0, y: 0 };
  const q = { x: 400, y: 0 };
  it('droite si rien ne gêne', () => {
    expect(edgeBend(p, q, [])).toBe(0);
    expect(edgeBend(p, q, [{ x: 150, y: 200, width: 100, height: 40 }])).toBe(0);
  });
  it('aller et retour : courbés de part et d’autre', () => {
    const go = onCurve(p, controlPoint(p, q, edgeBend(p, q, [], true)), q, 0.5);
    const back = onCurve(q, controlPoint(q, p, edgeBend(q, p, [], true)), p, 0.5);
    expect(go.y).toBeCloseTo(PAIR_BEND);
    expect(back.y).toBeCloseTo(-PAIR_BEND);
  });
  it('contourne un nœud posé sur le chemin', () => {
    const box = { x: 170, y: -20, width: 60, height: 40 };
    const bend = edgeBend(p, q, [box]);
    expect(bend).not.toBe(0);
    const c = controlPoint(p, q, bend);
    for (let i = 1; i < 20; i++) {
      const m = onCurve(p, c, q, i / 20);
      expect(m.x > box.x && m.x < box.x + box.width && m.y > box.y && m.y < box.y + box.height).toBe(false);
    }
  });
});
