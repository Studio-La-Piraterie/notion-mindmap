// Arête « flottante » : une ligne entre les bords des deux nœuds, quelle que soit leur position relative,
// avec son style (couleur, trait, pointes) et son texte. Courbée si elle recouvrirait la flèche retour
// ou passerait sous un autre nœud (voir edgeRoute.ts).
import { createContext, useContext, useEffect, useRef } from 'react';
import { BaseEdge, EdgeLabelRenderer, useInternalNode, useNodes, type EdgeProps, type InternalNode } from '@xyflow/react';
import { controlPoint, edgeBend, onCurve, type Rect } from './edgeRoute';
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

const center = (n: InternalNode<MindFlowNode>): Pt => ({
  x: n.internals.positionAbsolute.x + (n.measured.width ?? 0) / 2,
  y: n.internals.positionAbsolute.y + (n.measured.height ?? 0) / 2,
});

/** Point où la droite partant du centre de `from` vers le point `t` sort de la forme de `from`. */
export function borderPoint(from: InternalNode<MindFlowNode>, t: Pt): Pt {
  const W = from.measured.width ?? 0;
  const H = from.measured.height ?? 0;
  const w = W / 2;
  const h = H / 2;
  const { x: fx, y: fy } = from.internals.positionAbsolute;
  const c = { x: fx + w, y: fy + h };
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

/**
 * Tracé d'une flèche : extrémités sur les bords des nœuds, point de contrôle de la courbe (au milieu des extrémités
 * si elle est droite) et milieu de la courbe (texte, barre de style). Null tant que les nœuds ne sont pas mesurés.
 */
export function useEdgeGeometry(source: string, target: string, pair: boolean) {
  const s = useInternalNode<MindFlowNode>(source);
  const t = useInternalNode<MindFlowNode>(target);
  const nodes = useNodes<MindFlowNode>();
  if (!s || !t) return null;
  const p = center(s);
  const q = center(t);
  // Autres nœuds à contourner (les cadres sont un fond : on passe dessus).
  const obstacles: Rect[] = [];
  for (const n of nodes) {
    if (n.id === source || n.id === target || n.type === 'frame' || !n.measured?.width || !n.measured.height) continue;
    obstacles.push({ x: n.position.x, y: n.position.y, width: n.measured.width, height: n.measured.height });
  }
  const bend = edgeBend(p, q, obstacles, pair);
  const ctrl = controlPoint(p, q, bend);
  // Sortie des nœuds dans la direction que prend la courbe un peu après le bord.
  const a = borderPoint(s, bend ? onCurve(p, ctrl, q, 0.3) : q);
  const b = borderPoint(t, bend ? onCurve(p, ctrl, q, 0.7) : p);
  // La courbe va d'un bord à l'autre : son contrôle est recalculé pour garder la même courbure.
  const c = bend ? controlPoint(a, b, bend) : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return { a, b, c, mid: onCurve(a, c, b, 0.5), bend };
}

export function FloatingEdge({ id, source, target, markerEnd, markerStart, data, selected }: EdgeProps<MindFlowEdge>) {
  const editor = useContext(EdgeEditorContext);
  const g = useEdgeGeometry(source, target, !!data?.pair);
  if (!g) return null;
  const { a, b, c } = g;
  const path = g.bend ? `M ${a.x},${a.y} Q ${c.x},${c.y} ${b.x},${b.y}` : `M ${a.x},${a.y} L ${b.x},${b.y}`;
  const [labelX, labelY] = [g.mid.x, g.mid.y];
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
