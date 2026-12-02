// Relecture rapide d'une mindmap : seules les pages modifiées depuis la dernière lecture (fonctions pures, testées).
import type { MindmapNode } from '@shared/types';

/** Notion arrondit `last_edited_time` à la minute : on relit avec une marge. */
export const CHANGES_MARGIN_MS = 2 * 60_000;

/**
 * Date à partir de laquelle relire : la modification la plus récente déjà vue, moins la marge.
 * Elle vient des horloges de Notion, pas de celle du PC (qui peut être décalée).
 */
export function changesSince(nodes: MindmapNode[], fallback: string): string {
  const latest = nodes.reduce((m, n) => (n.lastEditedTime > m ? n.lastEditedTime : m), '');
  const t = Date.parse(latest || fallback);
  return new Date((Number.isNaN(t) ? Date.now() : t) - CHANGES_MARGIN_MS).toISOString();
}

/** Remplace les nœuds modifiés, ajoute les nouveaux à la fin ; l'ordre des autres ne change pas. */
export function mergeChanged(prev: MindmapNode[], changed: MindmapNode[]): MindmapNode[] {
  const byId = new Map(changed.map((n) => [n.id, n]));
  const out = prev.map((n) => byId.get(n.id) ?? n);
  const known = new Set(prev.map((n) => n.id));
  for (const n of changed) if (!known.has(n.id)) out.push(n);
  return out;
}
