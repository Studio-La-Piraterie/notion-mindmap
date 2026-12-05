// Propriétés de style (étape 5) à ajouter à une base « Nœuds » existante. Fonction pure, testée.
import { COLORS, COLOR_LABELS, SHAPES, SHAPE_LABELS, type ColorName } from '@shared/styles';
import { KIND_LABELS, PROP, type SchemaProperty, type SelectOption } from './schema';
import { DESCRIPTION, TAGS } from '@shared/props';

export type StyleSchemaPlan = {
  /** Propriétés à créer ou compléter (dataSources.update), null si rien à faire. */
  update: Record<string, unknown> | null;
  /** Nom de l'option du select Couleur à écrire pour chaque couleur. */
  colorOptions: Record<ColorName, string>;
  /** Propriétés qui existent déjà avec un autre type : on ne peut pas les utiliser. */
  conflicts: string[];
};

const keep = (o: SelectOption) => (o.id ? { id: o.id, name: o.name, color: o.color } : { name: o.name, color: o.color });

export function planStyleSchema(properties: Record<string, SchemaProperty>): StyleSchemaPlan {
  const update: Record<string, unknown> = {};
  const conflicts: string[] = [];
  const colorOptions = {} as Record<ColorName, string>;

  /** Select : on garde toutes les options existantes (avec leur ID) et on ajoute celles qui manquent. */
  const select = (name: string, wanted: { name: string; color: string }[], match: (o: SelectOption, w: { name: string; color: string }) => boolean) => {
    const p = properties[name];
    if (p && p.type !== 'select') return conflicts.push(name), [];
    const existing = p?.select?.options ?? [];
    const missing = wanted.filter((w) => !existing.some((o) => match(o, w)));
    if (!p || missing.length) update[name] = { type: 'select', select: { options: [...existing.map(keep), ...missing] } };
    return existing;
  };

  // Couleur : une option par couleur Notion ; on réutilise l'option existante de cette couleur, quel que soit son nom.
  const taken = new Set((properties[PROP.color]?.select?.options ?? []).map((o) => o.name.toLowerCase()));
  const colorWanted = COLORS.map((c) => {
    const label = taken.has(COLOR_LABELS[c].toLowerCase()) ? `${COLOR_LABELS[c]} (${c})` : COLOR_LABELS[c];
    return { name: label, color: c };
  });
  const colors = select(PROP.color, colorWanted, (o, w) => o.color === w.color);
  for (const c of COLORS) colorOptions[c] = colors.find((o) => o.color === c)?.name ?? colorWanted.find((w) => w.color === c)!.name;

  select(PROP.shape, SHAPES.map((s) => ({ name: SHAPE_LABELS[s], color: 'default' })), (o, w) => o.name.toLowerCase() === w.name.toLowerCase());
  select(PROP.type, [{ name: KIND_LABELS.text, color: 'gray' }, { name: KIND_LABELS.frame, color: 'orange' }], (o, w) => o.name === w.name);

  for (const name of [PROP.width, PROP.height, PROP.fontSize]) {
    const p = properties[name];
    if (!p) update[name] = { type: 'number', number: { format: 'number' } };
    else if (p.type !== 'number') conflicts.push(name);
  }
  const es = properties[PROP.edgeStyles];
  if (!es) update[PROP.edgeStyles] = { type: 'rich_text', rich_text: {} };
  else if (es.type !== 'rich_text') conflicts.push(PROP.edgeStyles);

  // Fiche (étape 9) : Description et Tags, propriétés obligatoires.
  const desc = properties[DESCRIPTION];
  if (!desc) update[DESCRIPTION] = { type: 'rich_text', rich_text: {} };
  else if (desc.type !== 'rich_text') conflicts.push(DESCRIPTION);
  const tags = properties[TAGS];
  if (!tags) update[TAGS] = { type: 'multi_select', multi_select: { options: [] } };
  else if (tags.type !== 'multi_select') conflicts.push(TAGS);

  return { update: Object.keys(update).length ? update : null, colorOptions, conflicts };
}
