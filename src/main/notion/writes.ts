// Propriétés Notion à écrire pour modifier un nœud (fonctions pures, testées).
import { canonicalId, SHAPE_LABELS, type ColorName, type EdgeStyles, type NodeStylePatch } from '@shared/styles';
import type { NodeKind } from '@shared/types';
import { KIND_LABELS, PROP } from './schema';

/** Limite de l'API : 100 éléments par propriété relation dans une même requête. */
export const MAX_LINKS = 100;
/** Limite de l'API : 2000 caractères par bloc de texte. */
export const MAX_NAME = 2000;
/** Blocs de texte relus au maximum par une requête de base (au-delà, l'API tronque). */
export const MAX_TEXT_CHUNKS = 25;

// L'ID de la propriété titre est toujours « title » : on l'écrit par ID, même si l'utilisateur a renommé « Nom ».
export const titleProps = (name: string) => ({
  title: { title: [{ type: 'text' as const, text: { content: name } }] },
});

export const positionProps = (x: number, y: number) => ({
  [PROP.x]: { number: Math.round(x) },
  [PROP.y]: { number: Math.round(y) },
});

export const linksProps = (ids: string[]) => ({
  [PROP.links]: { relation: ids.map((id) => ({ id })) },
});

export const newNodeProps = (name: string, x: number, y: number, kind: NodeKind = 'page', target: string | null = null) => ({
  ...titleProps(name),
  [PROP.type]: { select: { name: KIND_LABELS[kind] } },
  ...positionProps(x, y),
  ...(kind === 'shortcut' && target ? { [PROP.target]: { url: target } } : {}),
});

/**
 * Liens relus dans Notion + ajouts − retraits : les flèches ajoutées entre-temps par quelqu'un d'autre sont gardées.
 * Sans doublon ni flèche vers soi-même ; l'ordre existant est conservé.
 */
export function applyLinkDelta(current: string[], add: string[], remove: string[], self?: string): string[] {
  const key = (id: string) => canonicalId(id) ?? id;
  const removed = new Set(remove.map(key));
  const out = current.filter((id) => !removed.has(key(id)));
  const seen = new Set(out.map(key));
  for (const id of add) {
    const k = key(id);
    if (seen.has(k) || (self && k === key(self))) continue;
    seen.add(k);
    out.push(id);
  }
  return out;
}

const num = (v: number | null) => ({ number: v === null ? null : Math.round(v) });

/** Style d'un nœud : seuls les champs présents dans le patch sont écrits (null = retour au défaut). */
export function nodeStyleProps(p: NodeStylePatch, colorOptions: Record<ColorName, string>): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  if (p.color !== undefined) props[PROP.color] = { select: p.color ? { name: colorOptions[p.color] } : null };
  if (p.shape !== undefined) props[PROP.shape] = { select: p.shape ? { name: SHAPE_LABELS[p.shape] } : null };
  if (p.width !== undefined) props[PROP.width] = num(p.width);
  if (p.height !== undefined) props[PROP.height] = num(p.height);
  if (p.fontSize !== undefined) props[PROP.fontSize] = { number: p.fontSize };
  if (p.x !== undefined && p.y !== undefined) Object.assign(props, positionProps(p.x, p.y));
  return props;
}

/** Découpe un texte en blocs de 2000 caractères au plus, sans couper un emoji (paire de substitution). */
export function textChunks(text: string, max = MAX_NAME): string[] {
  const chunks: string[] = [];
  let i = 0;
  while (i < text.length) {
    let end = Math.min(i + max, text.length);
    const last = text.charCodeAt(end - 1);
    if (end < text.length && last >= 0xd800 && last <= 0xdbff) end--;
    chunks.push(text.slice(i, end));
    i = end;
  }
  return chunks;
}

/** Styles des flèches sortantes : JSON dans une propriété texte, découpé en blocs. */
export function edgeStylesProps(styles: EdgeStyles) {
  const json = Object.keys(styles).length ? JSON.stringify(styles) : '';
  const chunks = textChunks(json);
  if (chunks.length > MAX_TEXT_CHUNKS) throw new Error('Trop de styles de flèches sur ce nœud.');
  return { [PROP.edgeStyles]: { rich_text: chunks.map((content) => ({ type: 'text' as const, text: { content } })) } };
}
