// Réglages persistants : token Notion chiffré (safeStorage / DPAPI) + page racine.
import { app, safeStorage } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Me, NotionPerson, PageRef } from '@shared/types';
import { COLORS, isColor } from '@shared/styles';

type StoredSettings = {
  /** Token chiffré par safeStorage, en base64. Jamais stocké en clair. */
  tokenEncrypted?: string;
  connectionName?: string;
  rootPage?: PageRef;
  /** Lancement au démarrage de Windows + zone de notification. */
  background?: boolean;
  /** Nom et couleur montrés aux autres. */
  me?: Me;
  /** Identifiant de ce poste dans la base « Qui est connecté ». */
  session?: string;
  /** Base « Qui est connecté » et ligne de ce poste (propres au token). */
  presence?: { dataSourceId: string; rowId: string | null };
  /** Son compte Notion, pour l'Inbox (propre au token). */
  notionUser?: NotionPerson;
};

/** Nom par défaut : le nom du compte Windows. */
function defaultName(): string {
  try {
    const n = os.userInfo().username.trim();
    return n ? n.charAt(0).toUpperCase() + n.slice(1) : 'Moi';
  } catch {
    return 'Moi';
  }
}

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
    const { presence: _p, notionUser: _u, ...rest } = read(); // autre token, peut-être autre espace de travail
    write({ ...rest, tokenEncrypted: enc.toString('base64'), connectionName });
    tokenCache = token;
  },

  clearToken() {
    const { tokenEncrypted: _t, connectionName: _c, presence: _p, notionUser: _u, ...rest } = read();
    write(rest);
    tokenCache = null;
  },

  getConnectionName: () => read().connectionName ?? null,
  getRootPage: () => read().rootPage ?? null,
  getBackground: () => read().background === true,
  setBackground: (on: boolean) => write({ ...read(), background: on }),

  /** Nom et couleur montrés aux autres (choisis au hasard la première fois, puis gardés). */
  getMe(): Me {
    const s = read();
    if (s.me && typeof s.me.name === 'string' && isColor(s.me.color)) return s.me;
    const palette = COLORS.filter((c) => c !== 'gray');
    const me: Me = { name: defaultName(), color: palette[Math.floor(Math.random() * palette.length)] };
    write({ ...s, me });
    return me;
  },
  setMe: (me: Me) => write({ ...read(), me }),

  getSession(): string {
    const s = read();
    if (s.session) return s.session;
    const session = randomUUID();
    write({ ...s, session });
    return session;
  },
  getNotionUser: () => read().notionUser ?? null,
  setNotionUser(u: NotionPerson | null) {
    const { notionUser: _u, ...rest } = read();
    write(u ? { ...rest, notionUser: u } : rest);
  },
  getPresence: () => read().presence ?? null,
  setPresence(p: StoredSettings['presence'] | null) {
    const { presence: _p, ...rest } = read();
    write(p ? { ...rest, presence: p } : rest);
  },

  setRootPage(page: PageRef | null) {
    const { rootPage: _r, ...rest } = read();
    write(page ? { ...rest, rootPage: page } : rest);
  },
};
