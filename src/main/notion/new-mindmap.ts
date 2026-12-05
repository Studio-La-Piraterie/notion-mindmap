// Nouvelle mindmap : schéma de la base « Nœuds » et contenu de la page conteneur. Fonctions pures, testées.
import { KIND_LABELS, PROP } from './schema';
import { planStyleSchema } from './style-schema';

/** Port du serveur local de l'app (lien « Ouvrir dans Mindmap » écrit dans les pages Notion). */
export const APP_PORT = 47615;

/** Icône des pages conteneurs créées par l'app. */
export const MINDMAP_ICON = '🧠';
export const NODES_DB_TITLE = 'Nœuds';
export const OPEN_LINK_LABEL = '🔗 Ouvrir dans Mindmap';

/** Lien vers l'app, écrit dans la page conteneur : `http://localhost:47615/open/<id de la page>`. */
export const openLinkUrl = (pageId: string) => `http://localhost:${APP_PORT}/open/${pageId.replace(/-/g, '').toLowerCase()}`;

/**
 * Propriétés de la base « Nœuds » à sa création, styles compris. La relation Liens vers elle-même
 * ne peut être ajoutée qu'ensuite (il faut l'ID de la data source créée) : voir `linksProperty`.
 */
export function newNodesProperties(): Record<string, unknown> {
  const { [PROP.type]: _type, ...style } = planStyleSchema({}).update ?? {};
  return {
    [PROP.name]: { type: 'title', title: {} },
    [PROP.type]: {
      type: 'select',
      select: {
        options: [
          { name: KIND_LABELS.page, color: 'blue' },
          { name: KIND_LABELS.shortcut, color: 'purple' },
          { name: KIND_LABELS.text, color: 'gray' },
          { name: KIND_LABELS.frame, color: 'orange' },
        ],
      },
    },
    [PROP.target]: { type: 'url', url: {} },
    [PROP.x]: { type: 'number', number: { format: 'number' } },
    [PROP.y]: { type: 'number', number: { format: 'number' } },
    ...style,
  };
}

/** Relation Liens vers la même base, sans propriété inverse. */
export const linksProperty = (dataSourceId: string) => ({
  [PROP.links]: { type: 'relation', relation: { data_source_id: dataSourceId, type: 'single_property', single_property: {} } },
});

/** Nom de mindmap saisi : espaces superflus retirés ; null s'il est vide ou trop long. */
export function cleanMindmapName(name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const n = name.replace(/\s+/g, ' ').trim();
  return n && n.length <= 200 ? n : null;
}

/** Bloc du premier niveau d'une page conteneur (ce qu'il faut pour savoir si l'app l'a écrit). */
export type TopBlock = { id: string; type: string; text?: string };

/**
 * Supprimer une mindmap : toute la page conteneur part à la corbeille si l'app l'a créée (icône 🧠) et qu'elle ne
 * contient que ce que l'app y a mis (lien « Ouvrir dans Mindmap » et base « Nœuds ») ; sinon (mindmap ajoutée dans
 * une page existante, ou contenu ajouté à la main), seuls ces blocs-là partent, le reste de la page est gardé.
 */
export function mindmapTrashPlan(icon: string | null, blocks: TopBlock[], databaseId: string): { page: true } | { page: false; blocks: string[] } {
  const plain = (id: string) => id.replace(/-/g, '').toLowerCase();
  const own = (b: TopBlock) => (b.type === 'child_database' && plain(b.id) === plain(databaseId)) || (b.type === 'paragraph' && b.text === OPEN_LINK_LABEL);
  if (icon === MINDMAP_ICON && blocks.every(own)) return { page: true };
  const ids = blocks.filter(own).map((b) => b.id);
  // Base « Nœuds » pas trouvée au premier niveau (dans une colonne, une bascule…) : on la retire quand même.
  if (!blocks.some((b) => b.type === 'child_database' && plain(b.id) === plain(databaseId))) ids.push(databaseId);
  return { page: false, blocks: ids };
}
