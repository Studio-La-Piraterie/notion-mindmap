// Qui est connecté : ce poste signale régulièrement sa mindmap ouverte (et le nœud sélectionné) dans la base
// Notion « Qui est connecté », et lit qui d'autre a la même mindmap ouverte.
import type { PresenceState } from '@shared/types';
import type { NotionService } from './notion/service';
import { toAppError } from './notion/errors';
import { BEAT_MS, MIN_GAP_MS, peopleFrom, plainId, READ_MS } from './notion/presence';
import { settings } from './settings';

type Where = { dataSourceId: string; nodeId: string | null };

const keyOf = (w: Where | null) => (w ? `${plainId(w.dataSourceId)}:${w.nodeId ? plainId(w.nodeId) : ''}` : '');

export class Presence {
  private where: Where | null = null;
  /** État déjà écrit dans Notion. */
  private written = '';
  private lastWrite = 0;
  private writing = false;
  private again = false;
  private writeTimer: NodeJS.Timeout | null = null;
  private beatTimer: NodeJS.Timeout | null = null;
  private readTimer: NodeJS.Timeout | null = null;
  /** Base « Qui est connecté » trouvée (ou créée) pendant cette session. */
  private source: string | null = null;

  constructor(
    private readonly api: () => Promise<NotionService | null>,
    private readonly send: (state: PresenceState) => void,
    private readonly visible: () => boolean,
  ) {}

  /** Mindmap ouverte et nœud sélectionné (null : plus de mindmap ouverte). */
  set(where: Where | null) {
    const before = this.where;
    this.where = where;
    if (!where) {
      this.stopTimers();
      if (before) this.scheduleWrite(); // « je ne suis plus là »
      return;
    }
    if (!before || plainId(before.dataSourceId) !== plainId(where.dataSourceId)) {
      this.stopTimers();
      this.beatTimer = setInterval(() => this.scheduleWrite(true), BEAT_MS);
      this.readTimer = setInterval(() => this.visible() && void this.read(), READ_MS);
      void this.read();
    }
    this.scheduleWrite();
  }

  /** Nom ou couleur changés dans les Réglages. */
  meChanged() {
    if (this.where) this.scheduleWrite(true);
  }

  /** Changement de token : la base peut être ailleurs. */
  reset() {
    this.source = null;
    this.written = '';
  }

  private stopTimers() {
    for (const t of [this.beatTimer, this.readTimer]) if (t) clearInterval(t);
    this.beatTimer = this.readTimer = null;
  }

  /** Écrit l'état actuel, au plus une fois toutes les 4 s (sauf battement régulier). */
  private scheduleWrite(beat = false) {
    if (!beat && keyOf(this.where) === this.written) return;
    if (this.writeTimer) return;
    const wait = Math.max(0, this.lastWrite + MIN_GAP_MS - Date.now());
    this.writeTimer = setTimeout(() => {
      this.writeTimer = null;
      void this.write();
    }, wait);
  }

  /** Base « Qui est connecté » : celle notée, sinon trouvée par la recherche, sinon créée dans la page racine. */
  private async sourceId(api: NotionService): Promise<string | null> {
    if (this.source) return this.source;
    let id = settings.getPresence()?.dataSourceId ?? (await api.findPresenceSource());
    if (!id) {
      const root = settings.getRootPage();
      if (!root) return null;
      id = await api.createPresenceSource(root.id);
    }
    if (settings.getPresence()?.dataSourceId !== id) settings.setPresence({ dataSourceId: id, rowId: null });
    return (this.source = id);
  }

  /** La base notée n'existe plus (supprimée, à la corbeille) : on la cherchera de nouveau. */
  private forgetSource() {
    this.source = null;
    settings.setPresence(null);
  }

  private async write() {
    if (this.writing) {
      this.again = true;
      return;
    }
    this.writing = true;
    const where = this.where;
    try {
      const api = await this.api();
      const ds = api && (await this.sourceId(api));
      if (!api || !ds) return;
      const me = settings.getMe();
      const stored = settings.getPresence();
      const rowId = await api.writePresence(ds, stored?.dataSourceId === ds ? stored.rowId : null, {
        session: settings.getSession(),
        name: me.name,
        color: me.color,
        mindmap: where?.dataSourceId ?? null,
        node: where?.nodeId ?? null,
        at: Date.now(),
      });
      if (stored?.rowId !== rowId) settings.setPresence({ dataSourceId: ds, rowId });
      this.written = keyOf(where);
    } catch (e) {
      if (toAppError(e).code === 'not_found') this.forgetSource();
      // Sinon (réseau…) : le prochain battement réessaiera.
    } finally {
      this.lastWrite = Date.now();
      this.writing = false;
      if (this.again) {
        this.again = false;
        this.scheduleWrite();
      }
    }
  }

  private async read() {
    const where = this.where;
    if (!where) return;
    const dataSourceId = where.dataSourceId;
    try {
      const api = await this.api();
      if (!api) return;
      const ds = await this.sourceId(api);
      if (plainId(this.where?.dataSourceId ?? '') !== plainId(dataSourceId)) return;
      if (!ds) return this.send({ status: 'no_root', dataSourceId });
      const rows = await api.readPresence(ds, dataSourceId, Date.now());
      if (plainId(this.where?.dataSourceId ?? '') !== plainId(dataSourceId)) return;
      this.send({ status: 'ok', dataSourceId, people: peopleFrom(rows as never, settings.getSession(), Date.now()) });
    } catch (e) {
      const err = toAppError(e);
      if (err.code === 'not_found') this.forgetSource();
      this.send({ status: 'error', dataSourceId, message: err.message });
    }
  }
}
