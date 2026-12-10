// Accès à l'API Notion depuis le processus principal (le token ne quitte jamais ce processus).
import {
  APIErrorCode,
  APIResponseError,
  Client,
  isFullDatabase,
  isFullDataSource,
  isFullPage,
  type DataSourceObjectResponse,
  type PageObjectResponse,
} from '@notionhq/client';
import type { InboxComment, InboxData, MindmapData, MindmapNode, MindmapSummary, NewNodeInput, NodeCopy, NodePosition, NotionPerson, PageHit, PageRef, PlaceHit, PlaceNode, ValueConflict, ValuesSaved } from '@shared/types';
import { pageAppUrl, parsePageId } from '@shared/notion-ids';
import { rateLimitedFetch } from './rate-limit';
import { isMindmapSchema, type SchemaProperty } from './schema';
import { pageToNode, type RawPage } from './nodes';
import { applyLinkDelta, edgeStylesProps, linksProps, MAX_LINKS, newNodeProps, nodeStyleProps, positionProps, titleProps } from './writes';
import { planStyleSchema } from './style-schema';
import { linksProperty, MINDMAP_ICON, mindmapTrashPlan, newNodesProperties, NODES_DB_TITLE, OPEN_LINK_LABEL, openLinkUrl, type TopBlock } from './new-mindmap';
import { toInboxComment, toPeople, type RawComment } from './comments';
import { blockPlaceKind, databaseEntryPlaces, dataSourcePlace, titlePropertyName } from './places';
import { mergeEdgeStyles, type ColorName, type EdgeStyleSet, type NodeStylePatch } from '@shared/styles';
import {
  cleanPropName,
  cleanPropValue,
  DESCRIPTION,
  isAppProp,
  isEmptyValue,
  isHiddenProp,
  missingOptions,
  NOTION_TYPES,
  OPTION_COLORS,
  propDescription,
  propTypeFromNotion,
  TAGS,
  type MindmapSchema,
  type PropType,
  type PropValue,
} from '@shared/props';
import { existsSync } from 'node:fs';
import type { ImageSource } from '../images';
import { toAppError } from './errors';
import { isPresenceSchema, PRESENCE_DB_TITLE, PRESENCE_DESCRIPTION, PRESENCE_ICON, presenceFilter, presenceProperties, presenceRow, type PresenceBeat } from './presence';
import { addOptionsUpdate, newPropConfig, readSchema, readValue, SYSTEM_PROPS, valuePayload, type RawProp } from './props-schema';
import { resolveWrite } from './concurrent';

/**
 * Essai du mode hors ligne (développement) : avec MINDMAP_OFFLINE_FLAG=<fichier>, Notion est « injoignable »
 * tant que ce fichier existe. Sans la variable (app installée), aucun effet.
 */
function simulatedOffline(f: typeof fetch): typeof fetch {
  const flag = process.env.MINDMAP_OFFLINE_FLAG;
  if (!flag) return f;
  return ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) =>
    existsSync(flag) ? Promise.reject(new TypeError('fetch failed')) : f(input, init)) as typeof fetch;
}

export function pageTitle(page: PageObjectResponse): string {
  for (const prop of Object.values(page.properties)) {
    if (prop.type === 'title') return prop.title.map((t) => t.plain_text).join('') || 'Sans titre';
  }
  return 'Sans titre';
}

const pageIcon = (page: PageObjectResponse) => (page.icon?.type === 'emoji' ? page.icon.emoji : null);

export const pageHit = (page: PageObjectResponse): PageHit => ({ id: page.id, title: pageTitle(page), icon: pageIcon(page), url: pageAppUrl(page.id) });

/** Résultat de recherche à proposer : ni à la corbeille, ni un nœud de la mindmap ouverte. */
export function isPageHit(page: PageObjectResponse, excludeDataSourceId?: string): boolean {
  if (page.in_trash) return false;
  const parent = page.parent as { type: string; data_source_id?: string };
  return !(excludeDataSourceId && parent.type === 'data_source_id' && parent.data_source_id === excludeDataSourceId);
}

const SEARCH_LIMIT = 20;

/** Résumé d'une mindmap : sa page conteneur et sa base « Nœuds ». */
function mindmapSummary(page: PageObjectResponse, ds: DataSourceObjectResponse, databaseId: string): MindmapSummary {
  return {
    pageId: page.id,
    title: pageTitle(page),
    icon: pageIcon(page),
    url: pageAppUrl(page.id),
    databaseId,
    dataSourceId: ds.id,
    lastEditedTime: [page.last_edited_time, ds.last_edited_time].sort().at(-1)!,
  };
}

const text = (content: string, url?: string) => ({ type: 'text', text: { content, link: url ? { url } : null } });

export class NotionService {
  private readonly client: Client;
  /** Propriétés de style vérifiées (et ajoutées si besoin) une fois par base et par session. */
  private readonly styleSchemas = new Map<string, Promise<Record<ColorName, string>>>();
  /** Propriétés de chaque base (pour vérifier les valeurs des fiches), relues au plus toutes les 60 s. */
  private readonly propsCache = new Map<string, { at: number; properties: Record<string, RawProp> }>();
  /** Couverture de chaque page de nœud lue (pour les images des fiches). */
  private readonly covers = new Map<string, string | null>();

  constructor(token: string) {
    this.client = new Client({ auth: token, fetch: simulatedOffline(rateLimitedFetch()) });
  }

  /** Vérifie le token ; renvoie le nom de la connexion. */
  async whoAmI(): Promise<string> {
    const me = await this.client.users.me({});
    return me.name ?? 'Connexion Notion';
  }

  /** Lit tous les nœuds d'une mindmap. */
  loadMindmap(dataSourceId: string): Promise<MindmapData> {
    return new NotionMindmapReader(this.client, this.covers).load(dataSourceId);
  }

  /** Nœuds modifiés depuis `since` (ISO) : une seule requête en général. */
  loadChanges(dataSourceId: string, since: string): Promise<MindmapNode[]> {
    return new NotionMindmapReader(this.client, this.covers).nodes(dataSourceId, { timestamp: 'last_edited_time', last_edited_time: { on_or_after: since } });
  }

  async getPage(pageId: string): Promise<PageRef> {
    const page = await this.client.pages.retrieve({ page_id: pageId });
    if (!isFullPage(page)) throw new Error('Réponse partielle pour la page ' + pageId);
    return { id: page.id, title: pageTitle(page), url: pageAppUrl(page.id) };
  }

  /** Recherche de pages pour un raccourci ; un lien (ou ID) de page Notion collé donne directement cette page. */
  async searchPages(query: string, excludeDataSourceId?: string): Promise<PageHit[]> {
    const q = query.trim();
    const id = /^https?:\/\//i.test(q) || /^[0-9a-f-]{32,36}$/i.test(q) ? parsePageId(q) : null;
    if (id) {
      try {
        const page = await this.client.pages.retrieve({ page_id: id });
        return isFullPage(page) && isPageHit(page) ? [pageHit(page)] : [];
      } catch (e) {
        if (toAppError(e).code === 'not_found') return []; // page non partagée avec la connexion
        throw e;
      }
    }
    const res = await this.client.search({
      ...(q ? { query: q } : {}),
      filter: { property: 'object', value: 'page' },
      sort: { timestamp: 'last_edited_time', direction: 'descending' },
      page_size: 50,
    });
    return res.results
      .filter((r): r is PageObjectResponse => isFullPage(r) && isPageHit(r, excludeDataSourceId))
      .slice(0, SEARCH_LIMIT)
      .map(pageHit);
  }

  /** Endroits où créer une mindmap : pages et bases visibles par la connexion ; un lien collé donne sa page ou sa base. */
  async searchPlaces(query: string): Promise<PlaceHit[]> {
    const q = query.trim();
    const id = /^https?:\/\//i.test(q) || /^[0-9a-f-]{32,36}$/i.test(q) ? parsePageId(q) : null;
    if (id) return this.placesById(id);
    const res = await this.client.search({ ...(q ? { query: q } : {}), sort: { timestamp: 'last_edited_time', direction: 'descending' }, page_size: 50 });
    const hits: PlaceHit[] = [];
    for (const r of res.results) {
      if (isFullPage(r) && isPageHit(r)) hits.push({ ...pageHit(r), kind: 'page' });
      else if (isFullDataSource(r)) {
        const place = dataSourcePlace(r);
        if (place) hits.push(place);
      }
    }
    return hits.slice(0, SEARCH_LIMIT);
  }

  /**
   * Sous-pages et bases d'une page, dans l'ordre de la page, comme la barre latérale de Notion : on regarde aussi
   * dans les colonnes, bascules et titres dépliables (au plus 3 niveaux, 25 lectures de blocs par page).
   */
  async placeChildren(pageId: string, exclude: ReadonlySet<string> = new Set()): Promise<PlaceNode[]> {
    const out: PlaceNode[] = [];
    let budget = 25;
    const walk = async (blockId: string, depth: number): Promise<void> => {
      let cursor: string | undefined;
      do {
        if (budget-- <= 0) return;
        const res = await this.client.blocks.children.list({ block_id: blockId, start_cursor: cursor, page_size: 100 });
        for (const b of res.results) {
          if (!('type' in b) || b.in_trash) continue;
          const kind = blockPlaceKind(b);
          if (kind === 'page' && b.type === 'child_page') {
            out.push({ kind: 'page', id: b.id, title: b.child_page.title.trim() || 'Sans titre', icon: null, url: pageAppUrl(b.id), hasChildren: b.has_children });
          } else if (kind === 'database') {
            out.push(...(await this.databasePlaces(b.id, exclude)).map((p) => ({ ...p, hasChildren: true })));
          } else if (kind === 'container' && depth < 3) {
            await walk(b.id, depth + 1);
          }
        }
        cursor = res.has_more ? (res.next_cursor ?? undefined) : undefined;
      } while (cursor);
    };
    await walk(pageId, 0);
    return out;
  }

  /** Lignes d'une base pour l'arbre des endroits (les 50 premières, dans l'ordre par défaut de Notion). */
  async databaseRows(dataSourceId: string): Promise<PlaceNode[]> {
    const res = await this.client.dataSources.query({ data_source_id: dataSourceId, page_size: 50 });
    return res.results
      .filter((r): r is PageObjectResponse => isFullPage(r) && !r.in_trash)
      .map((r) => ({ ...pageHit(r), kind: 'page' as const, hasChildren: true }));
  }

  /** Bases proposables d'un bloc base (une par data source, une requête) ; vide pour une vue liée d'une base non partagée. */
  private async databasePlaces(databaseId: string, exclude: ReadonlySet<string> = new Set()): Promise<PlaceHit[]> {
    try {
      const db = await this.client.databases.retrieve({ database_id: databaseId });
      return isFullDatabase(db) ? databaseEntryPlaces(db, exclude) : [];
    } catch (e) {
      if (toAppError(e).code === 'not_found' || (APIResponseError.isAPIResponseError(e) && e.code === APIErrorCode.ValidationError)) return [];
      throw e;
    }
  }

  /** Lien collé : une page, sinon une base (une entrée par data source). */
  private async placesById(id: string): Promise<PlaceHit[]> {
    try {
      const page = await this.client.pages.retrieve({ page_id: id });
      return isFullPage(page) && isPageHit(page) ? [{ ...pageHit(page), kind: 'page' }] : [];
    } catch (e) {
      if (!APIResponseError.isAPIResponseError(e)) throw e;
    }
    return this.databasePlaces(id);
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
        result.push(mindmapSummary(page, ds, ds.parent.database_id));
      } catch (e) {
        if (toAppError(e).code === 'not_found') continue; // page conteneur non partagée : on l'ignore
        throw e;
      }
    }
    return result.sort((a, b) => b.lastEditedTime.localeCompare(a.lastEditedTime));
  }

  /**
   * Met une mindmap à la corbeille Notion (récupérable depuis la corbeille) : la page conteneur entière si l'app l'a
   * créée et qu'elle ne contient rien d'autre, sinon seulement la base « Nœuds » et le lien « Ouvrir dans Mindmap ».
   * Renvoie true si toute la page est partie.
   */
  async trashMindmap(m: { pageId: string; databaseId: string }): Promise<boolean> {
    const page = await this.client.pages.retrieve({ page_id: m.pageId });
    if (!isFullPage(page)) throw new Error('Réponse partielle pour la page de la mindmap');
    const blocks: TopBlock[] = [];
    let cursor: string | undefined;
    do {
      const res = await this.client.blocks.children.list({ block_id: page.id, start_cursor: cursor, page_size: 100 });
      for (const b of res.results) {
        if (!('type' in b) || b.in_trash) continue;
        const text = b.type === 'paragraph' ? b.paragraph.rich_text.map((t) => t.plain_text).join('') : undefined;
        blocks.push({ id: b.id, type: b.type, text });
      }
      cursor = res.has_more ? (res.next_cursor ?? undefined) : undefined;
    } while (cursor);
    const plan = mindmapTrashPlan(page.icon?.type === 'emoji' ? page.icon.emoji : null, blocks, m.databaseId);
    if (plan.page) {
      await this.client.pages.update({ page_id: page.id, in_trash: true });
      return true;
    }
    for (const id of plan.blocks) await this.client.blocks.delete({ block_id: id });
    return false;
  }

  /**
   * Mindmap d'une page conteneur (lien « Ouvrir dans Mindmap ») : la première base « Nœuds » parmi ses blocs.
   * Null si la page n'en contient pas.
   */
  async findMindmap(pageId: string): Promise<MindmapSummary | null> {
    const page = await this.client.pages.retrieve({ page_id: pageId });
    if (!isFullPage(page) || page.in_trash) return null;
    let cursor: string | undefined;
    do {
      const res = await this.client.blocks.children.list({ block_id: page.id, start_cursor: cursor, page_size: 100 });
      for (const b of res.results) {
        if (!('type' in b) || b.type !== 'child_database' || b.in_trash) continue;
        const db = await this.client.databases.retrieve({ database_id: b.id });
        if (!isFullDatabase(db)) continue;
        for (const ref of db.data_sources) {
          const ds = await this.client.dataSources.retrieve({ data_source_id: ref.id });
          if (isFullDataSource(ds) && isMindmapSchema(ds.id, ds.properties as Record<string, SchemaProperty>)) return mindmapSummary(page, ds, db.id);
        }
      }
      cursor = res.has_more ? (res.next_cursor ?? undefined) : undefined;
    } while (cursor);
    return null;
  }

  /**
   * Crée une mindmap : page conteneur 🧠 au nom de la mindmap, sous une page ou comme nouvelle ligne d'une base
   * (ses autres propriétés restent vides). En cas d'échec en cours de route, la page conteneur part à la corbeille
   * (rien de cassé ne reste dans Notion).
   */
  async createMindmap(name: string, place: { kind: 'page' | 'database'; id: string }): Promise<MindmapSummary> {
    let parent: object;
    let titleProp = 'title';
    if (place.kind === 'database') {
      const target = await this.client.dataSources.retrieve({ data_source_id: place.id });
      if (!isFullDataSource(target)) throw new Error('Réponse partielle pour la base choisie');
      if (isMindmapSchema(target.id, target.properties as Record<string, SchemaProperty>)) {
        throw new Error('Cette base est la base « Nœuds » d’une mindmap : y ajouter une ligne créerait un nœud. Choisis un autre endroit.');
      }
      titleProp = titlePropertyName(target.properties) ?? 'title';
      parent = { type: 'data_source_id', data_source_id: place.id };
    } else {
      parent = { type: 'page_id', page_id: place.id };
    }
    const page = await this.client.pages.create({
      parent: parent as never,
      icon: { type: 'emoji', emoji: MINDMAP_ICON as never },
      properties: { [titleProp]: { title: [text(name)] } } as never,
    });
    if (!isFullPage(page)) throw new Error('Réponse partielle à la création de la page de la mindmap');
    try {
      return await this.fillMindmap(page, name, []);
    } catch (e) {
      await this.client.pages.update({ page_id: page.id, in_trash: true }).catch(() => undefined);
      throw e;
    }
  }

  /**
   * Ajoute une mindmap dans une page existante (sans sous-page), par exemple une ligne d'une base : lien et base
   * « Nœuds » à la fin de la page, premier nœud au titre de la page. En cas d'échec, seuls les blocs ajoutés sont retirés.
   */
  async addMindmapToPage(pageId: string): Promise<MindmapSummary> {
    const page = await this.client.pages.retrieve({ page_id: pageId });
    if (!isFullPage(page) || page.in_trash) throw new Error('Page introuvable ou à la corbeille.');
    if (await this.findMindmap(page.id)) throw new Error('Cette page contient déjà une mindmap : ouvre-la depuis la liste.');
    const added: string[] = [];
    try {
      return await this.fillMindmap(page, pageTitle(page), added);
    } catch (e) {
      for (const id of added.reverse()) await this.client.blocks.delete({ block_id: id }).catch(() => undefined);
      throw e;
    }
  }

  /**
   * Contenu d'une page conteneur : lien « Ouvrir dans Mindmap », base « Nœuds » inline, relation Liens,
   * premier nœud. Les blocs ajoutés sont notés dans `added` (pour pouvoir les retirer en cas d'échec).
   */
  private async fillMindmap(page: PageObjectResponse, firstNode: string, added: string[]): Promise<MindmapSummary> {
    const link = await this.client.blocks.children.append({
      block_id: page.id,
      children: [{ type: 'paragraph', paragraph: { rich_text: [text(OPEN_LINK_LABEL, openLinkUrl(page.id))] } }] as never,
    });
    added.push(...link.results.map((b) => b.id));
    const db = await this.client.databases.create({
      parent: { type: 'page_id', page_id: page.id },
      is_inline: true,
      title: [text(NODES_DB_TITLE)] as never,
      initial_data_source: { properties: newNodesProperties() as never },
    });
    added.push(db.id);
    if (!isFullDatabase(db) || !db.data_sources[0]) throw new Error('Réponse partielle à la création de la base « Nœuds »');
    const dsId = db.data_sources[0].id;
    const ds = await this.client.dataSources.update({ data_source_id: dsId, properties: linksProperty(dsId) as never });
    if (!isFullDataSource(ds)) throw new Error('Réponse partielle à la création de la mindmap');
    await this.createNode({ dataSourceId: dsId, name: firstNode.slice(0, 2000), x: 0, y: 0 });
    return mindmapSummary(page, ds, db.id);
  }

  // --- Inbox (commentaires) ------------------------------------------------------------------

  /**
   * Commentaires non résolus des pages `pageIds` (3 pages lues à la fois). Sans le droit « Lire les commentaires »
   * sur la connexion, renvoie access: false. Une page supprimée entre-temps est ignorée.
   */
  async listComments(pageIds: string[]): Promise<InboxData> {
    const comments: InboxComment[] = [];
    const queue = [...pageIds];
    let access = true;
    const worker = async () => {
      while (access && queue.length) {
        const pageId = queue.shift()!;
        let cursor: string | undefined;
        try {
          do {
            const res = await this.client.comments.list({ block_id: pageId, page_size: 100, start_cursor: cursor });
            for (const c of res.results) {
              const item = toInboxComment(c as unknown as RawComment, pageId);
              if (item) comments.push(item);
            }
            cursor = res.has_more ? (res.next_cursor ?? undefined) : undefined;
          } while (cursor);
        } catch (e) {
          if (APIResponseError.isAPIResponseError(e) && e.code === APIErrorCode.RestrictedResource) access = false;
          else if (toAppError(e).code !== 'not_found') throw e;
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    return { access, comments: access ? comments : [], pages: pageIds.length };
  }

  /** Personnes de l'espace de travail (vide si la connexion n'a pas le droit de lire les utilisateurs). */
  async listPeople(): Promise<NotionPerson[]> {
    const users: unknown[] = [];
    let cursor: string | undefined;
    try {
      do {
        const res = await this.client.users.list({ page_size: 100, start_cursor: cursor });
        users.push(...res.results);
        cursor = res.has_more ? (res.next_cursor ?? undefined) : undefined;
      } while (cursor);
    } catch (e) {
      if (APIResponseError.isAPIResponseError(e) && e.code === APIErrorCode.RestrictedResource) return [];
      throw e;
    }
    return toPeople(users as Parameters<typeof toPeople>[0]);
  }

  // --- Présence (qui est connecté) -----------------------------------------------------------

  /** Base « Qui est connecté » déjà créée (la plus ancienne si plusieurs ont été créées en même temps), ou null. */
  async findPresenceSource(): Promise<string | null> {
    const res = await this.client.search({ query: PRESENCE_DB_TITLE, filter: { property: 'object', value: 'data_source' }, page_size: 20 });
    const found = res.results.filter(
      (r): r is DataSourceObjectResponse => isFullDataSource(r) && !r.in_trash && isPresenceSchema(r.properties as Record<string, { type?: string }>),
    );
    return found.sort((a, b) => a.created_time.localeCompare(b.created_time))[0]?.id ?? null;
  }

  /** Crée la base « Qui est connecté » dans une page (la page racine). */
  async createPresenceSource(parentPageId: string): Promise<string> {
    const db = await this.client.databases.create({
      parent: { type: 'page_id', page_id: parentPageId },
      icon: { type: 'emoji', emoji: PRESENCE_ICON as never },
      title: [text(PRESENCE_DB_TITLE)] as never,
      description: [text(PRESENCE_DESCRIPTION)] as never,
      initial_data_source: { properties: presenceProperties() as never },
    });
    if (!isFullDatabase(db) || !db.data_sources[0]) throw new Error('Réponse partielle à la création de la base « Qui est connecté »');
    return db.data_sources[0].id;
  }

  /** Met à jour la ligne de ce poste (la crée si besoin) ; renvoie son id. */
  async writePresence(dataSourceId: string, rowId: string | null, beat: PresenceBeat): Promise<string> {
    const properties = presenceRow(beat) as never;
    if (rowId) {
      try {
        await this.client.pages.update({ page_id: rowId, properties });
        return rowId;
      } catch (e) {
        if (toAppError(e).code !== 'not_found') throw e; // ligne supprimée ou à la corbeille : on en crée une autre
      }
    }
    const page = await this.client.pages.create({ parent: { type: 'data_source_id', data_source_id: dataSourceId }, properties });
    return page.id;
  }

  /** Lignes récentes d'une mindmap (une requête). */
  async readPresence(dataSourceId: string, mindmap: string, now: number): Promise<unknown[]> {
    const res = await this.client.dataSources.query({ data_source_id: dataSourceId, page_size: 50, filter: presenceFilter(mindmap, now) as never });
    return res.results;
  }

  // --- Écriture (étape 3) ---------------------------------------------------------------

  /** Crée la page du nœud dans la base, puis l'ajoute aux liens du parent s'il y en a un. */
  async createNode(input: NewNodeInput): Promise<MindmapNode> {
    const kind = input.kind ?? 'page';
    if (kind === 'text' || kind === 'frame') await this.styleSchema(input.dataSourceId); // options « Texte » et « Cadre » du select Type
    const page = await this.client.pages.create({
      parent: { type: 'data_source_id', data_source_id: input.dataSourceId },
      properties: newNodeProps(input.name, input.x, input.y, kind, input.target ?? null) as never,
      ...(input.icon ? { icon: { type: 'emoji', emoji: input.icon as never } } : {}),
    });
    if (!isFullPage(page)) throw new Error('Réponse partielle à la création du nœud');
    if (input.parent) await this.updateLinks(input.parent.id, [page.id], []);
    return pageToNode(page as unknown as RawPage).node;
  }

  /**
   * Copies de nœuds (copier-coller, dupliquer) : une page par nœud avec nom, type, position, style et valeurs, puis
   * une requête par nœud qui a des flèches vers d'autres nœuds du lot. En cas d'échec, les pages déjà créées partent
   * à la corbeille (rien de cassé ne reste).
   */
  async copyNodes(dataSourceId: string, items: NodeCopy[]): Promise<{ nodes: MindmapNode[]; schema: MindmapSchema }> {
    const colors = await this.styleSchema(dataSourceId);
    let properties = await this.properties(dataSourceId);
    // Options inconnues de cette base (copie depuis une autre mindmap) : ajoutées d'abord, en une fois.
    const missing = new Map<string, Set<string>>();
    const clean = items.map((it) => {
      const out: Record<string, { type: PropType; value: PropValue }> = {};
      for (const [name, raw] of Object.entries(it.values)) {
        const p = properties[name];
        const type = NotionService.editableType(name, p);
        const v = type ? cleanPropValue(type, raw) : undefined;
        if (!type || v === undefined || isEmptyValue(v)) continue;
        if (type === 'select' || type === 'multi_select' || type === 'status') {
          const known = (p as Record<string, { options?: { name: string }[] }>)[p.type]?.options ?? [];
          for (const m of missingOptions({ options: known.map((o) => ({ name: o.name, color: 'default' as const })) }, v)) {
            if (!missing.has(name)) missing.set(name, new Set());
            missing.get(name)!.add(m);
          }
        }
        out[name] = { type, value: v };
      }
      return out;
    });
    let schema = readSchema(properties);
    if (missing.size) {
      const update: Record<string, unknown> = {};
      for (const [name, set] of missing) {
        const p = properties[name];
        const n = ((p as Record<string, { options?: unknown[] }>)[p.type]?.options ?? []).length;
        update[name] = addOptionsUpdate(p, [...set], (i) => OPTION_COLORS[(n + i) % OPTION_COLORS.length]);
      }
      schema = await this.updateSchema(dataSourceId, update);
      properties = await this.properties(dataSourceId);
    }
    const created: { key: string; node: MindmapNode }[] = [];
    try {
      for (const [i, it] of items.entries()) {
        const style: NodeStylePatch = { id: '' };
        for (const k of ['color', 'shape', 'width', 'height', 'fontSize'] as const) if (it[k] !== null) Object.assign(style, { [k]: it[k] });
        const values = Object.fromEntries(Object.entries(clean[i]).map(([name, { type, value }]) => [name, valuePayload(type, value)]));
        const page = await this.client.pages.create({
          parent: { type: 'data_source_id', data_source_id: dataSourceId },
          properties: { ...newNodeProps(it.name, it.x, it.y, it.kind, it.target), ...nodeStyleProps(style, colors), ...values } as never,
          ...(it.icon ? { icon: { type: 'emoji', emoji: it.icon as never } } : {}),
        });
        if (!isFullPage(page)) throw new Error('Réponse partielle à la création du nœud');
        created.push({ key: it.key, node: pageToNode(page as unknown as RawPage).node });
      }
      const idOf = new Map(created.map((c) => [c.key, c.node.id]));
      for (const [i, it] of items.entries()) {
        const links = it.links.map((k) => idOf.get(k)).filter((id): id is string => !!id).slice(0, MAX_LINKS);
        const styles = Object.fromEntries(Object.entries(it.edgeStyles).flatMap(([k, s]) => (idOf.get(k) ? [[idOf.get(k)!, s]] : [])));
        if (!links.length) continue;
        const node = created[i].node;
        await this.client.pages.update({
          page_id: node.id,
          properties: { ...linksProps(links), ...(Object.keys(styles).length ? edgeStylesProps(styles) : {}) } as never,
        });
        node.links = links;
        node.edgeStyles = styles;
      }
    } catch (e) {
      for (const c of created) await this.client.pages.update({ page_id: c.node.id, in_trash: true }).catch(() => undefined);
      throw e;
    }
    return { nodes: created.map((c) => c.node), schema };
  }

  /**
   * Renomme ; avec `base` (le nom affiché quand l'utilisateur a commencé), relit d'abord le nom dans Notion et renvoie
   * celui qu'il remplace s'il avait été changé ailleurs entre-temps (null sinon).
   */
  async renameNode(pageId: string, name: string, base?: string): Promise<{ conflict: string | null }> {
    let conflict: string | null = null;
    if (base !== undefined) {
      const props = await this.pageProperties(pageId);
      const title = Object.values(props).find((p) => (p as { type?: string }).type === 'title') as { title?: { plain_text: string }[] } | undefined;
      const current = (title?.title ?? []).map((t) => t.plain_text).join('');
      const r = resolveWrite('title', current, base, name);
      if (typeof r.theirs === 'string') conflict = r.theirs;
    }
    await this.client.pages.update({ page_id: pageId, properties: titleProps(name) as never });
    return { conflict };
  }

  /** Une requête par nœud (l'API ne regroupe pas) ; le limiteur de débit les espace. */
  async moveNodes(positions: NodePosition[]): Promise<void> {
    for (const p of positions) {
      await this.client.pages.update({ page_id: p.id, properties: positionProps(p.x, p.y) as never });
    }
  }

  /**
   * Ajoute / retire des enfants (relation Liens). La liste est relue dans Notion juste avant d'écrire :
   * une flèche ajoutée entre-temps par quelqu'un d'autre n'est pas effacée.
   */
  async updateLinks(pageId: string, add: string[], remove: string[]): Promise<void> {
    const node = await this.readNode(pageId);
    const next = applyLinkDelta(node.links, add, remove, pageId);
    if (next.length === node.links.length && next.every((id, i) => id === node.links[i])) return;
    if (next.length > MAX_LINKS) throw new Error(`Un nœud ne peut pas avoir plus de ${MAX_LINKS} flèches sortantes.`);
    await this.client.pages.update({ page_id: pageId, properties: linksProps(next) as never });
  }

  /** État actuel d'un nœud dans Notion (liens complets, styles des flèches). */
  private async readNode(pageId: string): Promise<MindmapNode> {
    const page = await this.client.pages.retrieve({ page_id: pageId });
    if (!isFullPage(page)) throw new Error('Réponse partielle pour le nœud ' + pageId);
    const { node, linksTruncated } = pageToNode(page as unknown as RawPage);
    if (linksTruncated) node.links = await new NotionMindmapReader(this.client).allRelationIds(page.id, linksTruncated.propertyId);
    return node;
  }

  // --- Styles (étape 5) -----------------------------------------------------------------

  /** Une requête par nœud ; ajoute d'abord à la base les propriétés de style qui manquent. */
  async styleNodes(dataSourceId: string, patches: NodeStylePatch[]): Promise<void> {
    await this.withStyleSchema(dataSourceId, async (colors) => {
      for (const p of patches) {
        const properties = nodeStyleProps(p, colors);
        if (Object.keys(properties).length) await this.client.pages.update({ page_id: p.id, properties: properties as never });
      }
    });
  }

  /** Change le style de certaines flèches d'un nœud ; les autres styles sont relus dans Notion et gardés. */
  async patchEdgeStyles(dataSourceId: string, pageId: string, set: EdgeStyleSet): Promise<void> {
    await this.withStyleSchema(dataSourceId, async () => {
      const current = (await this.readNode(pageId)).edgeStyles ?? {};
      const next = mergeEdgeStyles(current, set);
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      await this.client.pages.update({ page_id: pageId, properties: edgeStylesProps(next) as never });
    });
  }

  private async withStyleSchema(dataSourceId: string, fn: (colors: Record<ColorName, string>) => Promise<void>) {
    const colors = await this.styleSchema(dataSourceId);
    try {
      await fn(colors);
    } catch (e) {
      // Propriété supprimée ou renommée dans Notion entre-temps : on revérifiera la base au prochain essai.
      if (APIResponseError.isAPIResponseError(e) && e.code === APIErrorCode.ValidationError) this.styleSchemas.delete(dataSourceId);
      throw e;
    }
  }

  private styleSchema(dataSourceId: string): Promise<Record<ColorName, string>> {
    let p = this.styleSchemas.get(dataSourceId);
    if (!p) {
      p = this.ensureStyleSchema(dataSourceId);
      this.styleSchemas.set(dataSourceId, p);
      p.catch(() => this.styleSchemas.delete(dataSourceId));
    }
    return p;
  }

  private async ensureStyleSchema(dataSourceId: string): Promise<Record<ColorName, string>> {
    const ds = await this.client.dataSources.retrieve({ data_source_id: dataSourceId });
    if (!isFullDataSource(ds)) throw new Error('Réponse partielle pour la base de la mindmap');
    const plan = planStyleSchema(ds.properties as Record<string, SchemaProperty>);
    if (plan.conflicts.length) {
      const names = plan.conflicts.map((n) => `« ${n} »`).join(', ');
      throw new Error(`La base de la mindmap a déjà ${names} avec un autre type de propriété : renomme ou supprime ${plan.conflicts.length > 1 ? 'ces propriétés' : 'cette propriété'} dans Notion.`);
    }
    if (plan.update) await this.client.dataSources.update({ data_source_id: dataSourceId, properties: plan.update as never });
    return plan.colorOptions;
  }

  // --- Fiches (étape 9) -----------------------------------------------------------------

  private async properties(dataSourceId: string, fresh = false): Promise<Record<string, RawProp>> {
    const hit = this.propsCache.get(dataSourceId);
    if (!fresh && hit && Date.now() - hit.at < 60_000) return hit.properties;
    const ds = await this.client.dataSources.retrieve({ data_source_id: dataSourceId });
    if (!isFullDataSource(ds)) throw new Error('Réponse partielle pour la base de la mindmap');
    return this.remember(dataSourceId, ds.properties);
  }

  private remember(dataSourceId: string, properties: unknown): Record<string, RawProp> {
    const p = properties as Record<string, RawProp>;
    this.propsCache.set(dataSourceId, { at: Date.now(), properties: p });
    return p;
  }

  private async updateSchema(dataSourceId: string, properties: Record<string, unknown>): Promise<MindmapSchema> {
    const ds = await this.client.dataSources.update({ data_source_id: dataSourceId, properties: properties as never });
    if (!isFullDataSource(ds)) return readSchema(await this.properties(dataSourceId, true));
    return readSchema(this.remember(dataSourceId, ds.properties));
  }

  /** Type d'une propriété modifiable depuis l'app (Description, Tags ou propriété marquée), sinon null. */
  private static editableType(name: string, p: RawProp | undefined): PropType | null {
    if (!p) return null;
    const type = name === DESCRIPTION ? 'text' : name === TAGS ? 'multi_select' : SYSTEM_PROPS.has(name) || !isAppProp(p.description) ? null : propTypeFromNotion(p.type);
    return type && NOTION_TYPES[type] === p.type ? type : null;
  }

  /**
   * Écrit Description, Tags ou des propriétés de l'app d'un nœud. Les options inconnues (sélection, statut, tags)
   * sont d'abord ajoutées au schéma avec une couleur choisie (un Statut refuse une option inconnue).
   */
  async setNodeValues(dataSourceId: string, pageId: string, values: Record<string, unknown>, base?: Record<string, unknown>): Promise<ValuesSaved> {
    await this.styleSchema(dataSourceId); // Description et Tags existent
    // Valeurs actuelles dans Notion (relues juste avant d'écrire) : modifications faites ailleurs entre-temps.
    const now = base ? await this.pageProperties(pageId) : null;
    for (let attempt = 0; ; attempt++) {
      const properties = await this.properties(dataSourceId, attempt > 0);
      const payload: Record<string, unknown> = {};
      const options: Record<string, unknown> = {};
      const conflicts: ValueConflict[] = [];
      let problem: string | null = null;
      for (const [name, raw] of Object.entries(values)) {
        const p = properties[name];
        const type = NotionService.editableType(name, p);
        if (!type) {
          problem = `La propriété « ${name} » n’existe plus dans la base (supprimée ou renommée dans Notion ?).`;
          break;
        }
        let v = cleanPropValue(type, raw);
        if (v === undefined) throw new Error(`Valeur invalide pour « ${name} ».`);
        if (now && base && name in base) {
          const r = resolveWrite(type, readValue(now[name] as never), cleanPropValue(type, base[name]) ?? null, v);
          v = r.value;
          if (r.theirs !== undefined) conflicts.push({ name, theirs: r.theirs });
        }
        if (type === 'select' || type === 'multi_select' || type === 'status') {
          const known = ((p as Record<string, { options?: { name: string }[] }>)[p.type]?.options ?? []);
          const missing = missingOptions({ options: known.map((o) => ({ name: o.name, color: 'default' })) }, v);
          // Option ajoutée par quelqu'un d'autre (gardée par la fusion) mais pas encore dans le schéma en mémoire.
          if (missing.length && attempt === 0 && missing.some((m) => !(Array.isArray(raw) ? raw : [raw]).includes(m))) {
            problem = 'schéma périmé';
            break;
          }
          if (missing.length) options[name] = addOptionsUpdate(p, missing, (i) => OPTION_COLORS[(known.length + i) % OPTION_COLORS.length]);
        }
        payload[name] = valuePayload(type, v);
      }
      if (problem) {
        if (attempt === 0) continue; // schéma peut-être périmé : on relit une fois
        throw new Error(problem);
      }
      const schema = Object.keys(options).length ? await this.updateSchema(dataSourceId, options) : readSchema(properties);
      try {
        await this.client.pages.update({ page_id: pageId, properties: payload as never });
      } catch (e) {
        if (APIResponseError.isAPIResponseError(e) && e.code === APIErrorCode.ValidationError) this.propsCache.delete(dataSourceId);
        throw e;
      }
      return { schema, conflicts };
    }
  }

  /** Propriétés d'une page, relues dans Notion. */
  private async pageProperties(pageId: string): Promise<Record<string, unknown>> {
    const page = await this.client.pages.retrieve({ page_id: pageId });
    if (!isFullPage(page)) throw new Error('Réponse partielle pour la page ' + pageId);
    return page.properties as Record<string, unknown>;
  }

  /** Schéma actuel (options de Tags, propriétés de l'app). */
  async readMindmapSchema(dataSourceId: string): Promise<MindmapSchema> {
    return readSchema(await this.properties(dataSourceId, true));
  }

  private static sameName(properties: Record<string, RawProp>, name: string): string | undefined {
    return Object.keys(properties).find((n) => n.toLocaleLowerCase('fr') === name.toLocaleLowerCase('fr'));
  }

  async addProperty(dataSourceId: string, name: string, type: PropType): Promise<MindmapSchema> {
    const clean = cleanPropName(name);
    if (!clean) throw new Error('Nom de propriété invalide.');
    await this.styleSchema(dataSourceId);
    const properties = await this.properties(dataSourceId, true);
    const existing = NotionService.sameName(properties, clean);
    if (existing) throw new Error(`La base a déjà une propriété « ${existing} ».`);
    return this.updateSchema(dataSourceId, { [clean]: newPropConfig(type) });
  }

  /** Propriété de l'app (jamais une autre : sécurité) ; sinon erreur. */
  private async appProp(dataSourceId: string, name: string): Promise<{ properties: Record<string, RawProp>; p: RawProp }> {
    const properties = await this.properties(dataSourceId, true);
    const p = properties[name];
    if (!p || SYSTEM_PROPS.has(name) || !isAppProp(p.description)) throw new Error(`« ${name} » n’est pas une propriété ajoutée depuis l’app (ou elle a été supprimée).`);
    return { properties, p };
  }

  /**
   * Renommer et masquer / afficher. Notion refuse les deux dans une même requête, et une description seule
   * (il faut redonner le type : une configuration vide garde les options, pas le format d'un nombre).
   */
  async updateProperty(dataSourceId: string, name: string, change: { rename?: string; hidden?: boolean }): Promise<MindmapSchema> {
    const { properties, p } = await this.appProp(dataSourceId, name);
    let rename: string | null = null;
    if (change.rename !== undefined) {
      const clean = cleanPropName(change.rename);
      if (!clean) throw new Error('Nom de propriété invalide.');
      const existing = NotionService.sameName(properties, clean);
      if (existing && existing !== name) throw new Error(`La base a déjà une propriété « ${existing} ».`);
      if (clean !== name) rename = clean;
    }
    let schema = readSchema(properties);
    const hidden = change.hidden ?? isHiddenProp(p.description);
    if (hidden !== isHiddenProp(p.description)) {
      const config = p.type === 'number' ? { format: p.number?.format ?? 'number' } : {};
      schema = await this.updateSchema(dataSourceId, { [name]: { type: p.type, [p.type]: config, description: propDescription(hidden) } });
    }
    if (rename) schema = await this.updateSchema(dataSourceId, { [name]: { name: rename } });
    return schema;
  }

  /** Supprime la propriété de la base (ses valeurs aussi : Notion la garde dans « Propriétés supprimées » un temps). */
  async deleteProperty(dataSourceId: string, name: string): Promise<MindmapSchema> {
    await this.appProp(dataSourceId, name);
    return this.updateSchema(dataSourceId, { [name]: null });
  }

  // --- Images des fiches ----------------------------------------------------------------

  readonly imageSource: ImageSource = {
    cover: (pageId) => this.covers.get(pageId),
    firstImageBlock: async (pageId) => {
      const res = await this.client.blocks.children.list({ block_id: pageId, page_size: 50 });
      for (const b of res.results) {
        if (!('type' in b) || b.type !== 'image') continue;
        const img = b.image;
        const url = img.type === 'external' ? img.external.url : img.type === 'file' ? img.file.url : null;
        if (url) return { id: b.id, url };
      }
      return null;
    },
    page: async (pageId) => {
      const page = await this.client.pages.retrieve({ page_id: pageId });
      if (!isFullPage(page)) throw new Error('Réponse partielle pour la page ' + pageId);
      const { cover } = pageToNode(page as unknown as RawPage);
      this.covers.set(page.id, cover);
      return { cover, edited: page.last_edited_time };
    },
  };

  /** Supprimer = mettre à la corbeille Notion : réversible, les liens réapparaissent à la restauration. */
  async trashNodes(pageIds: string[]): Promise<void> {
    for (const id of pageIds) await this.client.pages.update({ page_id: id, in_trash: true });
  }

  /** Annuler une suppression : la page sort de la corbeille avec ses propriétés (position, style, liens). */
  async restoreNodes(pageIds: string[]): Promise<void> {
    for (const id of pageIds) await this.client.pages.update({ page_id: id, in_trash: false });
  }
}

export class NotionMindmapReader {
  constructor(
    private readonly client: Client,
    private readonly covers?: Map<string, string | null>,
  ) {}

  /** Lit tous les nœuds d'une mindmap (pagination + liens au-delà de 25 complétés). */
  async load(dataSourceId: string): Promise<MindmapData> {
    const fetchedAt = new Date().toISOString();
    const nodes = await this.nodes(dataSourceId);
    const ds = await this.client.dataSources.retrieve({ data_source_id: dataSourceId });
    const schema = isFullDataSource(ds) ? readSchema(ds.properties as Record<string, RawProp>) : undefined;
    return { dataSourceId, nodes, schema, fetchedAt };
  }

  /** Nœuds de la base (tous, ou ceux qui passent le filtre), pages à la corbeille exclues. */
  async nodes(dataSourceId: string, filter?: object): Promise<MindmapNode[]> {
    const nodes: MindmapNode[] = [];
    let cursor: string | undefined;
    do {
      const res = await this.client.dataSources.query({ data_source_id: dataSourceId, start_cursor: cursor, page_size: 100, ...(filter ? { filter: filter as never } : {}) });
      for (const r of res.results) {
        if (!isFullPage(r) || r.in_trash) continue;
        const { node, linksTruncated, cover } = pageToNode(r as unknown as RawPage);
        if (linksTruncated) node.links = await this.allRelationIds(r.id, linksTruncated.propertyId);
        this.covers?.set(node.id, cover);
        nodes.push(node);
      }
      cursor = res.has_more ? (res.next_cursor ?? undefined) : undefined;
    } while (cursor);
    return nodes;
  }

  async allRelationIds(pageId: string, propertyId: string): Promise<string[]> {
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
