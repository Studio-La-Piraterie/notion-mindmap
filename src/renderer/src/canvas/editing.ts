// Modifications locales d'une mindmap (appliquées tout de suite, avant l'écriture dans Notion).
// Fonctions pures, testées.
import type { MindmapData, MindmapNode, NodeKind, NodePosition } from '@shared/types';
import { patchEdgeStyle, type EdgeStylePatch, type EdgeStyles, type NodeStyle } from '@shared/styles';
import type { PropValue } from '@shared/props';

const TEMP_PREFIX = 'tmp-';
let tempCounter = 0;

/** ID provisoire d'un nœud pas encore créé dans Notion. */
export const newTempId = () => `${TEMP_PREFIX}${Date.now().toString(36)}-${++tempCounter}`;
export const isTemp = (id: string) => id.startsWith(TEMP_PREFIX);

export const CHILD_GAP_X = 90;
export const CHILD_STEP_Y = 70;

type Patch = (d: MindmapData) => MindmapData;
const mapNodes = (f: (n: MindmapNode) => MindmapNode): Patch => (d) => ({ ...d, nodes: d.nodes.map(f) });

export function draftNode(id: string, x: number, y: number, kind: NodeKind = 'page', style: Partial<NodeStyle> = {}): MindmapNode {
  return { id, name: '', kind, target: null, x, y, color: null, links: [], icon: null, url: '', lastEditedTime: '', ...style };
}

/** Style d'un nœud provisoire à écrire juste après sa création (ex. post-it). */
export function draftStyle(n: MindmapNode): Partial<NodeStyle> | null {
  const s: Partial<NodeStyle> = {};
  if (n.color) s.color = n.color;
  if (n.shape) s.shape = n.shape;
  if (n.width && n.height) Object.assign(s, { width: n.width, height: n.height });
  if (n.fontSize) s.fontSize = n.fontSize;
  return Object.keys(s).length ? s : null;
}

export const addNode = (node: MindmapNode, parentId?: string | null): Patch => (d) => ({
  ...d,
  nodes: [...d.nodes.map((n) => (n.id === parentId ? { ...n, links: [...n.links, node.id] } : n)), node],
});

/** Retire des nœuds et les flèches qui les visent (comme la corbeille Notion). */
export const removeNodes = (ids: string[]): Patch => (d) => {
  const gone = new Set(ids);
  return {
    ...d,
    nodes: d.nodes.filter((n) => !gone.has(n.id)).map((n) => (n.links.some((l) => gone.has(l)) ? { ...n, links: n.links.filter((l) => !gone.has(l)) } : n)),
  };
};

export const renameNode = (id: string, name: string): Patch => mapNodes((n) => (n.id === id ? { ...n, name } : n));

export const moveNodes = (positions: NodePosition[]): Patch => {
  const byId = new Map(positions.map((p) => [p.id, p]));
  return mapNodes((n) => {
    const p = byId.get(n.id);
    return p ? { ...n, x: Math.round(p.x), y: Math.round(p.y) } : n;
  });
};

export const addLink = (from: string, to: string): Patch =>
  mapNodes((n) => (n.id === from && !n.links.includes(to) ? { ...n, links: [...n.links, to] } : n));

/** Retire des flèches (et leur style). */
export const removeLinks = (from: string, targets: string[]): Patch =>
  mapNodes((n) => {
    if (n.id !== from) return n;
    const edgeStyles = { ...n.edgeStyles };
    for (const t of targets) delete edgeStyles[t];
    return { ...n, links: n.links.filter((l) => !targets.includes(l)), edgeStyles };
  });

/** Couleur, forme, taille… de plusieurs nœuds. */
export const styleNodes = (ids: string[], style: Partial<NodeStyle>): Patch => {
  const set = new Set(ids);
  return mapNodes((n) => (set.has(n.id) ? { ...n, ...style } : n));
};

/** Nœud redimensionné (depuis un bord gauche ou haut, sa position change aussi). */
export const resizeNode = (id: string, box: { x: number; y: number; width: number; height: number }): Patch =>
  mapNodes((n) =>
    n.id === id ? { ...n, x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) } : n,
  );

/** Style de plusieurs flèches (identifiées par leurs deux bouts). */
export const styleEdges = (pairs: { source: string; target: string }[], patch: EdgeStylePatch): Patch => (d) => ({
  ...d,
  nodes: d.nodes.map((n) => {
    const targets = pairs.filter((p) => p.source === n.id).map((p) => p.target);
    if (!targets.length) return n;
    const edgeStyles: EdgeStyles = { ...n.edgeStyles };
    for (const t of targets) {
      const s = patchEdgeStyle(edgeStyles[t], patch);
      if (s) edgeStyles[t] = s;
      else delete edgeStyles[t];
    }
    return { ...n, edgeStyles };
  }),
});

/** Le nœud provisoire `tempId` a été créé dans Notion : on le remplace par le vrai, partout. */
export const replaceTemp = (tempId: string, real: MindmapNode): Patch => (d) => ({
  ...d,
  // Le style choisi à la création (ex. post-it) est écrit juste après : on le garde à l'écran en attendant.
  nodes: d.nodes.map((n) => (n.id === tempId ? { ...real, links: n.links, ...draftStyle(n) } : { ...n, links: n.links.map((l) => (l === tempId ? real.id : l)) })),
});

/** Position d'un nouvel enfant : à droite du parent, sous le plus bas de ses enfants déjà placés à sa droite. */
export function childPosition(d: MindmapData, parent: MindmapNode, parentPos: { x: number; y: number }, parentWidth: number) {
  const children = d.nodes.filter((n) => parent.links.includes(n.id) && n.y !== null && n.x !== null && n.x > parentPos.x);
  if (!children.length) return { x: Math.round(parentPos.x + parentWidth + CHILD_GAP_X), y: Math.round(parentPos.y) };
  const lowest = children.reduce((a, b) => (b.y! > a.y! ? b : a));
  return { x: lowest.x!, y: lowest.y! + CHILD_STEP_Y };
}

/**
 * Nœuds dont la suppression demande confirmation : les pages-nœuds, où l'on écrit sans doute du contenu.
 * Post-its, textes libres et raccourcis partent sans question (Ctrl+Z les ramène).
 */
export const needsDeleteConfirm = (n: MindmapNode) => n.kind === 'page' && n.shape !== 'sticky';

/** Texte de la confirmation de suppression, ou null s'il n'y a rien à confirmer. */
export function deleteConfirmText(nodes: MindmapNode[]): string | null {
  const pages = nodes.filter(needsDeleteConfirm);
  if (!pages.length) return null;
  const what = pages.length === 1 ? `« ${pages[0].name || 'Sans titre'} »` : `${pages.length} nœuds`;
  const others = nodes.length - pages.length;
  const more = others ? ` (et ${others} autre${others > 1 ? 's' : ''} élément${others > 1 ? 's' : ''})` : '';
  return `Mettre ${what}${more} à la corbeille Notion ?\n\nCtrl+Z annule ; sinon récupérable depuis la corbeille de Notion (avec ses flèches).`;
}

/** Valeur lisible dans un message (texte raccourci). */
export function shortValue(v: PropValue): string {
  if (v === null || v === '' || (Array.isArray(v) && !v.length)) return 'vide';
  if (typeof v === 'boolean') return v ? 'cochée' : 'décochée';
  const s = Array.isArray(v) ? v.join(', ') : String(v);
  return `« ${s.length > 60 ? s.slice(0, 59) + '…' : s} »`;
}

/**
 * Message quand notre écriture a remplacé une version faite ailleurs entre-temps. `who` : personnes qui avaient
 * ce nœud sélectionné (qui est connecté), si on les connaît.
 */
export function conflictMessage(nodeName: string, fields: { name: string; theirs: PropValue }[], who: string[]): string {
  const by = who.length ? `par ${who.join(', ')}` : 'par quelqu’un d’autre';
  const what = fields.map((f) => `« ${f.name} »`).join(', ');
  const plural = fields.length > 1;
  const theirs = fields.map((f) => (plural ? `${f.name} : ${shortValue(f.theirs)}` : shortValue(f.theirs))).join(' ; ');
  return `${what} de « ${nodeName || 'Sans titre'} » ${plural ? 'avaient été modifiées' : 'avait été modifié(e)'} ${by} en même temps (sa version : ${theirs}). Ta version l’a remplacée ; Ctrl+Z remet la sienne.`;
}
