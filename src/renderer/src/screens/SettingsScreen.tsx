import { SHARE_HOWTO } from '@shared/help';
import { useEffect, useState, type FormEvent } from 'react';
import type { AppError, NotionPerson, SaveSettingsInput, SettingsState } from '@shared/types';
import { COLORS, COLOR_LABELS } from '@shared/styles';
import { PALETTE } from '../canvas/palette';
import { initials } from '../canvas/Presence';

type Props = {
  settings: SettingsState;
  notice: AppError | null;
  onChange: (s: SettingsState) => void;
  onDone: () => void;
};

type Section = 'token' | 'root' | 'background' | 'me';

const REMOVE_ROOT_QUESTION =
  'Retirer la page racine ? Tes mindmaps ne sont pas touchées, mais « Nouvelle mindmap » ne proposera plus d’endroit par défaut ni l’arbre de cette page.';

export function SettingsScreen({ settings, notice, onChange, onDone }: Props) {
  const [editingToken, setEditingToken] = useState(!settings.hasToken);
  const [token, setToken] = useState('');
  const [rootPage, setRootPage] = useState('');
  const [myName, setMyName] = useState(settings.me.name);
  const [busy, setBusy] = useState<Section | null>(null);
  // Personnes de l'espace de travail, pour choisir son compte Notion (Inbox).
  const [people, setPeople] = useState<NotionPerson[] | null>(null);
  useEffect(() => {
    if (!settings.hasToken) return;
    void window.api.listPeople().then((r) => setPeople(r.ok ? r.data : []));
  }, [settings.hasToken]);
  const peopleOptions = settings.notionUser && !people?.some((p) => p.id === settings.notionUser?.id) ? [settings.notionUser, ...(people ?? [])] : (people ?? []);
  const [error, setError] = useState<{ section: Section; error: AppError } | null>(null);

  async function save(section: Section, input: SaveSettingsInput) {
    setBusy(section);
    setError(null);
    const r = await window.api.saveSettings(input);
    setBusy(null);
    if (!r.ok) return setError({ section, error: r.error });
    onChange(r.data);
    if (section === 'token') {
      setToken('');
      setEditingToken(false);
    } else if (section === 'root') {
      setRootPage('');
    }
  }

  async function clearToken() {
    if (!confirm('Supprimer le token enregistré ? L’app ne pourra plus lire tes mindmaps tant qu’un nouveau token n’est pas saisi.')) return;
    const r = await window.api.clearToken();
    if (r.ok) {
      onChange(r.data);
      setEditingToken(true);
    }
  }

  const onSubmitToken = (e: FormEvent) => {
    e.preventDefault();
    if (token.trim()) save('token', { token });
  };
  const onSubmitRoot = (e: FormEvent) => {
    e.preventDefault();
    if (rootPage.trim()) save('root', { rootPage });
  };

  return (
    <div className="settings">
      <h1>Réglages</h1>
      {notice && <div className="alert error">{notice.message}</div>}
      {!settings.encryptionAvailable && (
        <div className="alert error">Le chiffrement Windows n’est pas disponible : le token ne peut pas être enregistré en sécurité.</div>
      )}

      <section className="card">
        <h2>Connexion Notion</h2>
        {settings.hasToken && !editingToken ? (
          <div className="row">
            <span className="ok">✓ Connecté{settings.connectionName ? ` : ${settings.connectionName}` : ''}</span>
            <span className="spacer" />
            <button onClick={() => setEditingToken(true)}>Remplacer le token</button>
            <button className="danger" onClick={clearToken}>Supprimer</button>
          </div>
        ) : (
          <form onSubmit={onSubmitToken}>
            <label htmlFor="token">Token de la connexion (« API token »)</label>
            <div className="row">
              <input
                id="token"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="ntn_…"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
              <button type="submit" className="primary" disabled={!token.trim() || busy !== null || !settings.encryptionAvailable}>
                {busy === 'token' ? 'Vérification…' : 'Enregistrer'}
              </button>
              {settings.hasToken && (
                <button type="button" onClick={() => { setEditingToken(false); setToken(''); }}>
                  Annuler
                </button>
              )}
            </div>
            <p className="hint">Le token est vérifié auprès de Notion puis stocké chiffré sur ce poste. Il n’est jamais réaffiché.</p>
            <details>
              <summary>Où trouver ce token ?</summary>
              <ol>
                <li>
                  Va sur{' '}
                  <a href="https://www.notion.so/profile/integrations" target="_blank" rel="noreferrer">
                    notion.so/profile/integrations
                  </a>{' '}
                  → <b>New connection</b>.
                </li>
                <li>Nomme-la (ex. « Mindmap »), choisis <b>API token</b> et ton espace de travail, puis crée-la.</li>
                <li>Copie le token affiché et colle-le ici.</li>
                <li>Dans l’onglet d’accès de la connexion, ajoute la page qui contiendra tes mindmaps.</li>
              </ol>
            </details>
          </form>
        )}
        {error?.section === 'token' && <div className="alert error">{error.error.message}</div>}
      </section>

      <section className="card">
        <h2>Toi</h2>
        <p className="hint">Nom et couleur montrés aux autres quand vous avez la même mindmap ouverte.</p>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (myName.trim()) save('me', { me: { name: myName, color: settings.me.color } });
          }}
        >
          <span className="presence-avatar me-avatar" style={{ background: PALETTE[settings.me.color].stroke }} aria-hidden>
            {initials(myName || settings.me.name)}
          </span>
          <input type="text" maxLength={60} value={myName} onChange={(e) => setMyName(e.target.value)} aria-label="Ton nom" />
          <button type="submit" className="primary" disabled={!myName.trim() || myName.trim() === settings.me.name || busy !== null}>
            Enregistrer
          </button>
        </form>
        <div className="me-colors" role="radiogroup" aria-label="Ta couleur">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={settings.me.color === c}
              className={`tb-color${settings.me.color === c ? ' active' : ''}`}
              title={COLOR_LABELS[c]}
              disabled={busy !== null}
              onClick={() => save('me', { me: { name: settings.me.name, color: c } })}
            >
              <span className="tb-swatch" style={{ background: PALETTE[c].stroke }} />
            </button>
          ))}
        </div>
        {settings.hasToken && (
          <label className="row notion-me">
            <span>Ton compte Notion</span>
            <select
              value={settings.notionUser?.id ?? ''}
              disabled={busy !== null || people === null}
              onChange={(e) => {
                const p = peopleOptions.find((x) => x.id === e.target.value) ?? null;
                save('me', { notionUser: p });
              }}
            >
              <option value="">{people === null ? 'Chargement…' : '— Choisir —'}</option>
              {peopleOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {settings.hasToken && (
          <p className="hint">
            Pour l’Inbox : tes propres commentaires ne s’affichent pas comme « non lus », et on te signale quand quelqu’un te mentionne.
            {people?.length === 0 && ' (La connexion Notion ne peut pas lire la liste des personnes : coche « Lire les informations sur les utilisateurs » dans ses capacités.)'}
          </p>
        )}
        {error?.section === 'me' && <div className="alert error">{error.error.message}</div>}
      </section>

      <section className="card">
        <h2>Page racine</h2>
        <p className="hint">
          Endroit proposé par défaut pour les nouvelles mindmaps (on peut en choisir un autre à la création), et où l’app crée la base
          « Qui est connecté ». Elle doit être partagée avec la connexion Notion. {SHARE_HOWTO}
        </p>
        {settings.rootPage && (
          <div className="row">
            <span>
              📄{' '}
              <a href={settings.rootPage.url} target="_blank" rel="noreferrer">
                {settings.rootPage.title}
              </a>
            </span>
            <span className="spacer" />
            <button
              className="danger"
              onClick={() => confirm(REMOVE_ROOT_QUESTION) && save('root', { rootPage: '' })}
              disabled={busy !== null}
            >
              Retirer
            </button>
          </div>
        )}
        <form onSubmit={onSubmitRoot} className="row">
          <input
            type="text"
            spellCheck={false}
            placeholder="Lien de la page (••• → Copier le lien dans Notion)"
            value={rootPage}
            onChange={(e) => setRootPage(e.target.value)}
            disabled={!settings.hasToken}
          />
          <button type="submit" className="primary" disabled={!rootPage.trim() || busy !== null || !settings.hasToken}>
            {busy === 'root' ? 'Vérification…' : settings.rootPage ? 'Changer' : 'Définir'}
          </button>
        </form>
        {error?.section === 'root' && <div className="alert error">{error.error.message}</div>}
      </section>

      <section className="card">
        <h2>Démarrage</h2>
        <label className="check">
          <input
            type="checkbox"
            checked={settings.background}
            disabled={busy !== null}
            onChange={(e) => save('background', { background: e.target.checked })}
          />
          Lancer Mindmap au démarrage de Windows et la garder dans la zone de notification
        </label>
        <p className="hint">
          Les liens « Ouvrir dans Mindmap » des pages Notion ne marchent que si l’app tourne. Avec cette option, elle démarre avec
          Windows sans ouvrir de fenêtre, et fermer la fenêtre la range dans la zone de notification (clic droit sur l’icône →
          Quitter pour l’arrêter).
        </p>
        {error?.section === 'background' && <div className="alert error">{error.error.message}</div>}
      </section>

      {settings.hasToken && (
        <div className="row">
          <span className="spacer" />
          <button className="primary" onClick={onDone}>
            Voir mes mindmaps →
          </button>
        </div>
      )}
    </div>
  );
}
