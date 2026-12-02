import { Handle, Position, type NodeProps } from '@xyflow/react';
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

export function MindNode({ data, selected }: NodeProps<MindFlowNode>) {
  const n = data.node;
  const c = n.color ? COLORS[n.color] : undefined;
  const shortcut = n.kind === 'shortcut';
  return (
    <div
      className={`mind-node${shortcut ? ' shortcut' : ''}${selected ? ' selected' : ''}`}
      style={c ? { background: c.bg, borderColor: c.border } : undefined}
      title={shortcut && n.target ? `Raccourci vers ${n.target}` : n.name}
    >
      {/* Poignées invisibles au centre : les arêtes « flottantes » calculent leur point d'accroche. */}
      <Handle type="target" position={Position.Top} className="hidden-handle" isConnectable={false} />
      <Handle type="source" position={Position.Bottom} className="hidden-handle" isConnectable={false} />
      {n.icon && <span className="mind-icon">{n.icon}</span>}
      <span className="mind-name">{n.name || <i className="muted">Sans titre</i>}</span>
      {shortcut && <span className="mind-shortcut">↗</span>}
    </div>
  );
}
