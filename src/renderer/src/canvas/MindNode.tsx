import { createContext, useContext, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Handle, NodeResizer, Position, useConnection, type NodeProps, type ResizeParams } from '@xyflow/react';
import { DEFAULT_FONT_SIZE, DEFAULT_TEXT_FONT_SIZE, type NodeShape } from '@shared/styles';
import type { MindFlowNode } from './flow';
import { DEFAULT_STICKY, PALETTE } from './palette';
import type { MindmapSchema } from '@shared/props';
import { cardView, chipBackground, hasCardContent, isCardNode, type CardView } from './card';
import { personColor, plainId, PresenceContext } from './Presence';

/** Actions de l'éditeur accessibles depuis un nœud (saisie du nom, redimensionnement). */
export type NodeEditor = {
  /** Valide le nom saisi (création ou renommage) ; `next: 'child'` enchaîne sur un nouvel enfant (Tab). */
  commitName(id: string, name: string, next?: 'child'): void;
  /** Abandonne la saisie (un nœud jamais créé disparaît). */
  cancelEdit(id: string): void;
  resizeStart(): void;
  resizeEnd(id: string, box: ResizeParams): void;
  /** Options de Tags et propriétés de l'app (fiches). */
  schema?: MindmapSchema;
};
export const NodeEditorContext = createContext<NodeEditor | null>(null);

const LINK_TITLE = 'Tirer pour relier à un autre nœud';

/** Formes dessinées en SVG (les autres le sont en CSS) : points en % de la boîte. */
export const POLYGONS: Partial<Record<NodeShape, [number, number][]>> = {
  diamond: [[50, 0], [100, 50], [50, 100], [0, 50]],
  hexagon: [[22, 0], [78, 0], [100, 50], [78, 100], [22, 100], [0, 50]],
};

export function MindNode({ data, selected }: NodeProps<MindFlowNode>) {
  const editor = useContext(NodeEditorContext);
  // Nœud sélectionné par quelqu'un d'autre : contour à sa couleur et son nom.
  const viewers = useContext(PresenceContext).get(plainId(data.node.id));
  const connecting = useConnection((c) => c.inProgress);
  // Pendant qu'on redimensionne un nœud en taille automatique, il suit déjà la taille de la boîte (sinon seules les flèches bougent).
  const [resizing, setResizing] = useState(false);
  const n = data.node;
  const text = n.kind === 'text';
  const shape: NodeShape = text ? 'rectangle' : (n.shape ?? 'rounded');
  const shortcut = n.kind === 'shortcut';
  const polygon = POLYGONS[shape];
  const swatch = n.color ? PALETTE[n.color] : null;
  // Fiche (comme une carte de galerie Notion) : seulement si quelque chose est rempli.
  const view = isCardNode(n) && !data.editing ? cardView(n, editor?.schema) : null;
  const card = view && hasCardContent(view) ? view : null;

  const style: CSSProperties & Record<string, string | number> = {
    fontSize: n.fontSize ?? (text ? DEFAULT_TEXT_FONT_SIZE : DEFAULT_FONT_SIZE),
  };
  if (text) {
    if (swatch) style.color = swatch.text;
  } else if (shape === 'sticky') {
    style['--node-bg'] = swatch ? swatch.sticky : DEFAULT_STICKY;
  } else if (swatch) {
    style['--node-bg'] = swatch.bg;
    style['--node-border'] = swatch.stroke;
  }

  const classes = [
    'mind-node',
    `shape-${shape}`,
    text && 'text-node',
    polygon && 'polygon',
    card && 'card-node',
    // Taille fixée par l'utilisateur (la largeur que React Flow passe au composant est aussi celle mesurée).
    ((n.width && n.height) || resizing) && 'sized',
    shortcut && 'shortcut',
    selected && 'selected',
    data.pending && 'pending',
    data.open && 'open',
    connecting && 'connecting',
    viewers && 'viewed',
  ];
  if (viewers) style['--viewer'] = personColor(viewers[0]);
  const content = (
    <div className="mind-content">
      {n.icon && !text && <span className="mind-icon">{n.icon}</span>}
      {data.editing && editor ? (
        <NameInput initial={n.name} text={text} onCommit={(v, next) => editor.commitName(n.id, v, next)} onCancel={() => editor.cancelEdit(n.id)} />
      ) : (
        <span className="mind-name">{n.name || <i className="muted">{text ? 'Texte' : 'Sans titre'}</i>}</span>
      )}
      {shortcut && <span className="mind-shortcut">↗</span>}
    </div>
  );
  return (
    <div className={classes.filter(Boolean).join(' ')} style={style} title={data.editing ? undefined : shortcut && n.target ? `Raccourci vers ${n.target}` : n.name}>
      <NodeResizer
        isVisible={!!selected && !data.pending && !data.editing}
        minWidth={text ? 30 : 60}
        minHeight={text ? 20 : 32}
        lineClassName="mind-resize-line"
        handleClassName="mind-resize-handle"
        onResizeStart={() => editor?.resizeStart()}
        // Dès que la boîte a une taille (au premier mouvement, pas à l'appui : le nœud sauterait).
        onResize={() => setResizing(true)}
        onResizeEnd={(_, box) => {
          setResizing(false);
          editor?.resizeEnd(n.id, box);
        }}
      />
      {polygon && (
        <svg className="mind-shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polygon points={polygon.map((p) => p.join(',')).join(' ')} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {viewers && (
        <span className="viewer-tag" style={{ background: personColor(viewers[0]) }}>
          {viewers.map((v) => v.name).join(', ')}
        </span>
      )}
      {/* Cible : tout le nœud, actif seulement pendant qu'on tire une flèche. Source : un point au milieu de chaque côté
          (les flèches partent du bord le plus proche de la cible, quel que soit le point tiré). */}
      <Handle type="target" position={Position.Left} className="drop-handle" isConnectableStart={false} />
      <Handle type="source" position={Position.Right} className="link-handle" title={LINK_TITLE} />
      <Handle type="source" position={Position.Top} id="top" className="link-handle" title={LINK_TITLE} />
      <Handle type="source" position={Position.Bottom} id="bottom" className="link-handle" title={LINK_TITLE} />
      <Handle type="source" position={Position.Left} id="left" className="link-handle" title={LINK_TITLE} />
      {card ? (
        // Fiche : une boîte qui remplit le nœud ; l'image prend la place que le texte laisse (rognée, ou réduite si besoin).
        <div className="card-box">
          {card.image && <img className="card-image" src={card.image} alt="" draggable={false} />}
          {content}
          <CardDetails view={card} />
        </div>
      ) : (
        content
      )}
    </div>
  );
}

function CardDetails({ view }: { view: CardView }) {
  if (!view.description && !view.chips.length && !view.fields.length) return null;
  return (
    <div className="card-details">
      {view.description && <div className="card-desc">{view.description}</div>}
      {view.chips.length > 0 && (
        <div className="card-chips">
          {view.chips.map((c, i) => (
            <span key={i} className="chip" style={{ background: chipBackground(c.color) }}>
              <span className="chip-label">{c.label}</span>
            </span>
          ))}
        </div>
      )}
      {view.fields.map((f) => (
        <div key={f.label} className="card-field">
          <span className="card-field-label">{f.label}</span> <span className="card-field-value">{f.text}</span>
        </div>
      ))}
    </div>
  );
}

/** `text` : pas d'enfant avec Tab (texte libre, cadre) ; `label` : texte d'aide (sinon selon `text`). */
type NameInputProps = { initial: string; text: boolean; label?: string; onCommit: (v: string, next?: 'child') => void; onCancel: () => void };

export function NameInput({ initial, text, label, onCommit, onCancel }: NameInputProps) {
  const hint = label ?? (text ? 'Texte' : 'Nom du nœud');
  const done = useRef(false);
  const ref = useRef<HTMLInputElement>(null);
  // React Flow garde un nouveau nœud invisible tant qu'il n'est pas mesuré : autoFocus échoue, on réessaie
  // (minuteur plutôt qu'images : celles-ci s'arrêtent quand la fenêtre est cachée par une autre).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let tries = 0;
    const focus = () => {
      const el = ref.current;
      if (!el || document.activeElement === el) return;
      el.focus();
      el.select();
      if (document.activeElement !== el && ++tries < 100) timer = setTimeout(focus, 15);
    };
    focus();
    return () => clearTimeout(timer);
  }, []);
  const finish = (f: () => void) => {
    if (done.current) return;
    done.current = true;
    f();
  };
  return (
    <input
      ref={ref}
      className="mind-input nodrag nopan"
      defaultValue={initial}
      placeholder={hint}
      aria-label={hint}
      maxLength={2000}
      onKeyDown={(e) => {
        e.stopPropagation();
        const value = e.currentTarget.value;
        if (e.key === 'Enter') finish(() => onCommit(value));
        else if (e.key === 'Tab') {
          e.preventDefault();
          finish(() => onCommit(value, text ? undefined : 'child'));
        } else if (e.key === 'Escape') finish(onCancel);
      }}
      onBlur={(e) => finish(() => onCommit(e.currentTarget.value))}
    />
  );
}
