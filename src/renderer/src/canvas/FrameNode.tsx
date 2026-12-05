// Cadre : un titre (poignée pour le déplacer, avec tout ce qu'il contient) au-dessus d'une zone colorée.
// La zone laisse passer les clics vers le fond : on peut y créer des nœuds et y sélectionner par glisser.
import { useContext, type CSSProperties } from 'react';
import { NodeResizer, type NodeProps } from '@xyflow/react';
import type { MindFlowNode } from './flow';
import { NameInput, NodeEditorContext } from './MindNode';
import { PALETTE } from './palette';
import { personColor, plainId, PresenceContext } from './Presence';

export function FrameNode({ data, selected }: NodeProps<MindFlowNode>) {
  const editor = useContext(NodeEditorContext);
  const viewers = useContext(PresenceContext).get(plainId(data.node.id));
  const n = data.node;
  const swatch = n.color ? PALETTE[n.color] : null;
  const style: CSSProperties & Record<string, string> = {};
  if (swatch) {
    style['--frame-bg'] = swatch.bg;
    style['--frame-border'] = swatch.stroke;
    style['--frame-title'] = swatch.text;
  }
  if (viewers) style['--viewer'] = personColor(viewers[0]);
  const classes = ['frame-node', selected && 'selected', data.pending && 'pending', viewers && 'viewed'];
  return (
    <div className={classes.filter(Boolean).join(' ')} style={style}>
      <NodeResizer
        isVisible={!!selected && !data.pending && !data.editing}
        minWidth={160}
        minHeight={100}
        lineClassName="mind-resize-line"
        handleClassName="mind-resize-handle"
        onResizeStart={() => editor?.resizeStart()}
        onResizeEnd={(_, box) => editor?.resizeEnd(n.id, box)}
      />
      <div className="frame-title" title={data.editing ? undefined : 'Glisser pour déplacer le cadre et son contenu · double-clic pour renommer'}>
        {data.editing && editor ? (
          <NameInput initial={n.name} text label="Titre du cadre" onCommit={(v) => editor.commitName(n.id, v)} onCancel={() => editor.cancelEdit(n.id)} />
        ) : (
          <span className="frame-name">{n.name || <i className="muted">Cadre</i>}</span>
        )}
      </div>
      {viewers && (
        <span className="viewer-tag" style={{ background: personColor(viewers[0]) }}>
          {viewers.map((v) => v.name).join(', ')}
        </span>
      )}
    </div>
  );
}
