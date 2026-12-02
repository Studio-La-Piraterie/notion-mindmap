// Schéma de la base « Nœuds » d'une mindmap (voir PLAN.md §1) et reconnaissance d'une base existante.

export const PROP = {
  name: 'Nom',
  type: 'Type',
  target: 'Cible',
  links: 'Liens',
  x: 'X',
  y: 'Y',
  color: 'Couleur',
} as const;

/** Forme minimale d'une propriété de schéma renvoyée par l'API (data source). */
export type SchemaProperty = { type: string; relation?: { data_source_id?: string } };

/**
 * Une data source est une base « Nœuds » de mindmap si elle a X et Y (nombre), Type (select)
 * et Liens (relation vers elle-même). Nom/Cible/Couleur ne sont pas exigés : l'utilisateur
 * peut les avoir renommés ou supprimés sans casser la lecture.
 */
export function isMindmapSchema(dataSourceId: string, properties: Record<string, SchemaProperty>): boolean {
  const p = properties;
  const sameId = (a?: string) => !!a && a.replace(/-/g, '') === dataSourceId.replace(/-/g, '');
  return (
    p[PROP.x]?.type === 'number' &&
    p[PROP.y]?.type === 'number' &&
    p[PROP.type]?.type === 'select' &&
    p[PROP.links]?.type === 'relation' &&
    sameId(p[PROP.links]?.relation?.data_source_id)
  );
}
