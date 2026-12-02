// État d'une mindmap : cache local d'abord, puis Notion ; relecture au retour du focus et toutes les 30 s.
// Les modifications sont appliquées localement tout de suite, puis écrites dans Notion une par une, dans l'ordre.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError, MindmapData, Result } from '@shared/types';

const PERIOD_MS = 30_000;
const FOCUS_MIN_GAP_MS = 5_000;

export type SyncState =
  | { status: 'syncing' }
  | { status: 'saving' }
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

  const refresh = useCallback(async () => {
    if (inFlight.current || pending.current > 0) return;
    inFlight.current = true;
    lastAttempt.current = Date.now();
    const gen = generation.current;
    setSync({ status: 'syncing' });
    const r = await window.api.fetchMindmap(dataSourceId);
    inFlight.current = false;
    if (r.ok) {
      // Modifiée localement pendant la lecture, ou interaction en cours : on garde l'écran, la prochaine lecture rattrapera.
      if (gen === generation.current && holds.current === 0 && pending.current === 0) setData(r.data);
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
      setSync({ status: 'saving' });
      queue.current = queue.current.then(async () => {
        try {
          const r = await task();
          if (r && r.ok) onSaved?.(r.data);
          else if (r && (r.error.code === 'unauthorized' || r.error.code === 'no_token')) onAuthError(r.error);
          else if (r) lastError.current = { ...r.error, message: `Modification non enregistrée dans Notion : ${r.error.message}` };
        } catch (e) {
          lastError.current = { code: 'unknown', message: `Modification non enregistrée : ${e instanceof Error ? e.message : String(e)}` };
        } finally {
          pending.current--;
          if (pending.current === 0) {
            generation.current++;
            if (lastError.current) setSync({ status: 'error', error: lastError.current });
            void refresh();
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

  // Retour sur la fenêtre + relecture périodique quand l'app est au premier plan.
  useEffect(() => {
    const onFocus = () => {
      if (Date.now() - lastAttempt.current > FOCUS_MIN_GAP_MS) refresh();
    };
    const timer = setInterval(() => {
      if (document.hasFocus()) refresh();
    }, PERIOD_MS);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh]);

  return { data, sync, refresh, apply, save, current, hold };
}
