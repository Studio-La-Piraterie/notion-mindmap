# Plan — app Mindmap ↔ Notion

Suivi des versions et de ce qui arrive : [ROADMAP.md](ROADMAP.md).

## Objectif V1
App Windows (Electron) qui affiche des mindmaps sur un canva infini, où chaque nœud est une page Notion (ou un raccourci vers une page existante). Les pages s'ouvrent dans un panneau latéral avec le vrai éditeur Notion. Tout reste visible et éditable dans Notion sous forme de base de données.

## 1. Modèle de données dans Notion

Une mindmap = une page « conteneur » :

```
📄 Mindmap — Projet X
   🔗 Ouvrir dans Mindmap   → http://localhost:47615/open/<id>
   🗃️ Nœuds (base inline)
```

Notion refuse les liens `mindmap://` (API et interface) : le lien pointe vers le petit serveur local de l'app (voir `spikes/RESULTS.md`).

Base « Nœuds » (API `2025-09-03` : une base contient une *data source* ; on mémorise son `data_source_id`) :

| Propriété | Type | Rôle |
|---|---|---|
| Nom | Titre | Texte du nœud |
| Type | Select | `Page` / `Raccourci` / `Texte` / `Cadre` |
| Cible | URL | Pour un raccourci : la page existante visée |
| Liens | Relation (vers la même base, `single_property`) | Les flèches (nœud → enfants) ; ajoutée après la création de la base |
| X, Y | Nombre | Position sur le canva |
| Couleur | Select | Couleur du nœud (texte libre : couleur du texte) |
| Forme | Select | Arrondi (défaut), Rectangle, Pastille, Ellipse, Losange, Hexagone, Post-it |
| Largeur, Hauteur | Nombre | Taille fixée sur le canva (vide = taille automatique) |
| Taille du texte | Nombre | En px (vide = défaut) |
| Style des liens | Texte | JSON des styles des flèches sortantes, par ID du nœud visé : couleur, trait, sens, pointe, texte |
| Description | Texte | Fiche du nœud (sous le titre) |
| Tags | Multi-sélection | Fiche du nœud (pastilles de couleur) |
| *Propriétés de l'app* | Texte, Nombre, Case, Sélection, Multi-sélection, Statut, Date, URL | Ajoutées depuis l'app ; reconnues à leur description Notion « Propriété ajoutée depuis l’app Mindmap » (+ « (masquée sur le canva) ») |

- Forme, Largeur, Hauteur, Taille du texte et Style des liens sont ajoutées automatiquement à la base au premier changement de style (ainsi que les couleurs manquantes de Couleur et l'option `Texte` de Type).
- Type `Texte` = texte libre sur le canva (une page de la base, affichée sans cadre).
- Description et Tags sont ajoutées à la base avec les propriétés de style. Les autres propriétés de la base (ajoutées à la main dans Notion) ne s'affichent pas sur le canva et l'app ne les modifie ni ne les supprime jamais.

- Supprimer un nœud = mettre la page à la corbeille Notion (récupérable : le nœud et ses liens réapparaissent si on le restaure).
- Supprimer un raccourci ne supprime **jamais** la page cible.
- Masquer X/Y dans la vue de la base : l'API a maintenant un endpoint `views` (client 5.34) — à essayer à l'étape 6, sinon une fois à la main dans Notion.

## 2. Architecture

**Processus principal (Electron)**
- Client API Notion (`@notionhq/client`, data sources) avec file d'attente limitée à ~3 req/s ; relations > 25 éléments lues via `pages.properties.retrieve`.
- Cache local (JSON ou SQLite) : affichage instantané, synchro en fond.
- Instance unique + serveur local `127.0.0.1:47615` (`/open/<id>`) qui ouvre la mindmap et met la fenêtre au premier plan. Ne marche que si l'app tourne : option « lancer au démarrage de Windows, réduite dans la zone de notification ».
- Token de connexion Notion (« API token ») saisi dans un écran Réglages, stocké chiffré (`safeStorage`) ; token expiré ou révoqué → retour aux Réglages.

**Interface (React + React Flow)**
- Canva : zoom, déplacement, mini-carte, création / liens / suppression.
- Recherche dans tout le Notion pour créer un raccourci.
- Panneau « peek » : `WebContentsView` chargeant `app.notion.com/p/<id>` (accueil : `app.notion.com`, pas `notion.so` qui mène au site vitrine), session `persist:notion` avec `cookies.flushStore()` régulier ; les liens Notion restent dans le panneau, les liens `localhost:47615` sont interceptés, les autres partent dans le navigateur.
- Ouvrir une page hors de l'app = **toujours l'app de bureau Notion** (`notion://www.notion.so/<id>`), jamais le navigateur ; le navigateur ne sert qu'aux liens non Notion ou si l'app Notion n'est pas installée.

**Synchro**
- Lecture : à l'ouverture, puis toutes les 5 s quand l'app est active (15 s visible, jamais réduite), seulement les pages modifiées ; relecture complète toutes les 30 s ; à la fermeture du peek.
- Écriture des positions : à la fin du drag, regroupée.
- Conflits : liens et styles de flèches écrits par différence (relus avant écriture) ; le reste, dernière écriture gagne (étape 6).

## 3. Étapes

0. ~~**Lever les risques**~~ — fait, voir `spikes/RESULTS.md` : panneau Notion ✅, API ✅, `mindmap://` ❌ remplacé par `http://localhost`.
1. **Squelette** — Electron + Vite + React + TypeScript, écran Réglages, liste des mindmaps. *(fait : electron-vite 6, React 19 ; une mindmap = une base « Nœuds » reconnue à son schéma, trouvée par la recherche Notion)*
2. **Canva en lecture** — nœuds et flèches depuis la base, cache local. *(fait : React Flow 13, arêtes « flottantes » entre bords de nœuds, nœuds sans X/Y rangés en colonne à droite, relecture à l'ouverture / au focus / toutes les 30 s ; double-clic = ouvre la page dans l'app Notion en attendant le panneau)*
3. **Édition** — créer (= créer la page), renommer, déplacer, relier, supprimer. *(fait : double-clic sur le fond / « + Nœud » / Tab = enfant, F2 = renommer, glisser = position écrite à la fin du déplacement, point bleu → flèche, Suppr = corbeille Notion après confirmation ou retrait de flèche ; modifications appliquées tout de suite à l'écran puis écrites dans Notion une à une, dans l'ordre ; en cas d'échec, message et relecture depuis Notion)*
4. **Side peek** — ouvrir un nœud l'affiche dans le panneau de l'app Mindmap (plus dans Notion) ; rafraîchissement du nœud à la fermeture ; bouton « Ouvrir dans Notion » (app de bureau). *(fait : double-clic → panneau à droite, largeur réglable et mémorisée ; panneau ouvert, un clic sur un autre nœud change de page ; raccourci → page cible ; Échap ou ✕ ferme ; relecture de la mindmap à chaque changement de page, à la fermeture et toutes les 15 s panneau ouvert ; la session Notion du panneau est propre à l'app : se connecter une fois dans le panneau)*
5. **Personnalisation façon Miro** *(fait : barre flottante au-dessus de la sélection — forme, couleur, taille du texte, taille automatique, renommer, ouvrir, supprimer ; poignées pour redimensionner ; barre sur la flèche sélectionnée — couleur, trait plein / tirets / pointillés, sens, pointe pleine ou vide, texte ; double-clic sur une flèche = son texte ; post-it (N) et texte libre (T) ; un enfant créé avec Tab reprend la forme et la couleur de son parent ; tout est enregistré dans la base Notion)*
5 bis. **Navigation et annuler** *(fait : clic droit ou clic molette + glisser = déplacer la vue, y compris depuis un nœud ; clic gauche + glisser sur le fond = sélection (nœuds touchés) ; Ctrl+Z / Ctrl+Y (ou Ctrl+Maj+Z) et boutons ↶ ↷ : annulent création, renommage, déplacement, taille, style, flèches et suppression — une suppression annulée sort la page de la corbeille Notion ; l'historique (100 actions) est propre à la session et à la mindmap ouverte ; les annulations sont des différences, elles ne défont pas les changements faits ailleurs entre-temps)*
6. **Multi-utilisateur** *(fait : token partagé — chacun le colle dans Réglages ; relecture toutes les 5 s app active, 15 s visible, jamais réduite — seules les pages modifiées depuis la dernière lecture (filtre `last_edited_time`, 1 requête), relecture complète toutes les 30 s pour voir les suppressions ; l'écran ne se redessine que si quelque chose a changé ; liens et styles de flèches écrits par différence (le nœud est relu dans Notion juste avant) : on n'efface plus ce qu'un autre a ajouté entre-temps ; positions, noms et styles de nœud : la dernière écriture gagne, champ par champ ; mise à jour automatique via les versions publiées sur GitHub — dépôt public `Studio-La-Piraterie/notion-mindmap`, vérification au lancement et toutes les 4 h, installation à la fermeture ou bouton « Redémarrer »)*
   - Publier une version : `npm.cmd run dist`, puis créer une release GitHub `vX.Y.Z` avec `release/Mindmap-Setup-X.Y.Z.exe`, son `.blockmap` et `release/latest.yml`.
   - Budget de requêtes (token commun, ~3 req/s) : ~0,2 req/s par personne active, donc ~2 req/s pour 10 personnes actives en même temps ; Notion fait patienter au-delà (réessai automatique du client).
7. **Raccourcis** *(fait : bouton « + Raccourci » ou touche R → recherche parmi les pages visibles par la connexion (les plus récentes si rien n'est tapé, sans les nœuds de la mindmap ouverte) ; coller un lien Notion donne sa page, un lien web crée un raccourci vers ce lien ; le raccourci prend le titre et l'emoji de la page, devient l'enfant du nœud sélectionné s'il y en a un ; bord en pointillés + ↗ ; double-clic = la page visée dans le panneau (un lien web s'ouvre dans le navigateur) ; supprimer un raccourci ne touche jamais la page visée ; annuler / rétablir comme pour un nœud. Corrigé au passage : un nœud supprimé depuis l'app ne réapparaît plus quelques secondes après — la relecture rapide ignore 2 min les pages que l'app vient de mettre à la corbeille)*
8. **Nouvelle mindmap** *(fait : bouton « + Nouvelle mindmap » → nom + endroit (page racine par défaut ; champ vide = arbre de la page racine déplié à la demande comme la barre latérale de Notion — sous-pages et bases, même rangées dans des colonnes, bascules ou encadrés, lignes des bases (50 premières) — ~0,3 s à 4 s par page la première fois, puis 5 min en cache ; taper = recherche parmi les pages **et bases** partagées avec la connexion, lien collé accepté) ; dans une base, la mindmap devient une nouvelle ligne (autres propriétés à remplir dans Notion, sans le modèle par défaut de la base) ; case « Directement dans cette page » : lien et base « Nœuds » ajoutés à la fin d'une page existante (ex. une ligne de base), refusé si elle a déjà une mindmap, et en cas d'échec seuls les blocs ajoutés sont retirés ; sinon l'app crée la sous-page 🧠 au nom de la mindmap avec le lien « 🔗 Ouvrir dans Mindmap », la base inline « Nœuds » avec tous ses styles, la relation Liens, et un premier nœud au centre, puis l'ouvre (~2 s, 6 requêtes ; en cas d'échec la page part à la corbeille) ; la recherche Notion ne voit une nouvelle mindmap qu'après ~15 s : la liste la garde en attendant. Serveur local `127.0.0.1:47615`, seulement `GET /open/<id de la page>` avec un en-tête Host localhost : il ramène la fenêtre et ouvre la mindmap (lue dans le cache, sinon dans les blocs de la page) ; un tel lien cliqué dans le panneau Notion fait de même sans passer par le navigateur. Réglages → « Démarrage » : lancement au démarrage de Windows sans fenêtre + icône dans la zone de notification ; fermer la fenêtre la cache, Quitter depuis l'icône)*
9. **Fiches de nœuds** *(fait : un nœud Page de forme Arrondi ou Rectangle s'affiche comme une carte de galerie Notion dès qu'il a quelque chose à montrer — première image de la page (couverture, sinon premier bloc image en haut de la page), icône + titre, Description (3 lignes), pastilles (Tags, puis sélections / statuts des propriétés de l'app), puis les autres valeurs « Nom valeur » ; rien de rempli = nœud inchangé ; redimensionnée, tout tient dans le nœud : l'image prend la hauteur que le texte laisse (rognée, ou réduite jusqu'à disparaître) ; post-its, formes dessinées, textes et raccourcis inchangés. Panneau « Propriétés » en haut à droite du canva (touche P ou bouton de la barre de style) : modifier Description, Tags et propriétés de l'app (options cherchées / créées comme dans Notion, Entrée = première qui correspond), ajouter une propriété (nom + type : Texte, Nombre, Case à cocher, Sélection, Multi-sélection, Statut, Date, URL), la masquer sur le canva, la renommer ou la supprimer (après confirmation). Valeurs annulables (Ctrl+Z) ; ajout / renommage / suppression de propriété non annulables. Images : lues en arrière-plan une page à la fois (1 requête par page modifiée, au plus toutes les 15 s ; la couverture est lue avec les nœuds ; page quittée dans le panneau = relue tout de suite, en tête de file), téléchargées et réduites à 480 px dans le cache de l'app (les liens des fichiers Notion expirent au bout d'une heure), servies par le protocole `mindmap-img:` ; liens refusés (4xx) = pas d'image jusqu'au prochain changement ; adresses locales / privées jamais téléchargées)*
10. **Finitions** — erreurs, hors ligne, raccourcis clavier, installateur (electron-builder). *(0.11.0 : confirmation de suppression seulement pour les nœuds Page (pas les post-its, textes, raccourcis), Ctrl+Z annule ; page introuvable ou pas partagée = message qui explique comment la partager avec la connexion (••• → Connexions) ; hors ligne / Notion surchargé (réseau, 429, 502-503) : les écritures restent dans la file, réessayées après 2, 4, 8… 30 s au plus, tout de suite au retour du réseau, badge « Hors ligne · N modifications en attente » ; délai dépassé (504) non réessayé (l'écriture a pu passer) ; fermer ou quitter avec des écritures en attente demande « Attendre / Quitter quand même » ; Ctrl+A = tout sélectionner, Échap = tout désélectionner ; erreurs Notion traduites dans `main/notion/errors.ts` : conflit (409) et 429/502/503 même hors API = réessayés, 500 et 504 non (l'écriture a pu passer), page à la corbeille (validation_error « archived ») = « restaure-la depuis Notion », autre refus = message de Notion repris ; saisie du nom focalisée par minuteur (les images d'animation s'arrêtent fenêtre cachée) ; variable MINDMAP_OFFLINE_FLAG (fichier présent = réseau coupé) pour tester le hors ligne)*
11. **Qui est connecté** *(0.12.0 : base Notion « Mindmap · Qui est connecté » 👥 (Nom, Session, Mindmap, Nœud, Couleur, Vu = heure en ms), trouvée par la recherche (la plus ancienne si plusieurs) sinon créée dans la page racine ; une ligne par poste (identifiant `session` aléatoire dans settings.json) ; chaque app écrit sa mindmap ouverte et son nœud sélectionné toutes les 30 s et à chaque changement (au plus toutes les 4 s), « plus là » en quittant la mindmap ; lecture des lignes de la mindmap vues depuis moins de 75 s toutes les 15 s fenêtre visible (une requête) ; ~0,1 requête/s par personne en plus ; suppose les horloges des postes à l'heure. Affichage : pastilles (initiales) dans la barre du canva, clic = vue centrée sur le nœud de la personne ; contour à sa couleur + nom sur son nœud sélectionné. Réglages → Toi : nom (60 caractères) et couleur, par défaut nom du compte Windows et couleur au hasard. Sans page racine ni base existante : « 👥 ? » avec explication. Menu Propriétés déroulant sous son bouton (fermé au clic hors de la barre, à l'ouverture d'un autre menu, au changement de sélection, et par Échap avant que React Flow ne désélectionne) ; confirmation avant de retirer la page racine)*
12. **Modifications en même temps** *(0.13.0 : nom et valeurs de fiche écrits avec `base` = valeur affichée au début de la modification ; le processus principal relit la page (1 requête de plus) : multi-sélection = ajouts / retraits appliqués à la valeur actuelle (fusion, schéma relu si une option ajoutée ailleurs manque) ; autres types = la nôtre est écrite, la valeur remplacée est renvoyée (`conflicts`) si elle différait de `base` et de la nôtre ; l'interface affiche un message (nom de la personne si elle a ce nœud sélectionné, via qui est connecté) et l'étape d'historique est corrigée pour que Ctrl+Z remette sa version ; un annuler / rétablir ne modifie pas l'historique. Positions, styles, tailles : la dernière écriture gagne, sans message. Aide Raccourcis : fiche par thème au-dessus d'un bouton fixe, fermée à chaque ouverture)*
13. **Cadres et suppression de mindmap** *(0.14.0 : cadre = ligne de la base Nœuds de type « Cadre » (option ajoutée à une base existante à la première création), titre = Nom, X/Y/Largeur/Hauteur/Couleur comme un nœud, jamais de flèche ni d'enfant. Canva : type de nœud React Flow `frame`, dessiné sous les flèches et les nœuds (zIndex -2000, même sélectionné ; les grands cadres avant les petits) ; seuls le titre (poignée de glisser) et les poignées de taille prennent la souris, le reste laisse passer les clics vers le fond. Glisser un cadre : au début, les nœuds dont le centre est dans un cadre glissé (et les cadres entièrement dedans) sont notés, puis suivent le même déplacement ; tout est écrit et annulé en une seule étape. Sélection par zone : les cadres sont ignorés pendant le glisser, puis ajoutés à la fin s'ils sont entièrement dans la zone. Touche F / « + Cadre » : autour de la sélection (marge 40 px, 64 px en haut pour le titre) sinon 640 × 420 sous la souris ; titre vide = « Cadre ». Barre de style au-dessus de tous les nœuds (zIndex 3000) : couleur, renommer, supprimer. Supprimer une mindmap (« Mes mindmaps ») : la page conteneur part à la corbeille si son icône est 🧠 et qu'elle ne contient que le lien et la base ; sinon seuls ces deux blocs sont supprimés (la base va à la corbeille avec ses lignes) ; la liste ignore 5 min la mindmap supprimée (retard de la recherche Notion))*

## 4. Hors V1
- Mise en page automatique.
- Curseurs des autres en direct et temps réel (nécessite un service temps réel ou un serveur).
- Version Mac.

## Côté utilisateur
- Créer une connexion « API token » sur `notion.so/profile/integrations` et lui donner accès à une page racine.
- Saisir le token dans l'app.
- Se connecter à Notion dans le panneau au premier lancement.
