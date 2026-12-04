// Annuler / rétablir : chaque action enregistre ses deux sens sous forme d'opérations.
// Les opérations sont des différences (ajouter/retirer un lien, remettre un champ), pas des copies complètes :
// annuler ne défait pas ce qu'on a modifié ailleurs entre-temps. Fonctions pures, testées.
import type { MindmapData, MindmapNode, NodePosition } from '@shared/types';
import type { EdgeStyle, NodeStyle, NodeStylePatch } from '@shared/styles';
import type { PropValue } from '@shared/props';
import { moveNodes, removeNodes, renameNode } from './editing';
import { setNodeValues, withNewOptions } from './card';

export type Op =
  /** `base` : nom attendu dans Notion avant l'écriture (pour repérer une modification faite ailleurs entre-temps). */
  | { t: 'rename'; id: string; name: string; base?: string }
  | { t: 'move'; positions: NodePosition[] }
  | { t: 'style'; patches: NodeStylePatch[] }
  | { t: 'links'; id: string; add: string[]; remove: string[] }
  /** Style de flèches sortantes de `id`, par cible ; null = style par défaut. */
  | { t: 'edgeStyles'; id: string; set: Record<string, EdgeStyle | null> }
  | { t: 'trash'; ids: string[] }
  | { t: 'restore'; ids: string[] }
  /** Valeurs de la fiche (Description, Tags, propriétés de l'app), par nom de propriété. */
  | { t: 'values'; id: string; values: Record<string, PropValue>; base?: Record<string, PropValue> };

/** Une action de l'utilisateur, dans les deux sens. */
export type Step = { undo: Op[]; redo: Op[] };

export const MAX_HISTORY = 100;

type Patch = (d: MindmapData) => MindmapData;
const STYLE_KEYS = ['color', 'shape', 'width', 'height', 'fontSize'] as const;

/** Remplace les IDs (nœud provisoire → ID Notion). */
export function mapOpIds(op: Op, f: (id: string) => string): Op {
  switch (op.t) {
    case 'rename':
    case 'values':
      return { ...op, id: f(op.id) };
    case 'move':
      return { ...op, positions: op.positions.map((p) => ({ ...p, id: f(p.id) })) };
    case 'style':
      return { ...op, patches: op.patches.map((p) => ({ ...p, id: f(p.id) })) };
    case 'links':
      return { ...op, id: f(op.id), add: op.add.map(f), remove: op.remove.map(f) };
    case 'edgeStyles':
      return { ...op, id: f(op.id), set: Object.fromEntries(Object.entries(op.set).map(([k, v]) => [f(k), v])) };
    case 'trash':
    case 'restore':
      return { ...op, ids: op.ids.map(f) };
  }
}

/**
 * Effet local d'une opération. `graveyard` : derniers états connus des nœuds supprimés (pour les réafficher
 * tout de suite quand on les restaure ; la relecture Notion qui suit donne la vérité).
 */
export function opPatch(op: Op, graveyard: ReadonlyMap<string, MindmapNode>): Patch {
  switch (op.t) {
    case 'rename':
      return renameNode(op.id, op.name);
    case 'values':
      return (d) => setNodeValues(op.id, op.values)(d.schema ? { ...d, schema: withNewOptions(d.schema, op.values) } : d);
    case 'move':
      return moveNodes(op.positions);
    case 'style': {
      const byId = new Map(op.patches.map(({ id, ...rest }) => [id, rest]));
      return (d) => ({ ...d, nodes: d.nodes.map((n) => (byId.has(n.id) ? { ...n, ...byId.get(n.id) } : n)) });
    }
    case 'links':
      return (d) => ({
        ...d,
        nodes: d.nodes.map((n) => {
          if (n.id !== op.id) return n;
          const links = n.links.filter((l) => !op.remove.includes(l));
          for (const a of op.add) if (a !== n.id && !links.includes(a)) links.push(a);
          return { ...n, links };
        }),
      });
    case 'edgeStyles':
      return (d) => ({
        ...d,
        nodes: d.nodes.map((n) => {
          if (n.id !== op.id) return n;
          const edgeStyles = { ...n.edgeStyles };
          for (const [k, v] of Object.entries(op.set)) {
            if (v) edgeStyles[k] = v;
            else delete edgeStyles[k];
          }
          return { ...n, edgeStyles };
        }),
      });
    case 'trash':
      return removeNodes(op.ids);
    case 'restore':
      return (d) => {
        const present = new Set(d.nodes.map((n) => n.id));
        const back = op.ids.filter((id) => !present.has(id)).flatMap((id) => graveyard.get(id) ?? []);
        return back.length ? { ...d, nodes: [...d.nodes, ...back] } : d;
      };
  }
}

/** Valeurs actuelles des champs que `style` va changer, pour chaque nœud (null = défaut). */
export function styleBefore(d: MindmapData, ids: string[], style: Partial<NodeStyle> & { x?: number; y?: number }): NodeStylePatch[] {
  const keys = Object.keys(style) as (keyof typeof style)[];
  return ids.flatMap((id) => {
    const n = d.nodes.find((x) => x.id === id);
    if (!n) return [];
    const p: NodeStylePatch = { id };
    for (const k of keys) {
      if (k === 'x' || k === 'y') p[k] = n[k] ?? 0;
      else if ((STYLE_KEYS as readonly string[]).includes(k)) (p as Record<string, unknown>)[k] = n[k] ?? null;
    }
    return [p];
  });
}

/** Styles actuels des flèches `pairs`, regroupés par nœud de départ. */
export function edgeStylesBefore(d: MindmapData, pairs: { source: string; target: string }[]): Op[] {
  const bySource = new Map<string, Record<string, EdgeStyle | null>>();
  for (const { source, target } of pairs) {
    const set = bySource.get(source) ?? {};
    set[target] = d.nodes.find((n) => n.id === source)?.edgeStyles?.[target] ?? null;
    bySource.set(source, set);
  }
  return [...bySource].map(([id, set]) => ({ t: 'edgeStyles', id, set }));
}

/**
 * Supprimer des nœuds et des flèches, dans les deux sens. Les flèches qui arrivent sur un nœud supprimé
 * sont remises au rétablissement (Notion les garde, mais un nœud parent réécrit entre-temps les aurait perdues).
 */
export function deleteStep(d: MindmapData, nodeIds: string[], edges: { source: string; target: string }[]): Step {
  const gone = new Set(nodeIds);
  const keptEdges = edges.filter((e) => !gone.has(e.source) && !gone.has(e.target));
  const incoming = new Map<string, string[]>();
  for (const n of d.nodes) {
    if (gone.has(n.id)) continue;
    const ls = n.links.filter((l) => gone.has(l));
    if (ls.length) incoming.set(n.id, ls);
  }
  const removed = new Map<string, string[]>();
  for (const e of keptEdges) removed.set(e.source, [...(removed.get(e.source) ?? []), e.target]);
  const styled = keptEdges.filter((e) => d.nodes.find((n) => n.id === e.source)?.edgeStyles?.[e.target]);

  const undo: Op[] = [];
  if (nodeIds.length) undo.push({ t: 'restore', ids: nodeIds });
  for (const [id, ls] of incoming) undo.push({ t: 'links', id, add: ls, remove: [] });
  for (const [id, ls] of removed) undo.push({ t: 'links', id, add: ls, remove: [] });
  undo.push(...edgeStylesBefore(d, styled));

  const redo: Op[] = [];
  for (const [id, ls] of removed) redo.push({ t: 'links', id, add: [], remove: ls });
  const cleared = new Map<string, Record<string, null>>();
  for (const e of styled) cleared.set(e.source, { ...cleared.get(e.source), [e.target]: null });
  for (const [id, set] of cleared) redo.push({ t: 'edgeStyles', id, set });
  if (nodeIds.length) redo.push({ t: 'trash', ids: nodeIds });
  return { undo, redo };
}

/** IDs des nœuds touchés par une opération (pour ignorer ceux qui n'existent plus). */
export function opNodeIds(op: Op): string[] {
  switch (op.t) {
    case 'rename':
    case 'links':
    case 'edgeStyles':
    case 'values':
      return [op.id];
    case 'move':
      return op.positions.map((p) => p.id);
    case 'style':
      return op.patches.map((p) => p.id);
    case 'trash':
    case 'restore':
      return op.ids;
  }
}

/** Pile annuler / rétablir. */
export class History {
  private past: Step[] = [];
  private future: Step[] = [];

  record(step: Step) {
    if (!step.undo.length && !step.redo.length) return;
    this.past.push(step);
    if (this.past.length > MAX_HISTORY) this.past.shift();
    this.future = [];
  }
  /** Étape à défaire (et la passe du côté « rétablir »). */
  undo(): Op[] | null {
    const s = this.past.pop();
    if (!s) return null;
    this.future.push(s);
    return s.undo;
  }
  redo(): Op[] | null {
    const s = this.future.pop();
    if (!s) return null;
    this.past.push(s);
    return s.redo;
  }
  /**
   * Notre écriture a remplacé une version faite ailleurs entre-temps : annuler l'étape la plus récente qui a écrit
   * ce nom / ces valeurs remettra cette version-là (et non celle d'avant notre modification). False si aucune étape.
   */
  theirsOnUndo(id: string, theirs: { name: string } | { values: Record<string, PropValue> }): boolean {
    const touches = (o: Op) =>
      'name' in theirs ? o.t === 'rename' && o.id === id : o.t === 'values' && o.id === id && Object.keys(theirs.values).some((k) => k in o.values);
    for (let i = this.past.length - 1; i >= 0; i--) {
      const s = this.past[i];
      if (!s.redo.some(touches)) continue;
      const undo = s.undo.map((o): Op => {
        if (!touches(o)) return o;
        if (o.t === 'rename' && 'name' in theirs) return { ...o, name: theirs.name };
        if (o.t === 'values' && 'values' in theirs) {
          const keep = Object.fromEntries(Object.entries(theirs.values).filter(([k]) => k in o.values));
          return { ...o, values: { ...o.values, ...keep } };
        }
        return o;
      });
      this.past[i] = { ...s, undo };
      return true;
    }
    return false;
  }
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
}
