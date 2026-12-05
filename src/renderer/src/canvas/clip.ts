// Copier-coller et dupliquer : nœuds sélectionnés → copies à recréer ailleurs. Fonctions pures, testées.
import type { MindmapNode, NodeCopy } from '@shared/types';
import { DESCRIPTION, TAGS, isEmptyValue, type PropValue } from '@shared/props';
import { carried, type Box } from './frames';

/** Écart entre l'original et sa copie (Ctrl+D) : à droite de la sélection. */
export const DUPLICATE_GAP = 40;

/** Nœuds à copier : la sélection, plus le contenu des cadres sélectionnés. */
export function copyIds(selected: string[], boxes: Box[]): string[] {
  const inside = carried(selected, boxes);
  const all = new Set([...selected, ...inside.keys()]);
  return boxes.filter((b) => all.has(b.id)).map((b) => b.id);
}

/** Copies des nœuds `ids` (positions : celles du canva) ; liens et styles de flèches gardés entre eux seulement. */
export function toCopies(nodes: MindmapNode[], ids: string[], positions: Map<string, { x: number; y: number }>): NodeCopy[] {
  const set = new Set(ids);
  const out: NodeCopy[] = [];
  for (const n of nodes) {
    if (!set.has(n.id)) continue;
    const pos = positions.get(n.id) ?? { x: n.x ?? 0, y: n.y ?? 0 };
    const values: Record<string, PropValue> = {};
    if (n.description) values[DESCRIPTION] = n.description;
    if (n.tags?.length) values[TAGS] = n.tags;
    for (const [k, v] of Object.entries(n.props ?? {})) if (!isEmptyValue(v)) values[k] = v;
    const links = n.links.filter((l) => set.has(l));
    out.push({
      key: n.id,
      name: n.name.trim() || (n.kind === 'frame' ? 'Cadre' : 'Sans titre'),
      kind: n.kind,
      target: n.kind === 'shortcut' ? n.target : null,
      icon: n.icon,
      x: Math.round(pos.x),
      y: Math.round(pos.y),
      color: n.color,
      shape: n.shape ?? null,
      width: n.width ?? null,
      height: n.height ?? null,
      fontSize: n.fontSize ?? null,
      values,
      links,
      edgeStyles: Object.fromEntries(links.flatMap((l) => (n.edgeStyles?.[l] ? [[l, n.edgeStyles[l]]] : []))),
    });
  }
  return out;
}

/** Boîte englobante des copies (tailles connues ou approchées). */
export function copiesBounds(items: NodeCopy[], sizes: Map<string, { width: number; height: number }>) {
  const x0 = Math.min(...items.map((i) => i.x));
  const y0 = Math.min(...items.map((i) => i.y));
  const x1 = Math.max(...items.map((i) => i.x + (sizes.get(i.key)?.width ?? i.width ?? 0)));
  const y1 = Math.max(...items.map((i) => i.y + (sizes.get(i.key)?.height ?? i.height ?? 0)));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * Copies prêtes à créer : nouvelles clés (`newKey`), déplacées de (dx, dy), liens et styles renommés.
 * Renvoie aussi la correspondance ancienne clé → nouvelle.
 */
export function placeCopies(items: NodeCopy[], dx: number, dy: number, newKey: () => string): { items: NodeCopy[]; keys: Map<string, string> } {
  const keys = new Map(items.map((i) => [i.key, newKey()]));
  const rename = (k: string) => keys.get(k)!;
  return {
    keys,
    items: items.map((i) => ({
      ...i,
      key: rename(i.key),
      x: Math.round(i.x + dx),
      y: Math.round(i.y + dy),
      links: i.links.filter((l) => keys.has(l)).map(rename),
      edgeStyles: Object.fromEntries(Object.entries(i.edgeStyles).flatMap(([k, s]) => (keys.has(k) ? [[rename(k), s]] : []))),
    })),
  };
}

/** Nœud affiché en attendant sa création dans Notion. */
export function draftFromCopy(c: NodeCopy): MindmapNode {
  const values = { ...c.values };
  const description = typeof values[DESCRIPTION] === 'string' ? (values[DESCRIPTION] as string) : null;
  const tags = Array.isArray(values[TAGS]) ? (values[TAGS] as string[]) : [];
  delete values[DESCRIPTION];
  delete values[TAGS];
  return {
    id: c.key,
    name: c.name,
    kind: c.kind,
    target: c.target,
    icon: c.icon,
    x: c.x,
    y: c.y,
    color: c.color,
    shape: c.shape,
    width: c.width,
    height: c.height,
    fontSize: c.fontSize,
    links: c.links,
    edgeStyles: c.edgeStyles,
    description,
    tags,
    props: values,
    url: '',
    lastEditedTime: '',
  };
}

/** Texte mis dans le presse-papiers (lisible si on colle ailleurs) : un nom par ligne. */
export const clipText = (items: NodeCopy[]) => items.map((i) => i.name).join('\n');
