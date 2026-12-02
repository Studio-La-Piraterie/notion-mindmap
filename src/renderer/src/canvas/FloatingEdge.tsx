// Arête « flottante » : une ligne entre les bords des deux nœuds, quelle que soit leur position relative,
// avec son style (couleur, trait, pointes) et son texte.
import { createContext, useContext, useEffect, useRef } from 'react';
import { BaseEdge, EdgeLabelRenderer, getStraightPath, useInternalNode, type EdgeProps, type InternalNode } from '@xyflow/react';
import { edgeLook, MAX_LABEL } from '@shared/styles';
import type { MindFlowEdge, MindFlowNode } from './flow';
import { edgeStroke } from './flow';
import { POLYGONS } from './MindNode';

/** Actions de l'éditeur pour le texte d'une flèche. */
export type EdgeEditor = {
  startLabel(id: string): void;
  commitLabel(id: string, text: string): void;
  cancelLabel(): void;
};
export const EdgeEditorContext = createContext<EdgeEditor | null>(null);

type Pt = { x: number; y: number };

/** Intersection de la demi-droite (c → c + d) avec un polygone (sommets en coordonnées absolues). */
function rayPolygon(c: Pt, d: Pt, pts: Pt[]): Pt | null {
  let best: number | null = null;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const e = { x: b.x - a.x, y: b.y - a.y };
    const den = d.x * e.y - d.y * e.x;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((a.x - c.x) * e.y - (a.y - c.y) * e.x) / den;
    const u = ((a.x - c.x) * d.y - (a.y - c.y) * d.x) / den;
    if (t > 0 && u >= 0 && u <= 1 && (best === null || t < best)) best = t;
  }
  return best === null ? null : { x: c.x + d.x * best, y: c.y + d.y * best };
}

/** Point où la droite reliant les centres de `from` et `to` sort de la forme de `from`. */
export function borderPoint(from: InternalNode<MindFlowNode>, to: InternalNode<MindFlowNode>): Pt {
  const W = from.measured.width ?? 0;
  const H = from.measured.height ?? 0;
  const w = W / 2;
  const h = H / 2;
  const { x: fx, y: fy } = from.internals.positionAbsolute;
  const c = { x: fx + w, y: fy + h };
  const t = { x: to.internals.positionAbsolute.x + (to.measured.width ?? 0) / 2, y: to.internals.positionAbsolute.y + (to.measured.height ?? 0) / 2 };
  const d = { x: t.x - c.x, y: t.y - c.y };
  if ((d.x === 0 && d.y === 0) || w === 0 || h === 0) return c;
  const node = from.internals.userNode.data.node;
  const shape = node.kind === 'text' ? 'rectangle' : (node.shape ?? 'rounded');
  if (shape === 'ellipse') {
    const s = 1 / Math.sqrt((d.x / w) ** 2 + (d.y / h) ** 2);
    return { x: c.x + d.x * s, y: c.y + d.y * s };
  }
  const poly = POLYGONS[shape];
  if (poly) {
    const p = rayPolygon(c, d, poly.map(([px, py]) => ({ x: fx + (px / 100) * W, y: fy + (py / 100) * H })));
    if (p) return p;
  }
  const s = 1 / Math.max(Math.abs(d.x) / w, Math.abs(d.y) / h);
  return { x: c.x + d.x * s, y: c.y + d.y * s };
}

const DASH = { solid: undefined, dashed: '8 6', dotted: '1 6' } as const;

export function FloatingEdge({ id, source, target, markerEnd, markerStart, data, selected }: EdgeProps<MindFlowEdge>) {
  const editor = useContext(EdgeEditorContext);
  const s = useInternalNode<MindFlowNode>(source);
  const t = useInternalNode<MindFlowNode>(target);
  if (!s || !t) return null;
  const a = borderPoint(s, t);
  const b = borderPoint(t, s);
  const [path, labelX, labelY] = getStraightPath({ sourceX: a.x, sourceY: a.y, targetX: b.x, targetY: b.y });
  const look = edgeLook(data?.style);
  const stroke = edgeStroke(data?.style);
  const style = { stroke, strokeDasharray: DASH[look.line], strokeLinecap: look.line === 'dotted' ? ('round' as const) : undefined, strokeWidth: look.line === 'dotted' ? 2.5 : undefined };
  const editing = !!data?.editing && !!editor;
  return (
    <>
      {selected && <path d={path} className="mind-edge-halo" />}
      <BaseEdge id={id} path={path} markerEnd={markerEnd} markerStart={markerStart} style={style} interactionWidth={18} />
      {(look.label || editing) && (
        <EdgeLabelRenderer>
          <div
            className={`mind-edge-label nodrag nopan${selected ? ' selected' : ''}`}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, color: look.color ? stroke : undefined }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              editor?.startLabel(id);
            }}
          >
            {editing ? <LabelInput initial={look.label} onCommit={(v) => editor.commitLabel(id, v)} onCancel={() => editor.cancelLabel()} /> : look.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

function LabelInput({ initial, onCommit, onCancel }: { initial: string; onCommit: (v: string) => void; onCancel: () => void }) {
  const done = useRef(false);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (f: () => void) => {
    if (done.current) return;
    done.current = true;
    f();
  };
  return (
    <input
      ref={ref}
      className="mind-edge-input"
      defaultValue={initial}
      placeholder="Texte de la flèche"
      aria-label="Texte de la flèche"
      maxLength={MAX_LABEL}
      size={Math.max(12, initial.length + 2)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') finish(() => onCommit(e.currentTarget.value));
        else if (e.key === 'Escape') finish(onCancel);
      }}
      onBlur={(e) => finish(() => onCommit(e.currentTarget.value))}
    />
  );
}
