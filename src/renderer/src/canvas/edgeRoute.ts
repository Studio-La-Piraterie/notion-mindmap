// Tracé des flèches : droites par défaut, courbées quand elles se superposeraient à une autre flèche
// (aller-retour entre deux nœuds) ou passeraient sous un autre nœud. Fonctions pures, testées.

export type Pt = { x: number; y: number };
export type Rect = { x: number; y: number; width: number; height: number };

/** Écart entre une flèche aller et une flèche retour (au milieu de la courbe). */
export const PAIR_BEND = 20;
const STEP = 34;
const MAX_STEPS = 9;
/** Marge autour des nœuds à éviter. */
const CLEAR = 8;

/** Point de contrôle (courbe de Bézier quadratique) pour que le milieu de la courbe soit à `bend` de la droite. */
export function controlPoint(p: Pt, q: Pt, bend: number): Pt {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  // Normale à gauche du sens source → cible : un aller et un retour avec le même `bend` partent de chaque côté.
  return { x: (p.x + q.x) / 2 - (dy / len) * bend * 2, y: (p.y + q.y) / 2 + (dx / len) * bend * 2 };
}

/** Point de la courbe p → q (contrôle c) au paramètre t. */
export const onCurve = (p: Pt, c: Pt, q: Pt, t: number): Pt => ({
  x: (1 - t) ** 2 * p.x + 2 * (1 - t) * t * c.x + t ** 2 * q.x,
  y: (1 - t) ** 2 * p.y + 2 * (1 - t) * t * c.y + t ** 2 * q.y,
});

const hits = (p: Pt, c: Pt, q: Pt, obstacles: Rect[]) => {
  let n = 0;
  for (let i = 1; i < 20; i++) {
    const m = onCurve(p, c, q, i / 20);
    if (obstacles.some((r) => m.x > r.x - CLEAR && m.x < r.x + r.width + CLEAR && m.y > r.y - CLEAR && m.y < r.y + r.height + CLEAR)) n++;
  }
  return n;
};

/**
 * Courbure d'une flèche entre les centres `p` et `q` : 0 (droite) si rien ne gêne ; sinon la plus petite qui évite
 * les autres nœuds (`obstacles`, sans la source ni la cible), sans dépasser 45 % de la longueur de la flèche (au-delà,
 * la flèche reste droite et passe dessous : une boucle immense serait pire). `pair` : il y a aussi une flèche dans
 * l'autre sens, on reste toujours du même côté (positif) pour ne pas la recouvrir.
 */
export function edgeBend(p: Pt, q: Pt, obstacles: Rect[], pair = false): number {
  const covers = (r: Rect, m: Pt) => m.x > r.x - CLEAR && m.x < r.x + r.width + CLEAR && m.y > r.y - CLEAR && m.y < r.y + r.height + CLEAR;
  // Un nœud qui recouvre déjà la source ou la cible ne peut pas être évité : on l'ignore.
  const near = obstacles.filter(
    (r) =>
      !covers(r, p) &&
      !covers(r, q) &&
      r.x - CLEAR < Math.max(p.x, q.x) + STEP * MAX_STEPS &&
      r.x + r.width + CLEAR > Math.min(p.x, q.x) - STEP * MAX_STEPS &&
      r.y - CLEAR < Math.max(p.y, q.y) + STEP * MAX_STEPS &&
      r.y + r.height + CLEAR > Math.min(p.y, q.y) - STEP * MAX_STEPS,
  );
  const base = pair ? PAIR_BEND : 0;
  const limit = Math.max(base, Math.hypot(q.x - p.x, q.y - p.y) * 0.45);
  const candidates = [base];
  for (let i = 1; i <= MAX_STEPS && base + i * STEP <= limit; i++) {
    candidates.push(base + i * STEP);
    if (!pair) candidates.push(-(base + i * STEP));
  }
  if (!near.length) return base;
  for (const b of candidates) if (hits(p, controlPoint(p, q, b), q, near) === 0) return b;
  return base;
}
