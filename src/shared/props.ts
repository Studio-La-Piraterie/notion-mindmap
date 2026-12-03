// Propriétés des fiches : Description et Tags (obligatoires) + propriétés personnalisées ajoutées depuis l'app.
// Partagé par le processus principal (lecture / écriture Notion) et l'interface. Fonctions pures, testées.
import { isColor, type ColorName } from './styles';

export const DESCRIPTION = 'Description';
export const TAGS = 'Tags';

/** Types de propriétés qu'on peut ajouter depuis l'app (dans l'ordre du menu). */
export const PROP_TYPES = ['text', 'number', 'checkbox', 'select', 'multi_select', 'status', 'date', 'url'] as const;
export type PropType = (typeof PROP_TYPES)[number];

export const PROP_TYPE_LABELS: Record<PropType, string> = {
  text: 'Texte',
  number: 'Nombre',
  checkbox: 'Case à cocher',
  select: 'Sélection',
  multi_select: 'Multi-sélection',
  status: 'Statut',
  date: 'Date',
  url: 'URL',
};

export const PROP_TYPE_ICONS: Record<PropType, string> = {
  text: '≡',
  number: '#',
  checkbox: '☑',
  select: '⌄',
  multi_select: '☰',
  status: '◔',
  date: '📅',
  url: '🔗',
};

/** Type Notion correspondant. */
export const NOTION_TYPES: Record<PropType, string> = {
  text: 'rich_text',
  number: 'number',
  checkbox: 'checkbox',
  select: 'select',
  multi_select: 'multi_select',
  status: 'status',
  date: 'date',
  url: 'url',
};

export const propTypeFromNotion = (t: string | undefined): PropType | null =>
  (Object.entries(NOTION_TYPES).find(([, n]) => n === t)?.[0] as PropType | undefined) ?? null;

export type OptionColor = ColorName | 'default';
export type PropOption = { name: string; color: OptionColor };
export type PropDef = { name: string; type: PropType; options: PropOption[]; hidden: boolean };

/**
 * Valeur d'une propriété : texte / URL / date (AAAA-MM-JJ) / sélection / statut → texte ; multi-sélection → liste ;
 * nombre ; case à cocher. null = vide.
 */
export type PropValue = string | number | boolean | string[] | null;

/** Ce que l'interface doit savoir de la base « Nœuds » pour afficher et modifier les fiches. */
export type MindmapSchema = {
  /** Options de Tags (vide si la propriété n'existe pas encore : elle est créée à la première écriture). */
  tags: PropOption[];
  /** Propriétés ajoutées depuis l'app, dans l'ordre de Notion. */
  props: PropDef[];
};

export const EMPTY_SCHEMA: MindmapSchema = { tags: [], props: [] };

/** Options de départ d'un Statut (Notion en exige au moins une). */
export const DEFAULT_STATUS_OPTIONS: PropOption[] = [
  { name: 'À faire', color: 'gray' },
  { name: 'En cours', color: 'blue' },
  { name: 'Fini', color: 'green' },
];

// --- Marquage des propriétés de l'app (description de la propriété dans Notion) ------------

/** Les propriétés ajoutées directement dans Notion ne s'affichent pas sur le canva : seules celles marquées ainsi. */
export const APP_PROP_MARK = 'Propriété ajoutée depuis l’app Mindmap';
const HIDDEN_MARK = 'masquée sur le canva';

export const propDescription = (hidden: boolean) => (hidden ? `${APP_PROP_MARK} (${HIDDEN_MARK})` : APP_PROP_MARK);
export const isAppProp = (description: string | null | undefined) => !!description?.includes(APP_PROP_MARK);
export const isHiddenProp = (description: string | null | undefined) => !!description?.includes(HIDDEN_MARK);

export const MAX_PROP_NAME = 100;
export const MAX_TEXT = 2000;
export const MAX_OPTIONS = 100;

/** Couleur d'option valide (sinon défaut). */
export const optionColor = (c: unknown): OptionColor => (isColor(c) ? c : 'default');

/** Couleurs des nouvelles options, tour à tour (comme Notion). */
export const OPTION_COLORS: OptionColor[] = ['blue', 'green', 'orange', 'purple', 'pink', 'yellow', 'red', 'brown', 'gray'];
export const nextOptionColor = (existing: PropOption[]) => OPTION_COLORS[existing.length % OPTION_COLORS.length];

const isOptionName = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= 100 && !v.includes(',');

/** Nom de propriété saisi : espaces nettoyés ; null s'il est vide ou trop long. */
export function cleanPropName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const n = name.replace(/\s+/g, ' ').trim();
  return n && n.length <= MAX_PROP_NAME ? n : null;
}

/** Date AAAA-MM-JJ valide. */
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

const isUrl = (v: string) => {
  try {
    return ['http:', 'https:', 'mailto:'].includes(new URL(v).protocol);
  } catch {
    return false;
  }
};

/**
 * Valeur venue de l'interface, vérifiée et nettoyée pour un type ; `undefined` si elle est invalide.
 * Une chaîne vide vaut « vide » (null) pour les types texte.
 */
export function cleanPropValue(type: PropType, v: unknown): PropValue | undefined {
  if (v === null) return type === 'checkbox' ? false : type === 'multi_select' ? [] : null;
  switch (type) {
    case 'text':
      return typeof v === 'string' && v.length <= MAX_TEXT ? (v.trim() ? v : null) : undefined;
    case 'url':
      if (typeof v !== 'string' || v.length > 2000) return undefined;
      return v.trim() === '' ? null : isUrl(v.trim()) ? v.trim() : undefined;
    case 'date':
      return typeof v === 'string' && (v === '' || isDay(v)) ? v || null : undefined;
    case 'number':
      return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e15 ? v : undefined;
    case 'checkbox':
      return typeof v === 'boolean' ? v : undefined;
    case 'select':
    case 'status':
      return v === '' ? null : isOptionName(v) ? v.trim() : undefined;
    case 'multi_select':
      if (!Array.isArray(v) || v.length > MAX_OPTIONS || !v.every(isOptionName)) return undefined;
      return [...new Set(v.map((x) => x.trim()))];
  }
}

/** Une valeur « vide » ne s'affiche pas sur une fiche non sélectionnée. */
export const isEmptyValue = (v: PropValue | undefined) => v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && v.length === 0);

/** Options à ajouter au schéma pour pouvoir écrire `value` (un Statut refuse une option inconnue). */
export function missingOptions(def: { options: PropOption[] }, value: PropValue): string[] {
  const names = typeof value === 'string' ? [value] : Array.isArray(value) ? value : [];
  const known = new Set(def.options.map((o) => o.name));
  return names.filter((n) => !known.has(n));
}

/** Date AAAA-MM-JJ → « 3 déc. 2026 ». */
export function formatDay(v: string): string {
  const [y, m, d] = v.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return v;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(y, m - 1, d));
}
