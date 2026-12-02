# notion-mindmap

App de bureau (Electron) pour faire des mindmaps sur un canva infini, où chaque nœud est une page Notion.

Voir [PLAN.md](PLAN.md) et les résultats des prototypes dans [spikes/RESULTS.md](spikes/RESULTS.md).

## Développement

Prérequis : Node.js LTS (≥ 22).

```powershell
npm install
npm run dev        # lance l'app avec rechargement à chaud
npm test           # tests unitaires (Vitest)
npm run typecheck  # vérification TypeScript
npm run build      # build de production dans out/
npm run dist       # installateur Windows : release\Mindmap-Setup-<version>.exe
```

Si PowerShell refuse `npm` (« l'exécution de scripts est désactivée sur ce système »),
utiliser `npm.cmd` à la place : `npm.cmd run dev`.

Au premier lancement, l'écran **Réglages** demande le token d'une connexion Notion
(notion.so/profile/integrations → New connection → API token). Il est stocké chiffré
(`safeStorage`) dans `%APPDATA%\notion-mindmap\settings.json`.

L'app ne tourne qu'en un seul exemplaire par dossier de données. Pour lancer une version de dev
à côté de l'app installée, lui donner un autre dossier (en dev uniquement) :
`$env:MINDMAP_USER_DATA = "$env:TEMP\mindmap-dev"; npm.cmd run dev` (y copier `settings.json`
et `Local State` depuis `%APPDATA%\notion-mindmap` pour garder le token). L'app installée occupe le port
des liens « Ouvrir dans Mindmap » (47615) : en dev, `$env:MINDMAP_PORT = "47616"` en donne un autre.

Test d'intégration contre le vrai Notion (ignoré sans token) :

```powershell
$env:NOTION_TOKEN = '<token>'; npm test
```

## Installer l'app

`npm.cmd run dist` produit `release\Mindmap-Setup-<version>.exe` : installation pour l'utilisateur courant
(sans droits admin), raccourcis Bureau et menu Démarrer. L'installateur n'est pas signé : au premier
lancement, Windows SmartScreen demande « Informations complémentaires → Exécuter quand même ».
Pour mettre à jour, relancer `npm.cmd run dist` puis le nouvel installateur.

## Structure

- `src/main` — processus principal : réglages chiffrés, client API Notion (débit limité), IPC.
- `src/preload` — pont `window.api` exposé à l'interface.
- `src/renderer` — interface React.
- `src/shared` — types, canaux IPC et utilitaires communs.
- `build/` — icône de l'app (`icon.svg` source, `icon.png` utilisé par electron-builder).
- `spikes/` — prototypes jetables de l'étape 0.
