// Types partagés entre le processus principal, le preload et l'interface.
import type { ColorName, EdgeStyle, EdgeStyles, EdgeStyleSet, NodeShape, NodeStylePatch } from './styles';
import type { MindmapSchema, PropType, PropValue } from './props';

/** Codes d'erreur que l'interface sait présenter. */
export type ErrorCode =
  | 'no_token' // aucun token enregistré
  | 'unauthorized' // token invalide, expiré ou révoqué
  | 'not_found' // page introuvable ou non partagée avec la connexion
  | 'invalid_input' // saisie invalide (ex. lien de page)
  | 'encryption_unavailable' // safeStorage indisponible sur ce poste
  | 'network' // pas de réseau / Notion injoignable (la requête n'est pas partie : on peut réessayer)
  | 'busy' // Notion surchargé ou indisponible (requête refusée : on peut réessayer)
  | 'timeout' // pas de réponse à temps (la modification a peut-être été faite : pas de réessai automatique)
  | 'unknown';

/** Erreurs passagères : l'écriture n'a pas eu lieu, elle est réessayée (mode hors ligne). */
export const isRetryable = (e: AppError) => e.code === 'network' || e.code === 'busy';

export type AppError = { code: ErrorCode; message: string };
export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };

export type PageRef = { id: string; title: string; url: string };

export type SettingsState = {
  hasToken: boolean;
  /** Nom de la connexion Notion associée au token, si connu. */
  connectionName: string | null;
  rootPage: PageRef | null;
  encryptionAvailable: boolean;
  /** Lancement au démarrage de Windows et icône dans la zone de notification. */
  background: boolean;
  /** Nom et couleur montrés aux autres (qui est connecté). */
  me: Me;
  /** Son compte Notion (Inbox : ses propres commentaires ne sont pas « non lus », ses mentions sont signalées). */
  notionUser: NotionPerson | null;
};

/** Personne de l'espace de travail Notion. */
export type NotionPerson = { id: string; name: string };

/** Commentaire sur une page de la mindmap (Inbox). */
export type InboxComment = {
  id: string;
  discussionId: string;
  /** Page (nœud) commentée. */
  pageId: string;
  authorId: string;
  author: string;
  text: string;
  /** Personnes mentionnées (ids Notion). */
  mentions: string[];
  createdTime: string;
};

/** Commentaires des pages d'une mindmap ; access false : la connexion n'a pas le droit de lire les commentaires. */
export type InboxData = { access: boolean; comments: InboxComment[]; /** Pages lues (0 : mindmap pas encore chargée par l'app). */ pages: number };

export type Me = { name: string; color: ColorName };

/** Valeur qu'on vient de remplacer alors que quelqu'un d'autre l'avait changée entre-temps. */
export type ValueConflict = { name: string; theirs: PropValue };
export type ValuesSaved = { schema: MindmapSchema; conflicts: ValueConflict[] };

/** Quelqu'un d'autre qui a la mindmap ouverte. */
export type PresencePerson = { session: string; name: string; color: ColorName; /** Nœud sélectionné (id sans tirets). */ nodeId: string | null };

/** Qui est connecté sur la mindmap ouverte (envoyé par le processus principal). */
export type PresenceState =
  | { status: 'ok'; dataSourceId: string; people: PresencePerson[] }
  /** Pas de base « Qui est connecté » et pas de page racine où la créer. */
  | { status: 'no_root'; dataSourceId: string }
  | { status: 'error'; dataSourceId: string; message: string };

export type SaveSettingsInput = {
  /** Nouveau token ; absent = garder l'actuel. Jamais renvoyé à l'interface. */
  token?: string;
  /** Lien ou ID de la page racine ; '' = l'effacer ; absent = garder. */
  rootPage?: string;
  /** Activer / couper le lancement au démarrage de Windows ; absent = garder. */
  background?: boolean;
  /** Nom et couleur montrés aux autres ; absent = garder. */
  me?: Me;
  /** Son compte Notion ; null = l'effacer ; absent = garder. */
  notionUser?: NotionPerson | null;
};

export type MindmapSummary = {
  /** Page conteneur « Mindmap — … » */
  pageId: string;
  title: string;
  icon: string | null;
  url: string;
  databaseId: string;
  dataSourceId: string;
  lastEditedTime: string;
};

/** page = nœud classique ; shortcut = raccourci vers une page existante ; text = texte libre sur le canva ;
 * frame = cadre (titre + zone ; déplacer le cadre déplace les nœuds posés dedans). */
export type NodeKind = 'page' | 'shortcut' | 'text' | 'frame';

/** Un nœud = une ligne de la base « Nœuds ». */
export type MindmapNode = {
  id: string;
  name: string;
  kind: NodeKind;
  /** Raccourci : lien vers la page visée. */
  target: string | null;
  /** Position sur le canva ; null si jamais placée (ex. ligne ajoutée dans Notion). */
  x: number | null;
  y: number | null;
  /** Couleur Notion de l'option choisie (yellow, green…), null = défaut. Texte libre : couleur du texte. */
  color: ColorName | null;
  // Styles ajoutés à l'étape 5 : optionnels, car absents d'un cache plus ancien.
  /** Forme (null = arrondi). */
  shape?: NodeShape | null;
  /** Taille fixée sur le canva (null = taille automatique). */
  width?: number | null;
  height?: number | null;
  /** Taille du texte en px (null = défaut). */
  fontSize?: number | null;
  /** Style des flèches sortantes, par ID du nœud visé. */
  edgeStyles?: EdgeStyles;
  /** IDs des nœuds enfants (relation Liens). */
  links: string[];
  // Fiche (étape 9) : optionnels, car absents d'un cache plus ancien.
  description?: string | null;
  tags?: string[];
  /** Valeurs des autres propriétés de la base, par nom (seules celles du schéma de l'app s'affichent). */
  props?: Record<string, PropValue>;
  /** Première image de la page (cache local de l'app), null si aucune. */
  image?: string | null;
  icon: string | null;
  url: string;
  lastEditedTime: string;
};

export type MindmapData = {
  dataSourceId: string;
  nodes: MindmapNode[];
  /** Options de Tags et propriétés de l'app (lu à chaque relecture complète). */
  schema?: MindmapSchema;
  /** Date de la dernière lecture réussie depuis Notion (ISO). */
  fetchedAt: string;
};

/** Création d'un nœud ; `parent` : le nœud dont il devient l'enfant (avec ses liens actuels). */
export type NewNodeInput = {
  dataSourceId: string;
  name: string;
  x: number;
  y: number;
  parent?: { id: string } | null;
  /** Texte libre ou raccourci plutôt que nœud classique. */
  kind?: NodeKind;
  /** Raccourci : lien de la page visée. */
  target?: string | null;
  /** Emoji du nœud (raccourci : celui de la page visée). */
  icon?: string | null;
};

/** Page trouvée par la recherche (création d'un raccourci). */
export type PageHit = { id: string; title: string; icon: string | null; url: string };

/** Endroit où créer une mindmap : une page, ou une base (id = sa data source) dont elle devient une ligne. */
export type PlaceHit = PageHit & { kind: 'page' | 'database' };

/** Entrée de l'arbre des endroits ; `hasChildren` : page avec du contenu (peut-être des sous-pages), ou base (ses lignes). */
export type PlaceNode = PlaceHit & { hasChildren: boolean };

export type NewMindmapInput = {
  /** Ignoré avec `inPlace` (la mindmap prend le titre de la page). */
  name: string;
  place: { kind: 'page' | 'database'; id: string };
  /** Page seulement : ajouter la mindmap dans la page même, sans sous-page. */
  inPlace?: boolean;
};

export type NodePosition = { id: string; x: number; y: number };

/** Emplacement du panneau Notion dans la fenêtre (pixels CSS de l'interface). */
export type PeekBounds = { x: number; y: number; width: number; height: number };

export type PeekState = { visible: boolean; url: string; title: string; loading: boolean; canGoBack: boolean };

export type Cached<T> = { data: T; fetchedAt: string } | null;

/**
 * Nœud à recréer (copier-coller, dupliquer) : tout sauf l'ID et le contenu de la page. `key` identifie le nœud
 * dans le lot (liens et styles de flèches entre nœuds du lot) ; values = Description, Tags et propriétés par nom.
 */
export type NodeCopy = {
  key: string;
  name: string;
  kind: NodeKind;
  target: string | null;
  icon: string | null;
  x: number;
  y: number;
  color: ColorName | null;
  shape: NodeShape | null;
  width: number | null;
  height: number | null;
  fontSize: number | null;
  values: Record<string, PropValue>;
  links: string[];
  edgeStyles: Record<string, EdgeStyle>;
};

/** API exposée à l'interface par le preload (window.api). */
export interface MindmapApi {
  getSettings(): Promise<Result<SettingsState>>;
  saveSettings(input: SaveSettingsInput): Promise<Result<SettingsState>>;
  clearToken(): Promise<Result<SettingsState>>;
  /** Liste depuis le cache local (instantané), null si jamais chargée. */
  cachedMindmaps(): Promise<Result<Cached<MindmapSummary[]>>>;
  listMindmaps(): Promise<Result<MindmapSummary[]>>;
  /** Pages et bases où créer une mindmap (vide : les plus récentes) ; un lien Notion collé donne sa page ou sa base. */
  searchPlaces(query: string): Promise<Result<PlaceHit[]>>;
  /**
   * Enfants d'un endroit dans l'arbre : sous-pages et bases d'une page (y compris dans des colonnes ou des bascules),
   * ou lignes d'une base (les 50 premières).
   */
  placeChildren(kind: 'page' | 'database', id: string): Promise<Result<PlaceNode[]>>;
  /** Crée une mindmap : sous-page, nouvelle ligne d'une base, ou dans une page existante. */
  createMindmap(input: NewMindmapInput): Promise<Result<MindmapSummary>>;
  /**
   * Met une mindmap à la corbeille Notion : toute sa page si l'app l'a créée et qu'elle ne contient rien d'autre
   * (wholePage), sinon seulement la base « Nœuds » et le lien « Ouvrir dans Mindmap ».
   */
  trashMindmap(m: MindmapSummary): Promise<Result<{ wholePage: boolean }>>;
  /**
   * Crée des copies de nœuds (même ordre que `items`) avec leurs liens et styles de flèches entre eux.
   * Valeurs des propriétés absentes de cette mindmap ignorées ; options manquantes ajoutées au schéma.
   */
  copyNodes(dataSourceId: string, items: NodeCopy[]): Promise<Result<{ nodes: MindmapNode[]; schema: MindmapSchema }>>;
  /** Presse-papiers du système (texte). */
  clipboardWrite(text: string): void;
  clipboardRead(): Promise<string>;
  /** Mindmap demandée par un lien « Ouvrir dans Mindmap » et pas encore ouverte, sinon null. */
  takeOpenRequest(): Promise<Result<MindmapSummary> | null>;
  /** Prévient qu'un lien « Ouvrir dans Mindmap » attend (lire avec takeOpenRequest). */
  onOpenRequest(listener: () => void): () => void;
  /** Pages visibles par la connexion dont le titre contient `query` (vide : les plus récentes) ; un lien Notion collé donne sa page. */
  searchPages(query: string, excludeDataSourceId?: string): Promise<Result<PageHit[]>>;
  /** Contenu d'une mindmap depuis le cache local, null si jamais chargée. */
  cachedMindmap(dataSourceId: string): Promise<Result<MindmapData | null>>;
  /** Relit la mindmap depuis Notion (seules les pages modifiées, sauf `full`) et met le cache à jour. */
  fetchMindmap(dataSourceId: string, full?: boolean): Promise<Result<MindmapData>>;
  openExternal(url: string): Promise<void>;

  // Édition : chaque appel écrit dans Notion.
  createNode(input: NewNodeInput): Promise<Result<MindmapNode>>;
  /** `base` : nom affiché quand l'utilisateur a commencé ; renvoie le nom remplacé s'il avait changé ailleurs entre-temps. */
  renameNode(pageId: string, name: string, base?: string): Promise<Result<{ conflict: string | null }>>;
  moveNodes(positions: NodePosition[]): Promise<Result<void>>;
  /** Ajoute / retire des flèches sortantes ; les liens sont relus dans Notion juste avant (pas d'écrasement). */
  updateLinks(pageId: string, add: string[], remove: string[]): Promise<Result<void>>;
  /** Met les pages à la corbeille Notion. */
  trashNodes(pageIds: string[]): Promise<Result<void>>;
  /** Sort les pages de la corbeille Notion (annuler une suppression). */
  restoreNodes(pageIds: string[]): Promise<Result<void>>;
  /** Couleur, forme, taille, taille du texte (et position après un redimensionnement). */
  styleNodes(dataSourceId: string, patches: NodeStylePatch[]): Promise<Result<void>>;
  /** Change le style de certaines flèches sortantes d'un nœud (relu dans Notion juste avant). */
  patchEdgeStyles(dataSourceId: string, pageId: string, set: EdgeStyleSet): Promise<Result<void>>;
  /** Description, Tags ou propriétés de l'app d'un nœud (par nom ; les options inconnues sont ajoutées). */
  /**
   * `base` : valeurs affichées quand l'utilisateur a commencé. Notion est relu juste avant d'écrire : les Tags sont
   * fusionnés, et les valeurs changées ailleurs entre-temps sont remplacées mais signalées (conflicts).
   */
  setNodeValues(dataSourceId: string, pageId: string, values: Record<string, PropValue>, base?: Record<string, PropValue>): Promise<Result<ValuesSaved>>;
  /** Propriétés de l'app : ajouter, renommer / masquer, supprimer. Renvoient le schéma à jour. */
  addProperty(dataSourceId: string, name: string, type: PropType): Promise<Result<MindmapSchema>>;
  updateProperty(dataSourceId: string, name: string, change: { rename?: string; hidden?: boolean }): Promise<Result<MindmapSchema>>;
  deleteProperty(dataSourceId: string, name: string): Promise<Result<MindmapSchema>>;
  /** Prévient que des images de nœuds ont été lues (relire la mindmap pour les afficher). */
  onImagesUpdated(listener: (dataSourceId: string) => void): () => void;
  /** Relit tout de suite l'image d'un nœud (sa page vient d'être modifiée dans le panneau). */
  scanNodeImage(dataSourceId: string, pageId: string): Promise<Result<void>>;
  /** Signale le nombre d'écritures Notion en attente (le processus principal prévient avant de quitter). */
  reportPendingWrites(count: number): void;
  /** Mindmap ouverte et nœud sélectionné, montrés aux autres (null : plus de mindmap ouverte). */
  setPresence(where: { dataSourceId: string; nodeId: string | null } | null): void;
  /** Qui est connecté sur la mindmap ouverte (relu toutes les 15 s environ). */
  onPresence(listener: (state: PresenceState) => void): () => void;
  /** Inbox : commentaires (non résolus) des pages de la mindmap. */
  listComments(dataSourceId: string): Promise<Result<InboxData>>;
  /** Personnes de l'espace de travail Notion (choix de son compte dans les Réglages). */
  listPeople(): Promise<Result<NotionPerson[]>>;

  // Panneau Notion (side peek).
  /** Ouvre une page Notion dans le panneau ; false si le lien n'est pas une page Notion. */
  peekOpen(url: string, bounds: PeekBounds): Promise<boolean>;
  peekBounds(bounds: PeekBounds): Promise<void>;
  peekClose(): Promise<void>;
  peekBack(): Promise<void>;
  peekReload(): Promise<void>;
  /** Ouvre la page affichée dans l'app Notion de bureau. */
  peekOpenInNotion(): Promise<void>;
  /** Abonnement à l'état du panneau ; renvoie la fonction de désabonnement. */
  onPeekState(listener: (state: PeekState) => void): () => void;

  // Mise à jour automatique.
  /** Version téléchargée et prête à installer, sinon null. */
  updateReady(): Promise<string | null>;
  /** Ferme l'app, installe la nouvelle version et la relance. */
  installUpdate(): Promise<void>;
  onUpdateReady(listener: (version: string) => void): () => void;
}
