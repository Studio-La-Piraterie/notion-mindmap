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
```

Si PowerShell refuse `npm` (« l'exécution de scripts est désactivée sur ce système »),
utiliser `npm.cmd` à la place : `npm.cmd run dev`.

Au premier lancement, l'écran **Réglages** demande le token d'une connexion Notion
(notion.so/profile/integrations → New connection → API token). Il est stocké chiffré
(`safeStorage`) dans `%APPDATA%\notion-mindmap\settings.json`.

Test d'intégration contre le vrai Notion (ignoré sans token) :

```powershell
$env:NOTION_TOKEN = '<token>'; npm test
```

## Structure

- `src/main` — processus principal : réglages chiffrés, client API Notion (débit limité), IPC.
- `src/preload` — pont `window.api` exposé à l'interface.
- `src/renderer` — interface React.
- `src/shared` — types, canaux IPC et utilitaires communs.
- `spikes/` — prototypes jetables de l'étape 0.
