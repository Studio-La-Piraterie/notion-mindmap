# Roadmap — Mindmap ↔ Notion

Suivi côté utilisateur : ce qui est fait, en cours et à venir. Mis à jour à chaque changement.
Le détail technique de chaque étape est dans [PLAN.md](PLAN.md).

## En cours

### Étape 9 — Fiches de nœuds et propriétés (à valider)
Chaque nœud « page » s'affiche comme une carte de galerie Notion :
- la **première image** de la page en haut (comme l'aperçu « contenu de la page » d'une galerie) ;
- l'icône et le titre ;
- **Description** (texte) et **Tags** (multi-sélection, pastilles de couleur) : propriétés obligatoires, créées dans la base « Nœuds » ;
- des **propriétés personnalisées**, ajoutées depuis l'app avec une interface comme celle de Notion (nom + type), enregistrées dans la base « Nœuds » et visibles sur le canva. Les propriétés ajoutées directement dans Notion ne s'affichent pas sur le canva.

## À venir

- **Finitions** : messages d'erreur, mode hors ligne, raccourcis clavier.
- Message plus clair quand une page n'est pas partagée avec la connexion Notion (comment la partager).

## Hors V1

- Mise en page automatique.
- Temps réel via webhooks (nécessite un serveur).
- Version Mac.

## Versions publiées

Les apps installées se mettent à jour toutes seules à partir de la 0.7.0.

### 0.9.0 — 3 décembre 2026
- **Nouvelle mindmap depuis l'app** : nom + endroit ; page 🧠 avec le lien « Ouvrir dans Mindmap », la base « Nœuds » et un premier nœud.
  - Endroit : arbre de la page racine (déplié comme la barre latérale de Notion) ou recherche ; dans une base = nouvelle ligne ; ou « directement dans cette page ».
- **Lien « Ouvrir dans Mindmap »** dans Notion (app lancée) ; option Réglages → Démarrage : lancement avec Windows, zone de notification.
- **Raccourcis** vers des pages Notion existantes ou des liens web (« + Raccourci » ou R).
- Correctif : un nœud supprimé ne réapparaît plus quelques secondes après.

### 0.7.0 — 2 décembre 2026 (première version publiée)
- Travail à plusieurs : changements des autres visibles en ~5 s, flèches qui ne s'écrasent plus entre utilisateurs.
- Mise à jour automatique (bouton « Redémarrer »).
- Navigation façon Miro (clic droit / molette pour déplacer, glisser pour sélectionner) ; Ctrl+Z / Ctrl+Y.
- Personnalisation : formes, couleurs, tailles, post-its, texte libre, style et texte des flèches.
- Panneau Notion intégré (double-clic sur un nœud).
- Canva : créer, renommer, déplacer, relier, supprimer (corbeille Notion).
