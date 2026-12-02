// Types partagés entre le processus principal, le preload et l'interface.

/** Codes d'erreur que l'interface sait présenter. */
export type ErrorCode =
  | 'no_token' // aucun token enregistré
  | 'unauthorized' // token invalide, expiré ou révoqué
  | 'not_found' // page introuvable ou non partagée avec la connexion
  | 'invalid_input' // saisie invalide (ex. lien de page)
  | 'encryption_unavailable' // safeStorage indisponible sur ce poste
  | 'network' // pas de réseau / Notion injoignable
  | 'unknown';

export type AppError = { code: ErrorCode; message: string };
export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError };

export type PageRef = { id: string; title: string; url: string };

export type SettingsState = {
  hasToken: boolean;
  /** Nom de la connexion Notion associée au token, si connu. */
  connectionName: string | null;
  rootPage: PageRef | null;
  encryptionAvailable: boolean;
};

export type SaveSettingsInput = {
  /** Nouveau token ; absent = garder l'actuel. Jamais renvoyé à l'interface. */
  token?: string;
  /** Lien ou ID de la page racine ; '' = l'effacer ; absent = garder. */
  rootPage?: string;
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

/** API exposée à l'interface par le preload (window.api). */
export interface MindmapApi {
  getSettings(): Promise<Result<SettingsState>>;
  saveSettings(input: SaveSettingsInput): Promise<Result<SettingsState>>;
  clearToken(): Promise<Result<SettingsState>>;
  listMindmaps(): Promise<Result<MindmapSummary[]>>;
  openExternal(url: string): Promise<void>;
}
