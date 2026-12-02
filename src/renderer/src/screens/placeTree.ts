// Arbre des endroits (page racine, sous-pages, bases) déplié à la demande. Fonction pure, testée.
import type { PlaceNode } from '@shared/types';

/** Enfants d'une page : absents = pas encore lus (chargement), liste, ou erreur de lecture. */
export type ChildrenState = PlaceNode[] | { error: string };

export type TreeRow =
  | { type: 'node'; node: PlaceNode; depth: number; open: boolean; expandable: boolean }
  | { type: 'loading' | 'empty'; key: string; depth: number }
  | { type: 'error'; key: string; depth: number; message: string };

/** Clé d'un endroit dans l'arbre (une page et une base n'ont jamais le même ID, mais on reste explicite). */
export const placeKey = (n: { kind: 'page' | 'database'; id: string }) => `${n.kind}:${n.id}`;

/** Lignes visibles de l'arbre, dans l'ordre d'affichage ; `expanded` et `children` sont indexés par `placeKey`. */
export function treeRows(root: PlaceNode, expanded: ReadonlySet<string>, children: ReadonlyMap<string, ChildrenState>): TreeRow[] {
  const rows: TreeRow[] = [];
  const visit = (node: PlaceNode, depth: number, path: Set<string>) => {
    const id = placeKey(node);
    const expandable = node.hasChildren && !path.has(id);
    const open = expandable && expanded.has(id);
    rows.push({ type: 'node', node, depth, open, expandable });
    if (!open) return;
    const kids = children.get(id);
    const key = id + ':' + depth;
    if (!kids) rows.push({ type: 'loading', key, depth: depth + 1 });
    else if ('error' in kids) rows.push({ type: 'error', key, depth: depth + 1, message: kids.error });
    else if (kids.length === 0) rows.push({ type: 'empty', key, depth: depth + 1 });
    else {
      const next = new Set(path).add(id);
      for (const k of kids) visit(k, depth + 1, next);
    }
  };
  visit(root, 0, new Set());
  return rows;
}
