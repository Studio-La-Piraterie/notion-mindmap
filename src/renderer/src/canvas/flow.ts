// Conversion des nœuds Notion en nœuds / arêtes React Flow (fonctions pures, testées).
import type { Edge, Node } from '@xyflow/react';
import type { MindmapNode } from '@shared/types';

export type MindNodeData = { node: MindmapNode };
export type MindFlowNode = Node<MindNodeData, 'mind'>;

export const UNPLACED_GAP_X = 320;
export const UNPLACED_STEP_Y = 90;

export type FlowGraph = { nodes: MindFlowNode[]; edges: Edge[]; unplaced: number };

export function toFlow(source: MindmapNode[]): FlowGraph {
  const placed = source.filter((n) => n.x !== null && n.y !== null);
  const maxX = placed.length ? Math.max(...placed.map((n) => n.x!)) : -UNPLACED_GAP_X;
  const minY = placed.length ? Math.min(...placed.map((n) => n.y!)) : 0;

  // Nœuds sans position (ajoutés dans Notion) : en colonne à droite de la carte, dans l'ordre reçu.
  let i = 0;
  const nodes: MindFlowNode[] = source.map((n) => {
    const hasPos = n.x !== null && n.y !== null;
    const position = hasPos ? { x: n.x!, y: n.y! } : { x: maxX + UNPLACED_GAP_X, y: minY + UNPLACED_STEP_Y * i++ };
    return { id: n.id, type: 'mind', position, data: { node: n } };
  });

  const ids = new Set(source.map((n) => n.id));
  const seen = new Set<string>();
  const edges: Edge[] = [];
  for (const n of source) {
    for (const child of n.links) {
      const id = `${n.id}->${child}`;
      // Lien vers une page hors de la base (ou à la corbeille) ou vers soi-même : ignoré.
      if (child === n.id || !ids.has(child) || seen.has(id)) continue;
      seen.add(id);
      edges.push({ id, source: n.id, target: child, type: 'floating' });
    }
  }
  return { nodes, edges, unplaced: source.length - placed.length };
}
