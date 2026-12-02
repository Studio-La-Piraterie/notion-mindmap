// Réglages persistants : token Notion chiffré (safeStorage / DPAPI) + page racine.
import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { PageRef } from '@shared/types';

type StoredSettings = {
  /** Token chiffré par safeStorage, en base64. Jamais stocké en clair. */
  tokenEncrypted?: string;
  connectionName?: string;
  rootPage?: PageRef;
  /** Lancement au démarrage de Windows + zone de notification. */
  background?: boolean;
};

const file = () => path.join(app.getPath('userData'), 'settings.json');

function read(): StoredSettings {
  try {
    return JSON.parse(fs.readFileSync(file(), 'utf8')) as StoredSettings;
  } catch {
    return {};
  }
}

function write(s: StoredSettings) {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  const tmp = file() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, file());
}

// Token déchiffré gardé en mémoire (processus principal uniquement) pour éviter de déchiffrer à chaque appel.
let tokenCache: string | null | undefined;

export const settings = {
  encryptionAvailable: () => safeStorage.isAsyncEncryptionAvailable(),

  async getToken(): Promise<string | null> {
    if (tokenCache !== undefined) return tokenCache;
    const enc = read().tokenEncrypted;
    if (!enc || !(await safeStorage.isAsyncEncryptionAvailable())) return (tokenCache = null);
    try {
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(Buffer.from(enc, 'base64'));
      if (shouldReEncrypt) {
        const again = await safeStorage.encryptStringAsync(result);
        write({ ...read(), tokenEncrypted: again.toString('base64') });
      }
      return (tokenCache = result);
    } catch {
      return (tokenCache = null); // chiffré sur un autre compte Windows ou fichier abîmé
    }
  },

  async setToken(token: string, connectionName: string) {
    const enc = await safeStorage.encryptStringAsync(token);
    write({ ...read(), tokenEncrypted: enc.toString('base64'), connectionName });
    tokenCache = token;
  },

  clearToken() {
    const { tokenEncrypted: _t, connectionName: _c, ...rest } = read();
    write(rest);
    tokenCache = null;
  },

  getConnectionName: () => read().connectionName ?? null,
  getRootPage: () => read().rootPage ?? null,
  getBackground: () => read().background === true,
  setBackground: (on: boolean) => write({ ...read(), background: on }),

  setRootPage(page: PageRef | null) {
    const { rootPage: _r, ...rest } = read();
    write(page ? { ...rest, rootPage: page } : rest);
  },
};
