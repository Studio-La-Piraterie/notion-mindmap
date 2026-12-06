// Aide « Raccourcis » en bas du canva : le bouton reste à la même place, la fiche s'ouvre au-dessus.
import { Fragment, useState, type ReactNode } from 'react';

const K = ({ children }: { children: ReactNode }) => <kbd>{children}</kbd>;
const plus = (...keys: string[]) => keys.map((k, i) => <Fragment key={k}>{i > 0 && '+'}<K>{k}</K></Fragment>);

type Item = [keys: ReactNode, action: ReactNode];
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Créer',
    items: [
      ['Double-clic sur le fond', 'Nouveau nœud'],
      [<K key="k">Tab</K>, 'Enfant du nœud sélectionné (aussi pendant la saisie du nom)'],
      [<K key="k">N</K>, 'Post-it, sous la souris'],
      [<K key="k">T</K>, 'Texte libre, sous la souris'],
      [<K key="k">R</K>, 'Raccourci vers une page Notion ou un lien'],
      [<K key="k">F</K>, 'Cadre (autour des nœuds sélectionnés s’il y en a)'],
      ['Point bleu (sur chaque côté) → un nœud', 'Flèche entre deux nœuds (autant qu’on veut, dans les deux sens)'],
      [plus('Ctrl', 'D'), 'Dupliquer la sélection (à droite)'],
      [<Fragment key="k"><K>Alt</K> + glisser</Fragment>, 'Poser une copie là où on lâche'],
      [<Fragment key="k">{plus('Ctrl', 'C')} · {plus('Ctrl', 'X')} · {plus('Ctrl', 'V')}</Fragment>, 'Copier · couper · coller (sous la souris, aussi dans une autre mindmap)'],
    ],
  },
  {
    title: 'Modifier',
    items: [
      [<Fragment key="k"><K>F2</K> ou <K>Entrée</K></Fragment>, 'Renommer'],
      [<K key="k">P</K>, 'Propriétés : description, tags…'],
      ['Coins et bords', 'Redimensionner le nœud ou le cadre sélectionné'],
      ['Glisser le titre d’un cadre', 'Le déplacer avec tout ce qu’il contient'],
      ['Double-clic sur une flèche', 'Texte de la flèche'],
      [<K key="k">Suppr</K>, 'Supprimer (nœuds → corbeille Notion)'],
      [<Fragment key="k">{plus('Ctrl', 'Z')} · {plus('Ctrl', 'Y')}</Fragment>, 'Annuler · rétablir'],
      [<K key="k">Échap</K>, 'Pendant une saisie : l’annuler'],
    ],
  },
  {
    title: 'Sélectionner',
    items: [
      ['Clic', 'Sélectionner (barre de style au-dessus)'],
      [<Fragment key="k"><K>Ctrl</K> + clic</Fragment>, 'Ajouter à la sélection'],
      ['Glisser sur le fond', 'Sélectionner une zone'],
      [plus('Ctrl', 'A'), 'Tout sélectionner'],
      [<K key="k">Échap</K>, 'Tout désélectionner'],
    ],
  },
  {
    title: 'Naviguer',
    items: [
      ['Clic droit ou molette + glisser', 'Déplacer la vue'],
      ['Molette', 'Zoom'],
      ['Double-clic sur un nœud', 'Ouvrir sa page dans le panneau (panneau ouvert : un clic)'],
      [<K key="k">Échap</K>, 'Fermer le panneau'],
      ['Clic sur une pastille', 'Aller au nœud de cette personne'],
    ],
  },
];

export function ShortcutsHelp() {
  const [open, setOpen] = useState(false);
  return (
    <div className="shortcuts">
      {open && (
        <div className="shortcuts-card nowheel" role="dialog" aria-label="Raccourcis">
          {GROUPS.map((g) => (
            <section key={g.title}>
              <h3>{g.title}</h3>
              <dl>
                {g.items.map(([keys, action], i) => (
                  <Fragment key={i}>
                    <dt>{keys}</dt>
                    <dd>{action}</dd>
                  </Fragment>
                ))}
              </dl>
            </section>
          ))}
        </div>
      )}
      <button type="button" className={`shortcuts-toggle${open ? ' open' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {open ? '✕ Fermer les raccourcis' : '⌨ Raccourcis'}
      </button>
    </div>
  );
}
