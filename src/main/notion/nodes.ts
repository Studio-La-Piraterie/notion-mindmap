// Conversion d'une ligne de la base « Nœuds » (page Notion) en MindmapNode.
import type { MindmapNode, NodeKind } from '@shared/types';
import { pageAppUrl } from '@shared/notion-ids';
import { isBoxSize, isColor, isFontSize, parseEdgeStyles, shapeFromLabel } from '@shared/styles';
import { KIND_LABELS, PROP } from './schema';
import { readValues } from './props-schema';

/** Forme minimale d'une page renvoyée par dataSources.query (propriétés lues de façon défensive). */
export type RawPage = {
  id: string;
  last_edited_time: string;
  icon: { type: string; emoji?: string } | null;
  cover?: { type: string; external?: { url: string }; file?: { url: string } } | null;
  properties: Record<string, unknown>;
};

type AnyProp = {
  id?: string;
  type?: string;
  title?: { plain_text: string }[];
  rich_text?: { plain_text: string }[];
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
  /** Image de couverture de la page (lien temporaire pour un fichier Notion), sinon null. */
  cover: string | null;
};

export function pageToNode(page: RawPage): ParsedNode {
  const title = Object.values(page.properties).find((p) => (p as AnyProp).type === 'title') as AnyProp | undefined;
  const type = prop(page, PROP.type);
  const color = prop(page, PROP.color);
  const target = prop(page, PROP.target);
  const links = prop(page, PROP.links);
  const colorName = color?.type === 'select' ? (color.select?.color ?? null) : null;
  const shape = prop(page, PROP.shape);
  const styles = prop(page, PROP.edgeStyles);
  const kindName = type?.type === 'select' ? type.select?.name : undefined;
  const sized = (p?: AnyProp) => {
    const v = num(p);
    return isBoxSize(v) ? Math.round(v) : null;
  };
  const fontSize = num(prop(page, PROP.fontSize));
  const values = readValues(page.properties);

  return {
    node: {
      id: page.id,
      name: title?.title?.map((t) => t.plain_text).join('') ?? '',
      kind: (Object.keys(KIND_LABELS) as NodeKind[]).find((k) => KIND_LABELS[k] === kindName) ?? 'page',
      target: target?.type === 'url' ? (target.url ?? null) : null,
      x: num(prop(page, PROP.x)),
      y: num(prop(page, PROP.y)),
      color: isColor(colorName) ? colorName : null,
      shape: shape?.type === 'select' ? shapeFromLabel(shape.select?.name) : null,
      width: sized(prop(page, PROP.width)),
      height: sized(prop(page, PROP.height)),
      fontSize: isFontSize(fontSize) ? fontSize : null,
      edgeStyles: styles?.type === 'rich_text' ? parseEdgeStyles((styles.rich_text ?? []).map((t) => t.plain_text).join('')) : {},
      links: links?.type === 'relation' ? (links.relation ?? []).map((r) => r.id) : [],
      description: values.description,
      tags: values.tags,
      props: values.props,
      icon: page.icon?.type === 'emoji' ? (page.icon.emoji ?? null) : null,
      url: pageAppUrl(page.id),
      lastEditedTime: page.last_edited_time,
    },
    linksTruncated: links?.type === 'relation' && links.has_more && links.id ? { propertyId: links.id } : null,
    cover: page.cover?.type === 'external' ? (page.cover.external?.url ?? null) : page.cover?.type === 'file' ? (page.cover.file?.url ?? null) : null,
  };
}
