# Étape 0 — résultats des spikes (2 décembre 2026)

Environnement : Windows 11, Node 26.14 LTS, Electron 45.6 (Chromium 156), TypeScript 7, `@notionhq/client` 5.34 (API Notion `2025-09-03`), Firefox comme navigateur par défaut.

| Hypothèse | Verdict |
|---|---|
| 1. Le vrai Notion dans un panneau Electron, session persistante | ✅ Marche (connexion e-mail ; Google non testé) |
| 2. Lien `mindmap://` cliquable depuis Notion | ❌ Impossible — ✅ contournement `http://localhost` (app lancée) |
| 3. L'API crée la base avec relation vers elle-même | ✅ Marche, avec le nouveau modèle « data sources » |

## 1. Notion dans un `WebContentsView` (`spikes/peek`)

**Marche**
- `WebContentsView` + `partition: 'persist:notion'` charge l'éditeur Notion complet, connexion par e-mail OK.
- La session survit au redémarrage (relance propre et arrêt brutal), à condition d'appeler `session.cookies.flushStore()` (fait à chaque navigation, toutes les 10 s et à la fermeture).
- Une URL de page s'ouvre directement dans l'éditeur, modifiable. Les anciens liens `https://www.notion.so/<id>` redirigent vers `https://app.notion.com/p/<id>`.
- Aucun bandeau « Ouvrir dans l'app » vu ; aucune redirection `notion://` interceptée.
- User-agent nettoyé (sans `Electron/…`) : pas de problème rencontré.

**Points d'attention**
- **Nouveau domaine** : l'app web est sur `app.notion.com` (URLs `app.notion.com/p/<espace>/<Titre>-<id>`). `www.notion.so` et `www.notion.com` sans chemin mènent au **site vitrine**, pas à l'espace de travail. L'accueil du panneau doit être `https://app.notion.com`, et les URL doivent être construites comme `https://app.notion.com/p/<id>`.
- Le cookie de session est `token_v2` sur `.app.notion.com` ; Notion le renouvelle à chaque chargement.
- Relancer l'app à la seconde où l'ancienne est tuée peut donner une session vide (fichier de cookies encore verrouillé par un sous-processus). Pas de perte de données ; l'instance unique de la vraie app évite ce cas.
- **Connexion Google non testée** (l'utilisateur se connecte par e-mail). Le spike laisse passer les popups `accounts.google.com` dans une fenêtre de la même session si besoin.
- Un lien externe cliqué dans le panneau part dans le navigateur par défaut (`shell.openExternal`). Les liens vers l'app elle-même (voir §2) devront être interceptés dans le panneau plutôt qu'envoyés au navigateur.

## 2. Ouvrir l'app depuis Notion (`spikes/protocol`)

**Ce qui marche côté Windows**
- `app.setAsDefaultProtocolClient('mindmap', …)` + `requestSingleInstanceLock` : `mindmap://open/<id>` lancé par le shell est reçu à froid (argv) et à chaud (`second-instance`), et la fenêtre passe au premier plan.

**Ce qui ne marche pas**
- **L'API refuse** un lien `mindmap://…` dans un bloc (`validation_error: Invalid URL for link`).
- **L'interface Notion modifie** un lien `mindmap://open/test` collé avec Ctrl+K.
- **Firefox ne transmet pas** `mindmap://` à l'app, ni par redirection JavaScript ni par clic sur un lien (pas de demande « Ouvrir avec… », rien reçu). Donc une page de redirection hébergée (http → `mindmap://`) ne marche pas non plus avec le navigateur de l'utilisateur.

**Contournement validé : `http://localhost:47615/open/<id>`**
- Accepté par l'API Notion et cliquable dans la page.
- Testé depuis l'app Notion de bureau et depuis Notion dans Firefox : l'app reçoit l'ID et sa fenêtre passe au premier plan à chaque fois.
- Le clic ouvre un onglet Firefox qui se referme seul en ~1 s (inévitable avec un lien `http`).
- **Limite : ne marche que si l'app est lancée** (sinon Firefox affiche « connexion impossible »).

## 3. API Notion (`spikes/api`)

**Marche (6,4 s pour tout le scénario, ~20 requêtes)**
- Page conteneur créée sous une page racine partagée avec la connexion.
- Base inline « Nœuds » avec Nom (titre), Type (select Page/Raccourci), Cible (URL), X/Y (nombre), Couleur (select).
- Relation **Liens** vers la même base en `single_property` : OK, pas de propriété inverse créée.
- 4 nœuds créés, relations posées à la création et modifiées ensuite ; relecture correcte.
- Corbeille (`in_trash: true`) : le nœud disparaît des requêtes **et** des relations qui le visaient ; après restauration (`in_trash: false`), il réapparaît avec ses relations. Supprimer = mettre à la corbeille est donc sûr et réversible.

**Points d'attention**
- Notion parle maintenant de **« connexions »** (notion.so/profile/integrations → New connection → API token), plus d'« intégrations ». Le token peut avoir une **date d'expiration** au choix.
- API `2025-09-03` : une base contient des **data sources**. Les propriétés se modifient via `dataSources.update`, les nœuds se créent avec `parent: { data_source_id }`, la lecture se fait via `dataSources.query`. La relation se déclare avec `data_source_id`. Il faut donc mémoriser le `data_source_id` de chaque mindmap (en plus de l'ID de la base).
- La relation réflexive a besoin du `data_source_id` de la base, qui n'existe qu'après sa création : il faut créer la base, puis ajouter Liens dans un second appel.
- Non testé, connu de la doc : les relations renvoyées dans un objet page sont tronquées à 25 éléments (`has_more`) ; au-delà, il faut `pages.properties.retrieve`. Rare pour une mindmap, mais à gérer.

## Impacts sur le plan

1. **Ouverture depuis Notion** : le lien de la page conteneur est `http://localhost:47615/open/<id>`, servi par l'app (127.0.0.1 uniquement, ID validé). Le protocole `mindmap://` n'apporte rien en V1 → retiré. Pour que le lien marche app fermée : option « Lancer au démarrage de Windows, réduite dans la zone de notification » (`setLoginItemSettings`), à décider à l'étape 6/7.
2. **Domaine** : accueil du panneau `app.notion.com`, URL de page `app.notion.com/p/<id>`.
3. **Session** : `flushStore()` régulier ; liens `localhost:47615` interceptés dans le panneau.
4. **API** : modèle data sources (`data_source_id` stocké par mindmap), base puis relation en deux appels, gestion `has_more` sur les relations.
5. **Réglages** : vocabulaire « connexion » ; gérer un token expiré/révoqué (erreur `unauthorized` → retour à l'écran Réglages).

## Nettoyage

- Pages de test créées dans Notion sous « Mindmap » : « Mindmap — spike 02/12/2026 13:46:48 » (à supprimer à la main si besoin).
- Désenregistrer `mindmap://` : `npm run protocol:unregister` dans `spikes/`.
- Données des spikes : `%APPDATA%\notion-mindmap-spike-peek` et `%APPDATA%\notion-mindmap-spike-protocol`.
- `spikes/.env` (gitignoré) contient le token : à supprimer quand on n'en a plus besoin.
