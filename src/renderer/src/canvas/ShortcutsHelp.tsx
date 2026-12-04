// Aide « Raccourcis » en bas du canva : le bouton reste à la même place, la fiche s'ouvre au-dessus.
import { Fragment, useEffect, useState, type ReactNode } from 'react';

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
      ['Point bleu → un nœud', 'Flèche entre deux nœuds'],
    ],
  },
  {
    title: 'Modifier',
    items: [
      [<Fragment key="k"><K>F2</K> ou <K>Entrée</K></Fragment>, 'Renommer'],
      [<K key="k">P</K>, 'Propriétés : description, tags…'],
      ['Coins et bords', 'Redimensionner le nœud sélectionné'],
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

const STORAGE_KEY = 'mindmap.shortcutsOpen';

export function ShortcutsHelp() {
  const [open, setOpen] = useState(() => localStorage.getItem(STORAGE_KEY) === '1');
  useEffect(() => localStorage.setItem(STORAGE_KEY, open ? '1' : '0'), [open]);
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
