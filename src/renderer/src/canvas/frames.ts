// Cadres (comme dans Miro) : une zone titrée posée sous les nœuds. Déplacer un cadre déplace ce qu'il contient.
// Fonctions pures, testées.

export type Box = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  frame: boolean;
};
export type Point = { x: number; y: number };

/** Taille d'un nouveau cadre posé sur le fond. */
export const FRAME_SIZE = { width: 640, height: 420 };
/** Marge autour de la sélection quand on l'entoure d'un cadre (le haut laisse la place au titre). */
export const FRAME_PADDING = { side: 40, top: 64 };
/** Cadres sous les flèches et les nœuds, même sélectionnés (React Flow ajoute 1000 à un nœud sélectionné). */
export const FRAME_Z = -2000;

const inside = (p: Point, f: Box) => p.x >= f.x && p.x <= f.x + f.width && p.y >= f.y && p.y <= f.y + f.height;

/** Entièrement dans le cadre. */
export const fullyInside = (b: Box, f: Box) => b.x >= f.x && b.y >= f.y && b.x + b.width <= f.x + f.width && b.y + b.height <= f.y + f.height;

/** Un nœud est dans un cadre si son centre y est ; un cadre, s'il y est entièrement (cadres imbriqués). */
export function isIn(b: Box, f: Box): boolean {
  if (b.id === f.id) return false;
  return b.frame ? fullyInside(b, f) : inside({ x: b.x + b.width / 2, y: b.y + b.height / 2 }, f);
}

/**
 * Nœuds emportés quand on glisse `dragged` : le contenu des cadres glissés (cadres imbriqués compris), sauf ce qui
 * est déjà glissé (sélectionné avec eux). Renvoie, pour chaque nœud emporté, le cadre glissé qui l'emporte.
 */
export function carried(dragged: string[], boxes: Box[]): Map<string, string> {
  const moving = new Set(dragged);
  const out = new Map<string, string>();
  for (const f of boxes) {
    if (!f.frame || !moving.has(f.id)) continue;
    for (const b of boxes) if (!moving.has(b.id) && !out.has(b.id) && isIn(b, f)) out.set(b.id, f.id);
  }
  return out;
}

/** Cadre qui entoure des nœuds (création d'un cadre autour de la sélection). */
export function frameAround(boxes: Box[]): { x: number; y: number; width: number; height: number } | null {
  if (!boxes.length) return null;
  const x0 = Math.min(...boxes.map((b) => b.x)) - FRAME_PADDING.side;
  const y0 = Math.min(...boxes.map((b) => b.y)) - FRAME_PADDING.top;
  const x1 = Math.max(...boxes.map((b) => b.x + b.width)) + FRAME_PADDING.side;
  const y1 = Math.max(...boxes.map((b) => b.y + b.height)) + FRAME_PADDING.side;
  return {
    x: Math.round(x0),
    y: Math.round(y0),
    width: Math.round(x1 - x0),
    height: Math.round(y1 - y0),
  };
}

/** Ordre d'affichage des cadres : les grands d'abord, pour qu'un cadre posé dans un autre reste visible. */
export const byAreaDesc = (a: { width?: number | null; height?: number | null }, b: { width?: number | null; height?: number | null }) =>
  (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0);
