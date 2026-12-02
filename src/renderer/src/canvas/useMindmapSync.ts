// Lecture d'une mindmap : cache local d'abord, puis Notion ; relecture au retour du focus et toutes les 30 s.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError, MindmapData } from '@shared/types';

const PERIOD_MS = 30_000;
const FOCUS_MIN_GAP_MS = 5_000;

export type SyncState =
  | { status: 'syncing' }
  | { status: 'ok'; at: Date }
  | { status: 'error'; error: AppError };

export function useMindmapSync(dataSourceId: string, onAuthError: (e: AppError) => void) {
  const [data, setData] = useState<MindmapData | null>(null);
  const [sync, setSync] = useState<SyncState>({ status: 'syncing' });
  const inFlight = useRef(false);
  const lastAttempt = useRef(0);

  const refresh = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    lastAttempt.current = Date.now();
    setSync({ status: 'syncing' });
    const r = await window.api.fetchMindmap(dataSourceId);
    inFlight.current = false;
    if (r.ok) {
      setData(r.data);
      setSync({ status: 'ok', at: new Date(r.data.fetchedAt) });
    } else if (r.error.code === 'unauthorized' || r.error.code === 'no_token') {
      onAuthError(r.error);
    } else {
      setSync({ status: 'error', error: r.error });
    }
  }, [dataSourceId, onAuthError]);

  // Ouverture : affichage instantané depuis le cache, puis synchro.
  useEffect(() => {
    let cancelled = false;
    window.api.cachedMindmap(dataSourceId).then((r) => {
      if (!cancelled && r.ok && r.data) setData((current) => current ?? r.data);
    });
    refresh();
    return () => {
      cancelled = true;
    };
  }, [dataSourceId, refresh]);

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

  return { data, sync, refresh };
}
