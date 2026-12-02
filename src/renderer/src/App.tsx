import { useCallback, useEffect, useState } from 'react';
import type { AppError, SettingsState } from '@shared/types';
import { SettingsScreen } from './screens/SettingsScreen';
import { MindmapListScreen } from './screens/MindmapListScreen';

type Screen = 'loading' | 'settings' | 'list';

export function App() {
  const [screen, setScreen] = useState<Screen>('loading');
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [notice, setNotice] = useState<AppError | null>(null);

  useEffect(() => {
    window.api.getSettings().then((r) => {
      if (!r.ok) return setNotice(r.error);
      setSettings(r.data);
      setScreen(r.data.hasToken ? 'list' : 'settings');
    });
  }, []);

  // Token absent, expiré ou révoqué : retour aux Réglages avec le message.
  const onAuthError = useCallback((error: AppError) => {
    setNotice(error);
    setScreen('settings');
  }, []);

  const onSettingsChange = useCallback((s: SettingsState) => {
    setSettings(s);
    setNotice(null);
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">🧠 Mindmap</span>
        <nav>
          <button className={screen === 'list' ? 'tab active' : 'tab'} disabled={!settings?.hasToken} onClick={() => setScreen('list')}>
            Mindmaps
          </button>
          <button className={screen === 'settings' ? 'tab active' : 'tab'} onClick={() => setScreen('settings')}>
            Réglages
          </button>
        </nav>
      </header>
      <main className="content">
        {screen === 'loading' && <p className="muted">Chargement…</p>}
        {screen === 'settings' && settings && (
          <SettingsScreen settings={settings} notice={notice} onChange={onSettingsChange} onDone={() => setScreen('list')} />
        )}
        {screen === 'list' && <MindmapListScreen onAuthError={onAuthError} />}
      </main>
    </div>
  );
}
