// Styles des nœuds et des flèches : valeurs possibles, valeurs par défaut et lecture défensive
// (les styles viennent de Notion, où l'on peut écrire n'importe quoi). Fonctions pures, testées.

/** Couleurs des options de select Notion (sauf « default »). */
export const COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'] as const;
export type ColorName = (typeof COLORS)[number];
export const COLOR_LABELS: Record<ColorName, string> = {
  gray: 'Gris',
  brown: 'Marron',
  orange: 'Orange',
  yellow: 'Jaune',
  green: 'Vert',
  blue: 'Bleu',
  purple: 'Violet',
  pink: 'Rose',
  red: 'Rouge',
};
export const isColor = (v: unknown): v is ColorName => typeof v === 'string' && (COLORS as readonly string[]).includes(v);

/** Formes de nœud ; la valeur stockée dans Notion est le libellé (option du select « Forme »). */
export const SHAPES = ['rounded', 'rectangle', 'pill', 'ellipse', 'diamond', 'hexagon', 'sticky'] as const;
export type NodeShape = (typeof SHAPES)[number];
export const SHAPE_LABELS: Record<NodeShape, string> = {
  rounded: 'Arrondi',
  rectangle: 'Rectangle',
  pill: 'Pastille',
  ellipse: 'Ellipse',
  diamond: 'Losange',
  hexagon: 'Hexagone',
  sticky: 'Post-it',
};
export const isShape = (v: unknown): v is NodeShape => typeof v === 'string' && (SHAPES as readonly string[]).includes(v);
export function shapeFromLabel(label: string | null | undefined): NodeShape | null {
  const l = label?.trim().toLowerCase();
  return SHAPES.find((s) => SHAPE_LABELS[s].toLowerCase() === l) ?? null;
}

/** Tailles de texte proposées (px). */
export const FONT_SIZES = [12, 14, 18, 24, 32, 48] as const;
export const DEFAULT_FONT_SIZE = 14;
export const DEFAULT_TEXT_FONT_SIZE = 18;
export const MIN_FONT = 8;
export const MAX_FONT = 200;
export const MIN_SIZE = 20;
export const MAX_SIZE = 5000;

export const isFontSize = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= MIN_FONT && v <= MAX_FONT;
export const isBoxSize = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= MIN_SIZE && v <= MAX_SIZE;

/** Style d'une flèche ; un champ absent = valeur par défaut. */
export type EdgeStyle = {
  color?: ColorName;
  /** Trait : plein (défaut), tirets ou pointillés. */
  line?: 'dashed' | 'dotted';
  /** Pointes : vers l'enfant (défaut), vers le parent, des deux côtés ou aucune. */
  dir?: 'backward' | 'both' | 'none';
  /** Pointe vide (défaut : pleine). */
  head?: 'open';
  /** Texte affiché sur la flèche. */
  label?: string;
};
export type EdgeDirection = 'forward' | 'backward' | 'both' | 'none';
export const MAX_LABEL = 500;

/** Styles des flèches sortantes d'un nœud, par ID du nœud visé. */
export type EdgeStyles = Record<string, EdgeStyle>;

/** Garde uniquement les champs valides et non par défaut ; null si plus rien. */
export function cleanEdgeStyle(v: unknown): EdgeStyle | null {
  if (!v || typeof v !== 'object') return null;
  const s = v as Record<string, unknown>;
  const out: EdgeStyle = {};
  if (isColor(s.color)) out.color = s.color;
  if (s.line === 'dashed' || s.line === 'dotted') out.line = s.line;
  if (s.dir === 'backward' || s.dir === 'both' || s.dir === 'none') out.dir = s.dir;
  if (s.head === 'open') out.head = 'open';
  if (typeof s.label === 'string' && s.label.trim()) out.label = s.label.trim().slice(0, MAX_LABEL);
  return Object.keys(out).length ? out : null;
}

const ID_RE = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
/** Forme canonique d'un ID Notion (avec tirets), pour comparer les clés aux IDs des nœuds. */
export function canonicalId(id: string): string | null {
  if (!ID_RE.test(id)) return null;
  const h = id.replace(/-/g, '').toLowerCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Lit un objet de styles (JSON stocké dans Notion ou envoyé par l'interface). */
export function cleanEdgeStyles(v: unknown): EdgeStyles {
  const out: EdgeStyles = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [k, s] of Object.entries(v as Record<string, unknown>)) {
    const id = canonicalId(k);
    const style = cleanEdgeStyle(s);
    if (id && style) out[id] = style;
  }
  return out;
}

/** Changements de styles de flèches d'un nœud, par cible ; null = retour au style par défaut. */
export type EdgeStyleSet = Record<string, EdgeStyle | null>;

/** Nettoie des changements venus de l'interface (IDs canoniques, styles valides ou null). */
export function cleanEdgeStyleSet(v: unknown): EdgeStyleSet {
  const out: EdgeStyleSet = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [k, s] of Object.entries(v as Record<string, unknown>)) {
    const id = canonicalId(k);
    if (id) out[id] = s === null ? null : cleanEdgeStyle(s);
  }
  return out;
}

/** Applique des changements aux styles relus dans Notion. */
export function mergeEdgeStyles(current: EdgeStyles, set: EdgeStyleSet): EdgeStyles {
  const out: EdgeStyles = { ...current };
  for (const [k, s] of Object.entries(set)) {
    if (s) out[k] = s;
    else delete out[k];
  }
  return out;
}

export function parseEdgeStyles(json: string): EdgeStyles {
  if (!json.trim()) return {};
  try {
    return cleanEdgeStyles(JSON.parse(json));
  } catch {
    return {};
  }
}

/** Style complété des valeurs par défaut (pour l'affichage). */
export function edgeLook(s: EdgeStyle | undefined) {
  return {
    color: s?.color ?? null,
    line: s?.line ?? ('solid' as const),
    dir: (s?.dir ?? 'forward') as EdgeDirection,
    head: s?.head ?? ('filled' as const),
    label: s?.label ?? '',
  };
}

/** Modification d'un style de flèche depuis la barre d'outils ; null efface le champ (retour au défaut). */
export type EdgeStylePatch = {
  color?: ColorName | null;
  line?: 'solid' | 'dashed' | 'dotted';
  dir?: EdgeDirection;
  head?: 'filled' | 'open';
  label?: string;
};

export function patchEdgeStyle(s: EdgeStyle | undefined, p: EdgeStylePatch): EdgeStyle | null {
  const next: Record<string, unknown> = { ...s };
  if ('color' in p) next.color = p.color ?? undefined;
  if (p.line) next.line = p.line === 'solid' ? undefined : p.line;
  if (p.dir) next.dir = p.dir === 'forward' ? undefined : p.dir;
  if (p.head) next.head = p.head === 'filled' ? undefined : p.head;
  if ('label' in p) next.label = p.label;
  return cleanEdgeStyle(next);
}

/** Style d'un nœud modifiable depuis le canva ; null = valeur par défaut. */
export type NodeStyle = {
  color: ColorName | null;
  shape: NodeShape | null;
  width: number | null;
  height: number | null;
  fontSize: number | null;
};

/** Modification d'un nœud (style, taille, position) : un champ absent n'est pas modifié. */
export type NodeStylePatch = { id: string } & Partial<NodeStyle> & { x?: number; y?: number };
