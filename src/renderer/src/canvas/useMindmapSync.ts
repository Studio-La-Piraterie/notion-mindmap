// État d'une mindmap : cache local d'abord, puis Notion ; relecture toutes les 5 s quand l'app est au premier plan
// (15 s si elle est visible sans être active, jamais si elle est réduite) pour voir les changements des autres.
// Les modifications sont appliquées localement tout de suite, puis écrites dans Notion une par une, dans l'ordre.
import { useCallback, useEffect, useRef, useState } from 'react';
import { isRetryable, type AppError, type MindmapData, type Result } from '@shared/types';

/** Relecture quand la fenêtre est active / visible mais inactive. Chaque relecture coûte en général une requête Notion. */
export const POLL_FOCUSED_MS = 5_000;
export const POLL_VISIBLE_MS = 15_000;

/** Délai avant la prochaine relecture automatique ; null = pas de relecture (fenêtre réduite ou cachée). */
export function pollDelay(hidden: boolean, focused: boolean): number | null {
  if (hidden) return null;
  return focused ? POLL_FOCUSED_MS : POLL_VISIBLE_MS;
}

/**
 * Attente avant de réessayer une écriture qui n'a pas pu partir (hors ligne, Notion surchargé) :
 * 2 s, 4 s, 8 s… jusqu'à 30 s. Le retour du réseau réveille l'attente tout de suite.
 */
export const retryDelay = (attempt: number) => Math.min(30_000, 2_000 * 2 ** attempt);

/** Attend `ms`, ou moins si le réseau revient. */
function waitOrOnline(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener('online', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    window.addEventListener('online', done);
  });
}

/** Écritures en attente, toutes mindmaps confondues (une mindmap quittée finit d'écrire en arrière-plan). */
let allPending = 0;

type RefreshOptions = {
  /** Tout relire (sinon : seulement les pages modifiées, avec une relecture complète régulière). */
  full?: boolean;
  /** Relecture de fond : pas de « Synchronisation… » à l'écran. */
  silent?: boolean;
};

export type SyncState =
  | { status: 'syncing' }
  | { status: 'saving' }
  /** Écritures en attente : pas de réseau (ou Notion indisponible), réessayées automatiquement, dans l'ordre. */
  | { status: 'offline'; pending: number; error: AppError }
  | { status: 'ok'; at: Date }
  | { status: 'error'; error: AppError };

type Patch = (d: MindmapData) => MindmapData;

export function useMindmapSync(dataSourceId: string, onAuthError: (e: AppError) => void) {
  const [data, setDataState] = useState<MindmapData | null>(null);
  const [sync, setSync] = useState<SyncState>({ status: 'syncing' });
  // Copie synchrone de `data` : les écritures lisent l'état au moment où elles partent, pas quand on les a demandées.
  const dataRef = useRef<MindmapData | null>(null);
  const inFlight = useRef(false);
  const lastAttempt = useRef(0);
  /** Incrémenté à chaque modification locale : une lecture commencée avant est périmée. */
  const generation = useRef(0);
  /** Écritures en attente ou en cours. */
  const pending = useRef(0);
  /** Interaction en cours (glisser, renommer) : on n'écrase pas l'écran avec une lecture. */
  const holds = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const lastError = useRef<AppError | null>(null);

  const setData = useCallback((d: MindmapData | null) => {
    dataRef.current = d;
    setDataState(d);
  }, []);

  const refresh = useCallback(async (opts: RefreshOptions = {}) => {
    if (inFlight.current || pending.current > 0) return;
    inFlight.current = true;
    lastAttempt.current = Date.now();
    const gen = generation.current;
    if (!opts.silent) setSync({ status: 'syncing' });
    const r = await window.api.fetchMindmap(dataSourceId, opts.full);
    inFlight.current = false;
    if (r.ok) {
      // Modifiée localement pendant la lecture, ou interaction en cours : on garde l'écran, la prochaine lecture rattrapera.
      // Rien de changé : on ne redessine pas le canva.
      const fresh = gen === generation.current && holds.current === 0 && pending.current === 0;
      const changed =
        JSON.stringify(r.data.nodes) !== JSON.stringify(dataRef.current?.nodes) || JSON.stringify(r.data.schema) !== JSON.stringify(dataRef.current?.schema);
      if (fresh && changed) setData(r.data);
      setSync(lastError.current ? { status: 'error', error: lastError.current } : { status: 'ok', at: new Date(r.data.fetchedAt) });
      lastError.current = null;
    } else if (r.error.code === 'unauthorized' || r.error.code === 'no_token') {
      onAuthError(r.error);
    } else {
      setSync({ status: 'error', error: r.error });
    }
  }, [dataSourceId, onAuthError, setData]);

  /** Applique une modification locale (immédiate). */
  const apply = useCallback(
    (patch: Patch) => {
      generation.current++;
      if (dataRef.current) setData(patch(dataRef.current));
    },
    [setData],
  );

  /**
   * Ajoute une écriture Notion à la file. `task` est appelée quand vient son tour (elle lit `current()`).
   * En cas d'échec, l'erreur s'affiche et la mindmap est relue depuis Notion (l'écran revient à la vérité).
   */
  const save = useCallback(
    <T,>(task: () => Promise<Result<T> | null> | null, onSaved?: (value: T) => void) => {
      pending.current++;
      window.api.reportPendingWrites(++allPending);
      setSync({ status: 'saving' });
      queue.current = queue.current.then(async () => {
        try {
          let r = await task();
          // Hors ligne : l'écriture garde sa place dans la file et repart dès que possible (rien n'est perdu
          // tant que l'app reste ouverte) ; les suivantes attendent derrière, l'ordre est respecté.
          for (let attempt = 0; r && !r.ok && isRetryable(r.error); attempt++) {
            setSync({ status: 'offline', pending: pending.current, error: r.error });
            await waitOrOnline(retryDelay(attempt));
            r = await task();
          }
          if (r && r.ok) onSaved?.(r.data);
          else if (r && (r.error.code === 'unauthorized' || r.error.code === 'no_token')) onAuthError(r.error);
          else if (r) lastError.current = { ...r.error, message: `Modification non enregistrée dans Notion : ${r.error.message}` };
        } catch (e) {
          lastError.current = { code: 'unknown', message: `Modification non enregistrée : ${e instanceof Error ? e.message : String(e)}` };
        } finally {
          pending.current--;
          window.api.reportPendingWrites(--allPending);
          if (pending.current === 0) {
            generation.current++;
            if (lastError.current) setSync({ status: 'error', error: lastError.current });
            void refresh({ silent: !lastError.current });
          }
        }
      });
    },
    [onAuthError, refresh],
  );

  const current = useCallback(() => dataRef.current, []);
  const hold = useCallback(() => {
    holds.current++;
    return () => {
      holds.current = Math.max(0, holds.current - 1);
    };
  }, []);

  // Ouverture : affichage instantané depuis le cache, puis synchro.
  useEffect(() => {
    let cancelled = false;
    window.api.cachedMindmap(dataSourceId).then((r) => {
      if (!cancelled && r.ok && r.data && !dataRef.current) setData(r.data);
    });
    refresh();
    return () => {
      cancelled = true;
    };
  }, [dataSourceId, refresh, setData]);

  // Relecture régulière (changements des autres), plus rapide quand l'app est active ; au retour sur la fenêtre, dans la seconde.
  useEffect(() => {
    const timer = setInterval(() => {
      const delay = pollDelay(document.hidden, document.hasFocus());
      if (delay !== null && Date.now() - lastAttempt.current >= delay) void refresh({ silent: true });
    }, 1000);
    return () => clearInterval(timer);
  }, [refresh]);

  return { data, sync, refresh, apply, save, current, hold };
}
