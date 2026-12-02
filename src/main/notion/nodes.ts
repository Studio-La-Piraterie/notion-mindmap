// Conversion d'une ligne de la base « Nœuds » (page Notion) en MindmapNode.
import type { MindmapNode } from '@shared/types';
import { pageAppUrl } from '@shared/notion-ids';
import { PROP } from './schema';

/** Forme minimale d'une page renvoyée par dataSources.query (propriétés lues de façon défensive). */
export type RawPage = {
  id: string;
  last_edited_time: string;
  icon: { type: string; emoji?: string } | null;
  properties: Record<string, unknown>;
};

type AnyProp = {
  id?: string;
  type?: string;
  title?: { plain_text: string }[];
  select?: { name: string; color?: string } | null;
  url?: string | null;
  number?: number | null;
  relation?: { id: string }[];
  has_more?: boolean;
};

const prop = (page: RawPage, name: string) => page.properties[name] as AnyProp | undefined;
const num = (p?: AnyProp) => (p?.type === 'number' && typeof p.number === 'number' && Number.isFinite(p.number) ? p.number : null);

export type ParsedNode = {
  node: MindmapNode;
  /** Liens tronqués par l'API (> 25) : à compléter via pages.properties.retrieve. */
  linksTruncated: { propertyId: string } | null;
};

export function pageToNode(page: RawPage): ParsedNode {
  const title = Object.values(page.properties).find((p) => (p as AnyProp).type === 'title') as AnyProp | undefined;
  const type = prop(page, PROP.type);
  const color = prop(page, PROP.color);
  const target = prop(page, PROP.target);
  const links = prop(page, PROP.links);
  const colorName = color?.type === 'select' ? (color.select?.color ?? null) : null;

  return {
    node: {
      id: page.id,
      name: title?.title?.map((t) => t.plain_text).join('') ?? '',
      kind: type?.type === 'select' && type.select?.name === 'Raccourci' ? 'shortcut' : 'page',
      target: target?.type === 'url' ? (target.url ?? null) : null,
      x: num(prop(page, PROP.x)),
      y: num(prop(page, PROP.y)),
      color: colorName && colorName !== 'default' ? colorName : null,
      links: links?.type === 'relation' ? (links.relation ?? []).map((r) => r.id) : [],
      icon: page.icon?.type === 'emoji' ? (page.icon.emoji ?? null) : null,
      url: pageAppUrl(page.id),
      lastEditedTime: page.last_edited_time,
    },
    linksTruncated: links?.type === 'relation' && links.has_more && links.id ? { propertyId: links.id } : null,
  };
}
