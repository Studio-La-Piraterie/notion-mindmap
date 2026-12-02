# Plan — app Mindmap ↔ Notion

## Objectif V1
App Windows (Electron) qui affiche des mindmaps sur un canva infini, où chaque nœud est une page Notion (ou un raccourci vers une page existante). Les pages s'ouvrent dans un panneau latéral avec le vrai éditeur Notion. Tout reste visible et éditable dans Notion sous forme de base de données.

## 1. Modèle de données dans Notion

Une mindmap = une page « conteneur » :

```
📄 Mindmap — Projet X
   🔗 Ouvrir dans Mindmap   → mindmap://open/<id>
   🗃️ Nœuds (base inline)
```

Base « Nœuds » :

| Propriété | Type | Rôle |
|---|---|---|
| Nom | Titre | Texte du nœud |
| Type | Select | `Page` / `Raccourci` |
| Cible | URL | Pour un raccourci : la page existante visée |
| Liens | Relation (vers la même base) | Les flèches (nœud → enfants) |
| X, Y | Nombre | Position sur le canva |
| Couleur | Select | Style du nœud |

- Supprimer un nœud = mettre la page à la corbeille Notion (récupérable).
- Supprimer un raccourci ne supprime **jamais** la page cible.
- L'API ne configure pas les vues : masquer X/Y une fois à la main dans Notion.

## 2. Architecture

**Processus principal (Electron)**
- Client API Notion (`@notionhq/client`) avec file d'attente limitée à ~3 req/s.
- Cache local (JSON ou SQLite) : affichage instantané, synchro en fond.
- Protocole `mindmap://` enregistré sous Windows + instance unique.
- Token d'intégration saisi dans un écran Réglages, stocké chiffré (`safeStorage`).

**Interface (React + React Flow)**
- Canva : zoom, déplacement, mini-carte, création / liens / suppression.
- Recherche dans tout le Notion pour créer un raccourci.
- Panneau « peek » : `WebContentsView` chargeant `notion.so/<page>`, session persistante ; les liens cliqués restent dans le panneau.

**Synchro**
- Lecture : à l'ouverture, au retour de focus, à la fermeture du peek, et toutes les ~30 s quand l'app est active.
- Écriture des positions : à la fin du drag, regroupée.
- Conflits : dernière écriture gagne (usage solo).

## 3. Étapes

0. **Lever les risques**
   1. Le vrai Notion se charge dans un panneau Electron et la connexion marche (y compris Google).
   2. Notion accepte un lien `mindmap://…` cliquable (sinon : page de redirection ou `http://localhost` servi par l'app).
   3. L'API crée la base avec la relation vers elle-même.
1. **Squelette** — Electron + Vite + React + TypeScript, écran Réglages, liste des mindmaps.
2. **Canva en lecture** — nœuds et flèches depuis la base, cache local.
3. **Édition** — créer (= créer la page), renommer, déplacer, relier, supprimer.
4. **Side peek** — double-clic → panneau ; rafraîchissement du nœud à la fermeture ; bouton « Ouvrir dans Notion ».
5. **Raccourcis** — recherche, nœud raccourci au style distinct, ouverture de la cible.
6. **Nouvelle mindmap** — création depuis l'app (page + base + lien), ouverture via `mindmap://`.
7. **Finitions** — erreurs, hors ligne, raccourcis clavier, installateur (electron-builder).

## 4. Hors V1
- Étiquettes sur les flèches, mise en page automatique.
- Aperçu du contenu / image dans les nœuds.
- Temps réel via webhooks (nécessite un serveur).
- Version Mac.

## Côté utilisateur
- Créer l'intégration sur `notion.so/my-integrations` et la partager avec une page racine.
- Saisir le token dans l'app.
- Se connecter à Notion dans le panneau au premier lancement.
