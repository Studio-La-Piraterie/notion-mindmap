// Propriétés des fiches côté Notion : lecture du schéma et des valeurs, forme des écritures. Fonctions pures, testées.
import {
  DEFAULT_STATUS_OPTIONS,
  DESCRIPTION,
  isAppProp,
  isHiddenProp,
  NOTION_TYPES,
  optionColor,
  propDescription,
  propTypeFromNotion,
  TAGS,
  type MindmapSchema,
  type PropDef,
  type PropOption,
  type PropType,
  type PropValue,
} from '@shared/props';
import { PROP } from './schema';

/** Propriétés de la base gérées par l'app (jamais proposées comme propriétés personnalisées). */
export const SYSTEM_PROPS = new Set<string>([...Object.values(PROP), DESCRIPTION, TAGS]);

type RawOption = { id?: string; name: string; color?: string };
export type RawProp = {
  type: string;
  description?: string | null;
  select?: { options?: RawOption[] };
  multi_select?: { options?: RawOption[] };
  status?: { options?: RawOption[] };
  number?: { format?: string };
};

const optionsOf = (p: RawProp): PropOption[] =>
  ((p as Record<string, { options?: RawOption[] } | undefined>)[p.type]?.options ?? []).map((o) => ({ name: o.name, color: optionColor(o.color) }));

/** Schéma utile à l'interface : options de Tags et propriétés ajoutées depuis l'app (marquées dans leur description). */
export function readSchema(properties: Record<string, RawProp>): MindmapSchema {
  const tags = properties[TAGS]?.type === 'multi_select' ? optionsOf(properties[TAGS]) : [];
  const props: PropDef[] = [];
  for (const [name, p] of Object.entries(properties)) {
    const type = propTypeFromNotion(p.type);
    if (!type || SYSTEM_PROPS.has(name) || !isAppProp(p.description)) continue;
    props.push({ name, type, options: optionsOf(p), hidden: isHiddenProp(p.description) });
  }
  return { tags, props };
}

type RawValue = {
  type?: string;
  rich_text?: { plain_text: string }[];
  number?: number | null;
  checkbox?: boolean;
  select?: { name: string } | null;
  status?: { name: string } | null;
  multi_select?: { name: string }[];
  date?: { start: string } | null;
  url?: string | null;
};

/** Valeur d'une propriété de page, ou undefined si son type n'est pas géré. */
export function readValue(p: RawValue | undefined): PropValue | undefined {
  switch (p?.type) {
    case 'rich_text':
      return (p.rich_text ?? []).map((t) => t.plain_text).join('') || null;
    case 'number':
      return typeof p.number === 'number' && Number.isFinite(p.number) ? p.number : null;
    case 'checkbox':
      return p.checkbox === true;
    case 'select':
      return p.select?.name ?? null;
    case 'status':
      return p.status?.name ?? null;
    case 'multi_select':
      return (p.multi_select ?? []).map((o) => o.name);
    case 'date':
      return p.date?.start ?? null;
    case 'url':
      return p.url || null;
    default:
      return undefined;
  }
}

/** Description, Tags et valeurs des autres propriétés (de type géré) d'une page de la base. */
export function readValues(properties: Record<string, unknown>) {
  const desc = readValue(properties[DESCRIPTION] as RawValue | undefined);
  const tags = readValue(properties[TAGS] as RawValue | undefined);
  const props: Record<string, PropValue> = {};
  for (const [name, p] of Object.entries(properties)) {
    if (SYSTEM_PROPS.has(name)) continue;
    const v = readValue(p as RawValue);
    if (v !== undefined) props[name] = v;
  }
  return {
    description: typeof desc === 'string' ? desc : null,
    tags: Array.isArray(tags) ? tags : [],
    props,
  };
}

/** Valeur à écrire dans Notion pour un type. */
export function valuePayload(type: PropType, v: PropValue): Record<string, unknown> {
  switch (type) {
    case 'text':
      return { rich_text: typeof v === 'string' && v ? [{ type: 'text', text: { content: v } }] : [] };
    case 'number':
      return { number: typeof v === 'number' ? v : null };
    case 'checkbox':
      return { checkbox: v === true };
    case 'select':
      return { select: typeof v === 'string' && v ? { name: v } : null };
    case 'status':
      return { status: typeof v === 'string' && v ? { name: v } : null };
    case 'multi_select':
      return { multi_select: Array.isArray(v) ? v.map((name) => ({ name })) : [] };
    case 'date':
      return { date: typeof v === 'string' && v ? { start: v } : null };
    case 'url':
      return { url: typeof v === 'string' && v ? v : null };
  }
}

/** Configuration d'une nouvelle propriété de l'app. */
export function newPropConfig(type: PropType): Record<string, unknown> {
  const t = NOTION_TYPES[type];
  const config =
    type === 'number' ? { format: 'number' } : type === 'status' ? { options: DEFAULT_STATUS_OPTIONS } : type === 'select' || type === 'multi_select' ? { options: [] } : {};
  return { type: t, [t]: config, description: propDescription(false) };
}

/** Mise à jour du schéma qui ajoute des options (on garde les existantes, avec leur ID). */
export function addOptionsUpdate(p: RawProp, names: string[], colorFor: (i: number) => string): Record<string, unknown> {
  const existing = ((p as Record<string, { options?: RawOption[] } | undefined>)[p.type]?.options ?? []).map((o) =>
    o.id ? { id: o.id, name: o.name, color: o.color } : { name: o.name, color: o.color },
  );
  return { [p.type]: { options: [...existing, ...names.map((name, i) => ({ name, color: colorFor(i) }))] } };
}
