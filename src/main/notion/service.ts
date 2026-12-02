// Accès à l'API Notion depuis le processus principal (le token ne quitte jamais ce processus).
import {
  APIErrorCode,
  APIResponseError,
  Client,
  ClientErrorCode,
  isFullDataSource,
  isFullPage,
  isNotionClientError,
  type DataSourceObjectResponse,
  type PageObjectResponse,
} from '@notionhq/client';
import type { AppError, MindmapData, MindmapNode, MindmapSummary, NewNodeInput, NodePosition, PageRef } from '@shared/types';
import { pageAppUrl } from '@shared/notion-ids';
import { rateLimitedFetch } from './rate-limit';
import { isMindmapSchema, type SchemaProperty } from './schema';
import { pageToNode, type RawPage } from './nodes';
import { linksProps, newNodeProps, positionProps, titleProps, withLink } from './writes';

export function pageTitle(page: PageObjectResponse): string {
  for (const prop of Object.values(page.properties)) {
    if (prop.type === 'title') return prop.title.map((t) => t.plain_text).join('') || 'Sans titre';
  }
  return 'Sans titre';
}

const pageIcon = (page: PageObjectResponse) => (page.icon?.type === 'emoji' ? page.icon.emoji : null);

export class NotionService {
  private readonly client: Client;

  constructor(token: string) {
    this.client = new Client({ auth: token, fetch: rateLimitedFetch() });
  }

  /** Vérifie le token ; renvoie le nom de la connexion. */
  async whoAmI(): Promise<string> {
    const me = await this.client.users.me({});
    return me.name ?? 'Connexion Notion';
  }

  /** Lit tous les nœuds d'une mindmap. */
  loadMindmap(dataSourceId: string): Promise<MindmapData> {
    return new NotionMindmapReader(this.client).load(dataSourceId);
  }

  async getPage(pageId: string): Promise<PageRef> {
    const page = await this.client.pages.retrieve({ page_id: pageId });
    if (!isFullPage(page)) throw new Error('Réponse partielle pour la page ' + pageId);
    return { id: page.id, title: pageTitle(page), url: pageAppUrl(page.id) };
  }

  /** Toutes les mindmaps visibles par la connexion : bases « Nœuds » reconnues + leur page conteneur. */
  async listMindmaps(): Promise<MindmapSummary[]> {
    const sources: DataSourceObjectResponse[] = [];
    let cursor: string | undefined;
    do {
      const res = await this.client.search({
        filter: { property: 'object', value: 'data_source' },
        start_cursor: cursor,
        page_size: 100,
      });
      for (const r of res.results) {
        if (isFullDataSource(r) && !r.in_trash && isMindmapSchema(r.id, r.properties as Record<string, SchemaProperty>)) {
          sources.push(r);
        }
      }
      cursor = res.has_more ? (res.next_cursor ?? undefined) : undefined;
    } while (cursor);

    const result: MindmapSummary[] = [];
    for (const ds of sources) {
      if (ds.parent.type !== 'database_id' || ds.database_parent.type !== 'page_id') continue;
      try {
        const page = await this.client.pages.retrieve({ page_id: ds.database_parent.page_id });
        if (!isFullPage(page) || page.in_trash) continue;
        result.push({
          pageId: page.id,
          title: pageTitle(page),
          icon: pageIcon(page),
          url: pageAppUrl(page.id),
          databaseId: ds.parent.database_id,
          dataSourceId: ds.id,
          lastEditedTime: [page.last_edited_time, ds.last_edited_time].sort().at(-1)!,
        });
      } catch (e) {
        if (toAppError(e).code === 'not_found') continue; // page conteneur non partagée : on l'ignore
        throw e;
      }
    }
    return result.sort((a, b) => b.lastEditedTime.localeCompare(a.lastEditedTime));
  }

  // --- Écriture (étape 3) ---------------------------------------------------------------

  /** Crée la page du nœud dans la base, puis l'ajoute aux liens du parent s'il y en a un. */
  async createNode(input: NewNodeInput): Promise<MindmapNode> {
    const page = await this.client.pages.create({
      parent: { type: 'data_source_id', data_source_id: input.dataSourceId },
      properties: newNodeProps(input.name, input.x, input.y) as never,
    });
    if (!isFullPage(page)) throw new Error('Réponse partielle à la création du nœud');
    if (input.parent) await this.setLinks(input.parent.id, withLink(input.parent.links, page.id));
    return pageToNode(page as unknown as RawPage).node;
  }

  async renameNode(pageId: string, name: string): Promise<void> {
    await this.client.pages.update({ page_id: pageId, properties: titleProps(name) as never });
  }

  /** Une requête par nœud (l'API ne regroupe pas) ; le limiteur de débit les espace. */
  async moveNodes(positions: NodePosition[]): Promise<void> {
    for (const p of positions) {
      await this.client.pages.update({ page_id: p.id, properties: positionProps(p.x, p.y) as never });
    }
  }

  /** Remplace la liste des enfants d'un nœud (relation Liens). */
  async setLinks(pageId: string, links: string[]): Promise<void> {
    await this.client.pages.update({ page_id: pageId, properties: linksProps(links) as never });
  }

  /** Supprimer = mettre à la corbeille Notion : réversible, les liens réapparaissent à la restauration. */
  async trashNodes(pageIds: string[]): Promise<void> {
    for (const id of pageIds) await this.client.pages.update({ page_id: id, in_trash: true });
  }
}

export class NotionMindmapReader {
  constructor(private readonly client: Client) {}

  /** Lit tous les nœuds d'une mindmap (pagination + liens au-delà de 25 complétés). */
  async load(dataSourceId: string): Promise<MindmapData> {
    const nodes: MindmapNode[] = [];
    let cursor: string | undefined;
    do {
      const res = await this.client.dataSources.query({ data_source_id: dataSourceId, start_cursor: cursor, page_size: 100 });
      for (const r of res.results) {
        if (!isFullPage(r) || r.in_trash) continue;
        const { node, linksTruncated } = pageToNode(r as unknown as RawPage);
        if (linksTruncated) node.links = await this.allRelationIds(r.id, linksTruncated.propertyId);
        nodes.push(node);
      }
      cursor = res.has_more ? (res.next_cursor ?? undefined) : undefined;
    } while (cursor);
    return { dataSourceId, nodes, fetchedAt: new Date().toISOString() };
  }

  private async allRelationIds(pageId: string, propertyId: string): Promise<string[]> {
    const ids: string[] = [];
    let cursor: string | undefined;
    do {
      const res = await this.client.pages.properties.retrieve({ page_id: pageId, property_id: propertyId, start_cursor: cursor });
      if (res.object !== 'list') break;
      for (const item of res.results) if (item.type === 'relation') ids.push(item.relation.id);
      cursor = res.has_more ? (res.next_cursor ?? undefined) : undefined;
    } while (cursor);
    return ids;
  }
}

/** Traduit une erreur (API Notion, réseau…) en erreur présentable à l'utilisateur. */
export function toAppError(e: unknown): AppError {
  if (APIResponseError.isAPIResponseError(e)) {
    switch (e.code) {
      case APIErrorCode.Unauthorized:
        return { code: 'unauthorized', message: 'Token Notion invalide, expiré ou révoqué.' };
      case APIErrorCode.RestrictedResource:
        return { code: 'unauthorized', message: 'La connexion Notion n’a pas les droits nécessaires (lecture, modification, insertion de contenu).' };
      case APIErrorCode.ObjectNotFound:
        return { code: 'not_found', message: 'Page introuvable, ou non partagée avec la connexion Notion.' };
      default:
        return { code: 'unknown', message: `Erreur Notion (${e.code}) : ${e.message}` };
    }
  }
  if (isNotionClientError(e) && e.code === ClientErrorCode.RequestTimeout) {
    return { code: 'network', message: 'Notion ne répond pas (délai dépassé).' };
  }
  if (e instanceof TypeError && /fetch failed|network/i.test(e.message)) {
    return { code: 'network', message: 'Impossible de joindre Notion. Vérifie ta connexion Internet.' };
  }
  return { code: 'unknown', message: e instanceof Error ? e.message : String(e) };
}
