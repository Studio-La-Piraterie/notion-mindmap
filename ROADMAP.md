# Roadmap — Mindmap ↔ Notion

Suivi côté utilisateur : ce qui est fait, en cours et à venir. Mis à jour à chaque changement.
Le détail technique de chaque étape est dans [PLAN.md](PLAN.md).

## En cours

Rien pour l'instant.

## À venir

- Suite des finitions selon les retours.

## Hors V1

- Mise en page automatique.
- Curseurs des autres en direct, et changements en temps réel (nécessite un service temps réel ou un serveur).
- Version Mac.

## Versions publiées

Les apps installées se mettent à jour toutes seules à partir de la 0.7.0.

### 0.16.0 — 10 décembre 2026 — Inbox des commentaires
- **Inbox** des commentaires, comme dans Notion : bouton « Inbox » dans la barre de la mindmap (avec le nombre de discussions non lues), panneau à gauche avec les commentaires des pages de la mindmap ; un clic ouvre la page et va au nœud. Demande que la connexion Notion puisse lire les commentaires.
  - Réglages : « Ton compte Notion », pour que tes propres commentaires ne comptent pas comme non lus et que les mentions soient signalées.
- Le bouton « + Nœud » s'appelle maintenant « + Page ».

### 0.15.2 — 6 décembre 2026 — Redimensionnement des nœuds
- Correction : la première fois qu'on redimensionne un nœud en taille automatique, il suit la souris (seules les flèches bougeaient jusqu'au lâcher).

### 0.15.1 — 6 décembre 2026 — Flèches : quatre points, accroche sur les fiches
- Un point de flèche au milieu de chaque côté du nœud (haut, bas, gauche, droite), plus seulement à droite ; lâcher une flèche sur un de ces points relie aussi.
- Correction : une flèche lâchée sur le titre ou la description d'une fiche s'accroche (depuis la 0.15.0, il fallait viser le centre du nœud).

### 0.15.0 — 5 décembre 2026 — Dupliquer, copier-coller
- **Dupliquer** : **Ctrl+D** pose une copie de la sélection juste à droite ; **Alt + glisser** pose une copie là où on lâche (l'original reste en place).
- **Copier-coller** : **Ctrl+C**, **Ctrl+X** (couper), **Ctrl+V** colle sous la souris, aussi dans une autre mindmap. Un texte copié ailleurs devient un texte libre.
  - Les copies reprennent le nom, le type, le style, la description, les tags, les propriétés et les flèches entre nœuds copiés ; un cadre copié emporte ce qu'il contient. Le contenu des pages Notion n'est pas copié. Ctrl+Z annule.
- **Plusieurs flèches depuis ou vers un nœud** : elles se superposaient (une flèche retour, ou une flèche qui passe derrière un autre nœud, était cachée sous une autre). Maintenant l'aller et le retour sont courbés de part et d'autre, et une flèche contourne les nœuds sur son chemin.
- **Description des fiches** : elle se replie à la largeur du nœud ; un nœud redimensionné affiche tout ce qui tient dans sa taille. En taille automatique, 6 lignes au plus (au lieu de 3).

### 0.14.0 — 5 décembre 2026 — Cadres
- **Cadres** (comme dans Miro) : bouton **+ Cadre** ou touche **F**. Avec des nœuds sélectionnés, le cadre les entoure ; sinon il est posé sous la souris.
  - Un titre (double-clic pour le changer) et une couleur ; taille réglable aux coins.
  - **Glisser le titre** déplace le cadre et tout ce qu'il contient (les nœuds dont le centre est dans le cadre, et les cadres posés dedans). Ctrl+Z annule.
  - L'intérieur reste le fond du canva : double-clic pour y créer un nœud, glisser pour sélectionner. Une sélection par zone ne prend un cadre que s'il y est entièrement.
  - Supprimer un cadre ne supprime pas ce qu'il contient.
- **Supprimer une mindmap** depuis « Mes mindmaps » (bouton **Supprimer**, après confirmation) : elle part à la corbeille Notion avec ses nœuds, récupérable depuis la corbeille. Si la mindmap avait été ajoutée dans une page qui contient autre chose, seuls le lien « Ouvrir dans Mindmap » et la base « Nœuds » sont retirés : la page est gardée.

### 0.13.0 — 4 décembre 2026 — Modifications en même temps
- **Modifications en même temps** : juste avant d'écrire, l'app relit le nœud dans Notion.
  - Tags (et multi-sélections) : seuls tes ajouts et retraits sont appliqués, ceux des autres sont gardés.
  - Nom, description, texte, nombre, date, sélection… : si quelqu'un l'avait changé entre-temps, ta version est enregistrée et un message jaune prévient (avec sa version, et son nom s'il avait ce nœud sélectionné) ; **Ctrl+Z** remet sa version.
- Aide **Raccourcis** plus lisible : rangée par thème (Créer, Modifier, Sélectionner, Naviguer), touches à gauche, action à droite ; le bouton pour la fermer est au même endroit que pour l'ouvrir.

### 0.12.0 — 4 décembre 2026 — Qui est connecté
- Pastilles des personnes qui ont la même mindmap ouverte, en haut à droite du canva (initiales, à leur couleur). Survol : nom et nœud sélectionné ; clic : la vue va sur ce nœud.
- Le nœud sélectionné par quelqu'un d'autre est entouré à sa couleur, avec son nom.
- Réglages → **Toi** : ton nom et ta couleur (par défaut : le nom du compte Windows et une couleur au hasard).
- Mis à jour toutes les 15 à 30 s via une base Notion « Mindmap · Qui est connecté » que l'app crée dans la page racine (ne pas la modifier).
- Le menu **Propriétés** s'ouvre maintenant sous son bouton, comme un menu déroulant ; il se ferme au clic ailleurs ou avec Échap.
- Retirer la page racine dans les Réglages demande confirmation (comme supprimer le token).

### 0.11.0 — 4 décembre 2026 — Finitions
- La question « Mettre … à la corbeille Notion ? » ne s'affiche plus que pour les nœuds Page : post-its, textes et raccourcis se suppriment directement (Ctrl+Z pour annuler).
- Page introuvable ou pas partagée avec la connexion : le message explique comment la partager (••• → Connexions).
- **Hors ligne** : les modifications attendent le retour du réseau (ou de Notion) et partent toutes seules ; badge « Hors ligne · N modifications en attente ».
- Fermer l'app avec des modifications pas encore écrites demande « Attendre » ou « Quitter quand même ».
- Raccourcis : **Ctrl+A** tout sélectionner, **Échap** tout désélectionner.
- Messages d'erreur plus clairs : page mise à la corbeille par quelqu'un d'autre, conflit avec une autre modification (réessayée toute seule), erreur interne ou réponse inattendue de Notion.
- Correctif : après F2, le nom tapé tout de suite va bien dans le champ, même si la fenêtre vient de revenir au premier plan.

### 0.10.0 — 3 décembre 2026 — Fiches de nœuds et propriétés
- Les nœuds « page » (formes Arrondi et Rectangle) s'affichent comme une **carte de galerie Notion** : première image de la page (couverture, sinon première image du contenu), icône et titre, **Description**, pastilles des **Tags** et des sélections / statuts, puis les autres valeurs. Ce qui est vide ne prend pas de place ; un nœud sans rien de rempli reste comme avant.
- Panneau **Propriétés** (touche **P** ou bouton ☰ de la barre de style) : modifier Description, Tags et les propriétés ajoutées depuis l'app ; options cherchées et créées comme dans Notion.
- **Ajouter une propriété** depuis l'app : Texte, Nombre, Case à cocher, Sélection, Multi-sélection, Statut, Date, URL. Enregistrée dans la base « Nœuds » de Notion ; menu ⋯ pour la masquer sur le canva, la renommer ou la supprimer. Les propriétés ajoutées directement dans Notion ne s'affichent pas sur le canva et l'app n'y touche jamais.
- Les valeurs modifiées s'annulent avec Ctrl+Z.
- Fiche redimensionnée : tout reste dans le nœud ; l'image prend la place que le texte laisse (rognée si les proportions changent, réduite si le texte manque de place).
- Image affichée en ~2 s quand on quitte la page dans le panneau Notion (sinon relue au plus toutes les 15 s quand la page change).
- Correctif : les nœuds ne dépassent plus leur largeur maximale (240 px) avec un long titre.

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
