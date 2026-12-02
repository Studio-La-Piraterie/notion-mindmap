// Propriétés Notion à écrire pour modifier un nœud (fonctions pures, testées).
import { PROP } from './schema';

/** Limite de l'API : 100 éléments par propriété relation dans une même requête. */
export const MAX_LINKS = 100;
/** Limite de l'API : 2000 caractères par bloc de texte. */
export const MAX_NAME = 2000;

// L'ID de la propriété titre est toujours « title » : on l'écrit par ID, même si l'utilisateur a renommé « Nom ».
export const titleProps = (name: string) => ({
  title: { title: [{ type: 'text' as const, text: { content: name } }] },
});

export const positionProps = (x: number, y: number) => ({
  [PROP.x]: { number: Math.round(x) },
  [PROP.y]: { number: Math.round(y) },
});

export const linksProps = (ids: string[]) => ({
  [PROP.links]: { relation: ids.map((id) => ({ id })) },
});

export const newNodeProps = (name: string, x: number, y: number) => ({
  ...titleProps(name),
  [PROP.type]: { select: { name: 'Page' } },
  ...positionProps(x, y),
});

/** Ajoute `id` à la liste sans doublon. */
export const withLink = (links: string[], id: string) => (links.includes(id) ? links : [...links, id]);
