// Endroits où créer une mindmap : une page (sous-page ou dans la page même) ou une base (nouvelle ligne).
// Fonctions pures, testées.
import type { DatabaseObjectResponse, DataSourceObjectResponse } from '@notionhq/client';
import { canonicalId } from '@shared/styles';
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

/**
 * Endroits d'une base lue avec `databases.retrieve` seul (une requête, sans le schéma) : une entrée par data source,
 * sauf data sources synchronisées et celles de `exclude` (bases « Nœuds » des mindmaps connues). Une base « Nœuds »
 * inconnue passe ici : elle est refusée à la création (`isMindmapSchema`).
 */
export function databaseEntryPlaces(db: DatabaseObjectResponse, exclude: ReadonlySet<string>): PlaceHit[] {
  if (db.in_trash) return [];
  const dbTitle = db.title.map((t) => t.plain_text).join('').trim() || 'Base sans titre';
  const icon = db.icon?.type === 'emoji' ? db.icon.emoji : null;
  return db.data_sources
    .filter((ref) => !ref.sync_metadata && !exclude.has(canonicalId(ref.id) ?? ref.id))
    .map((ref) => ({
      kind: 'database' as const,
      id: ref.id,
      title: db.data_sources.length > 1 ? `${dbTitle} — ${ref.name || 'Sans titre'}` : dbTitle,
      icon,
      url: pageAppUrl(db.id),
    }));
}

/** Nom de la propriété titre d'une base (« Nom », « Name », « Projet »…). */
export function titlePropertyName(properties: Record<string, { type: string }>): string | null {
  return Object.entries(properties).find(([, p]) => p.type === 'title')?.[0] ?? null;
}

/** Blocs qui peuvent contenir des sous-pages (colonnes, bascules, titres dépliables, encadrés…). */
const CONTAINERS = new Set(['column_list', 'column', 'toggle', 'callout', 'synced_block', 'quote', 'heading_1', 'heading_2', 'heading_3', 'heading_4']);

/** Rôle d'un bloc dans l'arbre des endroits : sous-page, base, bloc à explorer, ou rien. */
export function blockPlaceKind(block: { type: string; has_children?: boolean }): 'page' | 'database' | 'container' | null {
  if (block.type === 'child_page') return 'page';
  if (block.type === 'child_database') return 'database';
  return CONTAINERS.has(block.type) && block.has_children ? 'container' : null;
}
