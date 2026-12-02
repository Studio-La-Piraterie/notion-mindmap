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
      setScreen(r.data.hasToken ? { name: 'list' } : { name: 'settings' });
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
          {screen.name === 'list' && <MindmapListScreen onAuthError={onAuthError} onOpen={openMindmap} />}
        </main>
      )}
    </div>
  );
}
