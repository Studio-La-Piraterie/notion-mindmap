// Conversion des nœuds Notion en nœuds / arêtes React Flow (fonctions pures, testées).
import { MarkerType, type Edge, type EdgeMarker, type Node } from '@xyflow/react';
import type { MindmapNode } from '@shared/types';
import { edgeLook, type EdgeStyle } from '@shared/styles';
import { isTemp } from './editing';
import { DEFAULT_STROKE, PALETTE } from './palette';
import { byAreaDesc, FRAME_SIZE, FRAME_Z } from './frames';

export type MindNodeData = {
  node: MindmapNode;
  /** Nom en cours de saisie. */
  editing?: boolean;
  /** Pas encore créé dans Notion (provisoire). */
  pending?: boolean;
  /** Page affichée dans le panneau Notion. */
  open?: boolean;
};
export type MindFlowNode = Node<MindNodeData, 'mind' | 'frame'>;

export type MindEdgeData = {
  style?: EdgeStyle;
  /** Il y a aussi une flèche dans l'autre sens : les deux sont courbées de part et d'autre. */
  pair?: boolean;
  /** Texte de la flèche en cours de saisie. */
  editing?: boolean;
};
export type MindFlowEdge = Edge<MindEdgeData, 'floating'>;

export const UNPLACED_GAP_X = 320;
export const UNPLACED_STEP_Y = 90;

export type FlowGraph = { nodes: MindFlowNode[]; edges: MindFlowEdge[]; unplaced: number };

export const edgeStroke = (s: EdgeStyle | undefined) => {
  const c = edgeLook(s).color;
  return c ? PALETTE[c].stroke : DEFAULT_STROKE;
};

/** Pointes de la flèche selon son style (sens, pointe pleine ou vide, couleur). */
export function edgeMarkers(s: EdgeStyle | undefined): { markerStart?: EdgeMarker; markerEnd?: EdgeMarker } {
  const look = edgeLook(s);
  const marker: EdgeMarker = {
    type: look.head === 'open' ? MarkerType.Arrow : MarkerType.ArrowClosed,
    color: edgeStroke(s),
    width: 18,
    height: 18,
  };
  return {
    markerEnd: look.dir === 'forward' || look.dir === 'both' ? marker : undefined,
    markerStart: look.dir === 'backward' || look.dir === 'both' ? marker : undefined,
  };
}

export const edgeId = (source: string, target: string) => `${source}->${target}`;

export function toFlow(
  source: MindmapNode[],
  editingId: string | null = null,
  openId: string | null = null,
  editingEdgeId: string | null = null,
): FlowGraph {
  const placed = source.filter((n) => n.x !== null && n.y !== null);
  const maxX = placed.length ? Math.max(...placed.map((n) => n.x!)) : -UNPLACED_GAP_X;
  const minY = placed.length ? Math.min(...placed.map((n) => n.y!)) : 0;

  // Nœuds sans position (ajoutés dans Notion) : en colonne à droite de la carte, dans l'ordre reçu.
  let i = 0;
  // Cadres d'abord (les grands avant les petits) : dessinés sous le reste.
  const ordered = [...source.filter((n) => n.kind === 'frame').sort(byAreaDesc), ...source.filter((n) => n.kind !== 'frame')];
  const nodes: MindFlowNode[] = ordered.map((n) => {
    const hasPos = n.x !== null && n.y !== null;
    const position = hasPos ? { x: n.x!, y: n.y! } : { x: maxX + UNPLACED_GAP_X, y: minY + UNPLACED_STEP_Y * i++ };
    const pending = isTemp(n.id);
    const editing = n.id === editingId;
    const node: MindFlowNode = { id: n.id, type: 'mind', position, data: { node: n, editing, pending: pending && !editing, open: n.id === openId } };
    // Taille fixée sur le canva : React Flow l'applique au cadre du nœud.
    if (n.width && n.height) Object.assign(node, { width: n.width, height: n.height });
    // Cadre : toujours une taille, sous les flèches et les nœuds, déplacé par son titre, sans flèche.
    if (n.kind === 'frame') {
      Object.assign(node, { type: 'frame', zIndex: FRAME_Z, connectable: false, dragHandle: '.frame-title' });
      if (!node.width) Object.assign(node, { width: FRAME_SIZE.width, height: FRAME_SIZE.height });
    }
    // Un nœud provisoire n'a pas encore d'ID Notion : ni déplacement, ni flèche, ni suppression tant qu'il n'est pas créé.
    if (pending) Object.assign(node, { draggable: false, connectable: false, deletable: false, selectable: editing });
    // Taille de départ : sans elle, React Flow masque le nœud jusqu'à sa mesure et le champ de saisie ne peut pas prendre le focus.
    if (editing && !node.width) Object.assign(node, { initialWidth: 160, initialHeight: 40 });
    return node;
  });

  const ids = new Set(source.map((n) => n.id));
  const byId = new Map(source.map((n) => [n.id, n]));
  const seen = new Set<string>();
  const edges: MindFlowEdge[] = [];
  for (const n of source) {
    for (const child of n.links) {
      const id = edgeId(n.id, child);
      // Lien vers une page hors de la base (ou à la corbeille) ou vers soi-même : ignoré.
      if (child === n.id || !ids.has(child) || seen.has(id)) continue;
      seen.add(id);
      const style = n.edgeStyles?.[child];
      const editing = id === editingEdgeId;
      const pair = !!byId.get(child)?.links.includes(n.id);
      const d: MindEdgeData = {};
      if (style || editing) Object.assign(d, { style, editing });
      if (pair) d.pair = true;
      edges.push({ id, source: n.id, target: child, type: 'floating', ...edgeMarkers(style), data: d });
    }
  }
  return { nodes, edges, unplaced: source.length - placed.length };
}

/**
 * Nœuds reconstruits depuis les données : on garde ce que React Flow sait déjà
 * (sélection, taille mesurée) pour ne pas perdre la sélection à chaque synchro.
 */
export function mergeNodes(next: MindFlowNode[], prev: MindFlowNode[], aliases?: Map<string, string>): MindFlowNode[] {
  const old = new Map(prev.map((n) => [n.id, n]));
  // Nœud provisoire devenu vrai nœud Notion (nouvel ID) : on garde sa taille, sinon React Flow le masque le temps de le remesurer.
  for (const [tempId, realId] of aliases ?? []) {
    const o = old.get(tempId);
    if (o && !old.has(realId)) old.set(realId, o);
  }
  return next.map((n) => {
    const o = old.get(n.id);
    const selected = !!n.data.editing || (o?.selected ?? false);
    return o?.measured ? { ...n, selected, measured: o.measured } : { ...n, selected };
  });
}

export function mergeEdges<E extends Edge>(next: E[], prev: E[]): E[] {
  const selected = new Set(prev.filter((e) => e.selected).map((e) => e.id));
  return next.map((e) => (selected.has(e.id) ? { ...e, selected: true } : e));
}
