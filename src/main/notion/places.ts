// Endroits où créer une mindmap : une page (sous-page ou dans la page même) ou une base (nouvelle ligne).
// Fonctions pures, testées.
import type { DataSourceObjectResponse } from '@notionhq/client';
import type { PlaceHit } from '@shared/types';
import { pageAppUrl } from '@shared/notion-ids';
import { isMindmapSchema, type SchemaProperty } from './schema';

/**
 * Base proposée comme endroit, ou null : à la corbeille, base « Nœuds » d'une mindmap (y ajouter une ligne
 * créerait un nœud), ou base synchronisée depuis un autre service (lignes en lecture seule).
 */
export function dataSourcePlace(ds: DataSourceObjectResponse): PlaceHit | null {
  if (ds.in_trash || ds.sync_metadata) return null;
  if (isMindmapSchema(ds.id, ds.properties as Record<string, SchemaProperty>)) return null;
  const title = ds.title.map((t) => t.plain_text).join('').trim() || 'Base sans titre';
  const dbId = ds.parent.type === 'database_id' ? ds.parent.database_id : ds.id;
  return { kind: 'database', id: ds.id, title, icon: ds.icon?.type === 'emoji' ? ds.icon.emoji : null, url: pageAppUrl(dbId) };
}

/** Nom de la propriété titre d'une base (« Nom », « Name », « Projet »…). */
export function titlePropertyName(properties: Record<string, { type: string }>): string | null {
  return Object.entries(properties).find(([, p]) => p.type === 'title')?.[0] ?? null;
}
