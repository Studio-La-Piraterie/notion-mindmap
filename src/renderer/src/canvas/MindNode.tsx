import { createContext, useContext, useEffect, useRef } from 'react';
import { Handle, Position, useConnection, type NodeProps } from '@xyflow/react';
import type { MindFlowNode } from './flow';

// Couleurs des options de select Notion (thème clair).
const COLORS: Record<string, { bg: string; border: string }> = {
  gray: { bg: '#f1f1ef', border: '#9b9a97' },
  brown: { bg: '#f4eeee', border: '#937264' },
  orange: { bg: '#fbecdd', border: '#d9730d' },
  yellow: { bg: '#fbf3db', border: '#dfab01' },
  green: { bg: '#edf3ec', border: '#0f7b6c' },
  blue: { bg: '#e7f3f8', border: '#0b6e99' },
  purple: { bg: '#f6f3f9', border: '#6940a5' },
  pink: { bg: '#faf1f5', border: '#ad1a72' },
  red: { bg: '#fdebec', border: '#e03e3e' },
};

/** Actions de l'éditeur accessibles depuis un nœud (saisie du nom). */
export type NodeEditor = {
  /** Valide le nom saisi (création ou renommage) ; `next: 'child'` enchaîne sur un nouvel enfant (Tab). */
  commitName(id: string, name: string, next?: 'child'): void;
  /** Abandonne la saisie (un nœud jamais créé disparaît). */
  cancelEdit(id: string): void;
};
export const NodeEditorContext = createContext<NodeEditor | null>(null);

export function MindNode({ data, selected }: NodeProps<MindFlowNode>) {
  const editor = useContext(NodeEditorContext);
  const connecting = useConnection((c) => c.inProgress);
  const n = data.node;
  const c = n.color ? COLORS[n.color] : undefined;
  const shortcut = n.kind === 'shortcut';
  const classes = ['mind-node', shortcut && 'shortcut', selected && 'selected', data.pending && 'pending', data.open && 'open', connecting && 'connecting'];
  return (
    <div
      className={classes.filter(Boolean).join(' ')}
      style={c ? { background: c.bg, borderColor: c.border } : undefined}
      title={data.editing ? undefined : shortcut && n.target ? `Raccourci vers ${n.target}` : n.name}
    >
      {/* Cible : tout le nœud, actif seulement pendant qu'on tire une flèche. Source : le point à droite. */}
      <Handle type="target" position={Position.Left} className="drop-handle" isConnectableStart={false} />
      <Handle type="source" position={Position.Right} className="link-handle" title="Tirer pour relier à un autre nœud" />
      {n.icon && <span className="mind-icon">{n.icon}</span>}
      {data.editing && editor ? (
        <NameInput initial={n.name} onCommit={(v, next) => editor.commitName(n.id, v, next)} onCancel={() => editor.cancelEdit(n.id)} />
      ) : (
        <span className="mind-name">{n.name || <i className="muted">Sans titre</i>}</span>
      )}
      {shortcut && <span className="mind-shortcut">↗</span>}
    </div>
  );
}

type NameInputProps = { initial: string; onCommit: (v: string, next?: 'child') => void; onCancel: () => void };

function NameInput({ initial, onCommit, onCancel }: NameInputProps) {
  const done = useRef(false);
  const ref = useRef<HTMLInputElement>(null);
  // React Flow garde un nouveau nœud invisible tant qu'il n'est pas mesuré : autoFocus échoue, on réessaie quelques images.
  useEffect(() => {
    let frame = 0;
    let tries = 0;
    const focus = () => {
      const el = ref.current;
      if (!el || document.activeElement === el) return;
      el.focus();
      el.select();
      if (document.activeElement !== el && ++tries < 30) frame = requestAnimationFrame(focus);
    };
    focus();
    return () => cancelAnimationFrame(frame);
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
      placeholder="Nom du nœud"
      aria-label="Nom du nœud"
      maxLength={2000}
      onKeyDown={(e) => {
        e.stopPropagation();
        const value = e.currentTarget.value;
        if (e.key === 'Enter') finish(() => onCommit(value));
        else if (e.key === 'Tab') {
          e.preventDefault();
          finish(() => onCommit(value, 'child'));
        } else if (e.key === 'Escape') finish(onCancel);
      }}
      onBlur={(e) => finish(() => onCommit(e.currentTarget.value))}
    />
  );
}
