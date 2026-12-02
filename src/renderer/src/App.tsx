import { useCallback, useEffect, useState } from 'react';
import type { AppError, MindmapSummary, SettingsState } from '@shared/types';
import { SettingsScreen } from './screens/SettingsScreen';
import { MindmapListScreen } from './screens/MindmapListScreen';
import { MindmapScreen } from './screens/MindmapScreen';

type Screen = { name: 'loading' } | { name: 'settings' } | { name: 'list' } | { name: 'mindmap'; mindmap: MindmapSummary };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'loading' });
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [notice, setNotice] = useState<AppError | null>(null);
  /** Lien « Ouvrir dans Mindmap » qui n'a pas pu aboutir. */
  const [linkError, setLinkError] = useState<AppError | null>(null);
  /** Nouvelle version téléchargée en arrière-plan. */
  const [update, setUpdate] = useState<string | null>(null);

  useEffect(() => {
    void window.api.updateReady().then((v) => v && setUpdate(v));
    return window.api.onUpdateReady(setUpdate);
  }, []);

  useEffect(() => {
    window.api.getSettings().then((r) => {
      if (!r.ok) return setNotice(r.error);
      setSettings(r.data);
      // Un lien « Ouvrir dans Mindmap » a pu ouvrir une mindmap pendant le chargement : on la garde.
      setScreen((s) => (s.name !== 'loading' ? s : r.data.hasToken ? { name: 'list' } : { name: 'settings' }));
    });
  }, []);

  // Token absent, expiré ou révoqué : retour aux Réglages avec le message.
  const onAuthError = useCallback((error: AppError) => {
    setNotice(error);
    setScreen({ name: 'settings' });
  }, []);

  const onSettingsChange = useCallback((s: SettingsState) => {
    setSettings(s);
    setNotice(null);
  }, []);

  // Liens « Ouvrir dans Mindmap » (depuis Notion, le navigateur ou le panneau).
  useEffect(() => {
    const take = async () => {
      const r = await window.api.takeOpenRequest();
      if (!r) return;
      if (r.ok) {
        setLinkError(null);
        return setScreen({ name: 'mindmap', mindmap: r.data });
      }
      if (r.error.code === 'unauthorized' || r.error.code === 'no_token') return onAuthError(r.error);
      setLinkError(r.error);
      setScreen({ name: 'list' });
    };
    void take();
    return window.api.onOpenRequest(() => void take());
  }, [onAuthError]);

  const showList = useCallback(() => setScreen({ name: 'list' }), []);
  const openMindmap = useCallback((mindmap: MindmapSummary) => setScreen({ name: 'mindmap', mindmap }), []);
  const onList = screen.name === 'list' || screen.name === 'mindmap';

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">🧠 Mindmap</span>
        <nav>
          <button className={onList ? 'tab active' : 'tab'} disabled={!settings?.hasToken} onClick={showList}>
            Mindmaps
          </button>
          <button className={screen.name === 'settings' ? 'tab active' : 'tab'} onClick={() => setScreen({ name: 'settings' })}>
            Réglages
          </button>
        </nav>
        {update && (
          <span className="update-ready">
            Version {update} prête
            <button className="primary" onClick={() => void window.api.installUpdate()} title="Ferme l'app, installe la nouvelle version et la relance">
              Redémarrer
            </button>
          </span>
        )}
      </header>
      {screen.name === 'mindmap' ? (
        <MindmapScreen key={screen.mindmap.dataSourceId} mindmap={screen.mindmap} onBack={showList} onAuthError={onAuthError} />
      ) : (
        <main className="content">
          {screen.name === 'loading' && <p className="muted">Chargement…</p>}
          {screen.name === 'settings' && settings && (
            <SettingsScreen settings={settings} notice={notice} onChange={onSettingsChange} onDone={showList} />
          )}
          {screen.name === 'list' && (
            <MindmapListScreen
              rootPage={settings?.rootPage ?? null}
              notice={linkError}
              onDismissNotice={() => setLinkError(null)}
              onAuthError={onAuthError}
              onOpen={openMindmap}
            />
          )}
        </main>
      )}
    </div>
  );
}
