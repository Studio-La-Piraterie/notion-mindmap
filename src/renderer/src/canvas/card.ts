// Fiche d'un nœud Page : ce qui s'affiche sur le canva, et les modifications locales des valeurs.
// Fonctions pures, testées.
import type { MindmapData, MindmapNode } from '@shared/types';
import type { ColorName, NodeShape } from '@shared/styles';
import {
  DEFAULT_STATUS_OPTIONS,
  DESCRIPTION,
  EMPTY_SCHEMA,
  formatDay,
  isEmptyValue,
  nextOptionColor,
  TAGS,
  type MindmapSchema,
  type OptionColor,
  type PropDef,
  type PropOption,
  type PropType,
  type PropValue,
} from '@shared/props';
import { PALETTE } from './palette';

/** Formes qui s'affichent en fiche (les autres gardent leur dessin : post-it, losange…). */
export const CARD_SHAPES: NodeShape[] = ['rounded', 'rectangle'];

export const isCardNode = (n: MindmapNode) => n.kind === 'page' && CARD_SHAPES.includes(n.shape ?? 'rounded');

export type Chip = { label: string; color: OptionColor };
export type Field = { label: string; text: string; type: PropType };
export type CardView = { image: string | null; description: string | null; chips: Chip[]; fields: Field[] };

/** Couleurs d'une pastille d'option (comme dans Notion : fond pâle, texte foncé). */
export const chipBackground = (c: OptionColor) => (c === 'default' ? '#e3e2e0' : PALETTE[c as ColorName].sticky);

const colorOf = (options: PropOption[], name: string): OptionColor => options.find((o) => o.name === name)?.color ?? 'default';

/** Texte d'une valeur simple (nombre, date, lien…). */
export function valueText(type: PropType, v: PropValue): string {
  if (type === 'checkbox') return v ? '✓' : '';
  if (type === 'date' && typeof v === 'string') return formatDay(v);
  if (type === 'url' && typeof v === 'string') {
    try {
      const u = new URL(v);
      return u.protocol === 'mailto:' ? v.slice(7) : u.hostname.replace(/^www\./, '') + (u.pathname.length > 1 ? '/…' : '');
    } catch {
      return v;
    }
  }
  if (type === 'number' && typeof v === 'number') return v.toLocaleString('fr-FR');
  return Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v);
}

/** Ce que la fiche affiche : seulement ce qui est rempli, propriétés masquées exclues. */
export function cardView(n: MindmapNode, schema: MindmapSchema = EMPTY_SCHEMA): CardView {
  const chips: Chip[] = (n.tags ?? []).map((t) => ({ label: t, color: colorOf(schema.tags, t) }));
  const fields: Field[] = [];
  for (const def of schema.props) {
    const v = n.props?.[def.name];
    if (def.hidden || isEmptyValue(v)) continue;
    if (def.type === 'select' || def.type === 'status') chips.push({ label: v as string, color: colorOf(def.options, v as string) });
    else if (def.type === 'multi_select') for (const o of v as string[]) chips.push({ label: o, color: colorOf(def.options, o) });
    else fields.push({ label: def.name, text: valueText(def.type, v as PropValue), type: def.type });
  }
  return { image: n.image ?? null, description: n.description?.trim() || null, chips, fields };
}

export const hasCardContent = (v: CardView) => !!(v.image || v.description || v.chips.length || v.fields.length);

/** Valeur actuelle d'une propriété (par nom Notion) sur un nœud. */
export function nodeValue(n: MindmapNode, name: string, type: PropType): PropValue {
  if (name === DESCRIPTION) return n.description ?? null;
  if (name === TAGS) return n.tags ?? [];
  const v = n.props?.[name];
  if (v === undefined) return type === 'checkbox' ? false : type === 'multi_select' ? [] : null;
  return v;
}

/** Modification locale des valeurs d'un nœud. */
export function setNodeValues(id: string, values: Record<string, PropValue>) {
  return (d: MindmapData): MindmapData => ({
    ...d,
    nodes: d.nodes.map((n) => {
      if (n.id !== id) return n;
      const next = { ...n, props: { ...n.props } };
      for (const [k, v] of Object.entries(values)) {
        if (k === DESCRIPTION) next.description = typeof v === 'string' ? v : null;
        else if (k === TAGS) next.tags = Array.isArray(v) ? v : [];
        else next.props[k] = v;
      }
      return next;
    }),
  });
}

/** Les options inconnues d'une valeur sont ajoutées au schéma local (même couleur que celle que Notion recevra). */
export function withNewOptions(schema: MindmapSchema, values: Record<string, PropValue>): MindmapSchema {
  let next = schema;
  const add = (options: PropOption[], v: PropValue) => {
    const names = typeof v === 'string' ? [v] : Array.isArray(v) ? v : [];
    const out = [...options];
    for (const name of names) if (name && !out.some((o) => o.name === name)) out.push({ name, color: nextOptionColor(out) });
    return out.length === options.length ? options : out;
  };
  for (const [k, v] of Object.entries(values)) {
    if (k === TAGS) {
      const tags = add(next.tags, v);
      if (tags !== next.tags) next = { ...next, tags };
      continue;
    }
    const def = next.props.find((p) => p.name === k);
    if (!def || !['select', 'multi_select', 'status'].includes(def.type)) continue;
    const options = add(def.options, v);
    if (options !== def.options) next = { ...next, props: next.props.map((p) => (p === def ? { ...p, options } : p)) };
  }
  return next;
}

export const setSchema = (schema: MindmapSchema) => (d: MindmapData): MindmapData => ({ ...d, schema });

/** Schéma local après une action sur les propriétés (affiché tout de suite, Notion confirme ensuite). */
export function schemaAfter(schema: MindmapSchema, action: PropAction): MindmapSchema {
  switch (action.t) {
    case 'add': {
      const def: PropDef = { name: action.name, type: action.type, options: action.type === 'status' ? DEFAULT_STATUS_OPTIONS : [], hidden: false };
      return { ...schema, props: [...schema.props, def] };
    }
    case 'rename':
      return { ...schema, props: schema.props.map((p) => (p.name === action.name ? { ...p, name: action.to } : p)) };
    case 'hide':
      return { ...schema, props: schema.props.map((p) => (p.name === action.name ? { ...p, hidden: action.hidden } : p)) };
    case 'delete':
      return { ...schema, props: schema.props.filter((p) => p.name !== action.name) };
  }
}

export type PropAction =
  | { t: 'add'; name: string; type: PropType }
  | { t: 'rename'; name: string; to: string }
  | { t: 'hide'; name: string; hidden: boolean }
  | { t: 'delete'; name: string };

/** Valeurs des nœuds rangées sous le nouveau nom d'une propriété renommée. */
export const renamePropValues = (from: string, to: string) => (d: MindmapData): MindmapData => ({
  ...d,
  nodes: d.nodes.map((n) => {
    if (!n.props || !(from in n.props)) return n;
    const { [from]: v, ...rest } = n.props;
    return { ...n, props: { ...rest, [to]: v } };
  }),
});
