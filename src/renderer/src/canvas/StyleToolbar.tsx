// Barres d'outils flottantes façon Miro : au-dessus des nœuds sélectionnés, ou au milieu de la flèche sélectionnée.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { EdgeToolbar, NodeToolbar, Position, useInternalNode } from '@xyflow/react';
import {
  COLORS,
  COLOR_LABELS,
  DEFAULT_FONT_SIZE,
  DEFAULT_TEXT_FONT_SIZE,
  edgeLook,
  FONT_SIZES,
  SHAPES,
  SHAPE_LABELS,
  type ColorName,
  type EdgeDirection,
  type EdgeStylePatch,
  type NodeShape,
  type NodeStyle,
} from '@shared/styles';
import type { MindFlowEdge, MindFlowNode } from './flow';
import { borderPoint } from './FloatingEdge';
import { DEFAULT_STICKY, DEFAULT_STROKE, PALETTE } from './palette';

type Menu = 'shape' | 'color' | 'font' | 'dir' | 'line' | null;

/** Un menu déroulant à la fois ; il se ferme au clic ailleurs ou quand la sélection change. */
function useMenu(resetKey: string) {
  const [menu, setMenu] = useState<Menu>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => setMenu(null), [resetKey]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(null);
    };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [menu]);
  const toggle = (m: Exclude<Menu, null>) => setMenu((cur) => (cur === m ? null : m));
  return { menu, setMenu, toggle, ref };
}

function ToolButton(props: { title: string; active?: boolean; onClick: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <button
      type="button"
      className={`tb-btn${props.active ? ' active' : ''}${props.wide ? ' wide' : ''}`}
      title={props.title}
      aria-label={props.title}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

const Sep = () => <span className="tb-sep" />;

type Fill = (c: ColorName | null) => string;

function Swatch({ color, fill }: { color: ColorName | null; fill: Fill }) {
  return <span className="tb-swatch" style={{ background: fill(color) }} />;
}

/** Couleurs proposées ; la première pastille = couleur par défaut (retire la couleur dans Notion). */
function ColorMenu({ value, fill, onPick, noneLabel }: { value: ColorName | null; fill: Fill; onPick: (c: ColorName | null) => void; noneLabel: string }) {
  return (
    <div className="tb-menu tb-colors">
      <button type="button" className={`tb-color${value === null ? ' active' : ''}`} title={noneLabel} onClick={() => onPick(null)}>
        <span className="tb-swatch" style={{ background: fill(null) }} />
      </button>
      {COLORS.map((c) => (
        <button key={c} type="button" className={`tb-color${value === c ? ' active' : ''}`} title={COLOR_LABELS[c]} onClick={() => onPick(c)}>
          <span className="tb-swatch" style={{ background: fill(c) }} />
        </button>
      ))}
    </div>
  );
}

/** Petite icône de forme (SVG). */
export function ShapeIcon({ shape, size = 18 }: { shape: NodeShape; size?: number }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6 };
  const body = {
    rounded: <rect x="2" y="5" width="16" height="10" rx="3" {...common} />,
    rectangle: <rect x="2" y="5" width="16" height="10" {...common} />,
    pill: <rect x="2" y="5" width="16" height="10" rx="5" {...common} />,
    ellipse: <ellipse cx="10" cy="10" rx="8" ry="5.5" {...common} />,
    diamond: <polygon points="10,3 18,10 10,17 2,10" {...common} />,
    hexagon: <polygon points="6,4 14,4 18,10 14,16 6,16 2,10" {...common} />,
    sticky: <rect x="3" y="3" width="14" height="14" fill={DEFAULT_STICKY} stroke="#c9a227" strokeWidth="1" />,
  }[shape];
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden>
      {body}
    </svg>
  );
}

/** Valeur commune à la sélection, ou null si elles diffèrent. */
function common<T>(values: T[]): T | null {
  return values.length && values.every((v) => v === values[0]) ? values[0] : null;
}

// --- Nœuds --------------------------------------------------------------------------------

export type NodeToolbarActions = {
  style(patch: Partial<NodeStyle>): void;
  open(): void;
  rename(): void;
  remove(): void;
  /** Ouvre / ferme le menu Propriétés (nœud Page seul). */
  properties?: () => void;
  propertiesOpen?: boolean;
  /** Contenu du menu Propriétés, affiché sous son bouton quand il est ouvert. */
  propertiesPanel?: ReactNode;
};

export function NodeStyleToolbar({ nodes, actions }: { nodes: MindFlowNode[]; actions: NodeToolbarActions }) {
  const ids = nodes.map((n) => n.id);
  const { menu, setMenu, toggle, ref } = useMenu(ids.join(','));
  const data = nodes.map((n) => n.data.node);
  const allText = data.every((n) => n.kind === 'text');
  const anyText = data.some((n) => n.kind === 'text');
  // Cadre : couleur, titre et suppression seulement (sa taille se règle aux coins).
  const anyFrame = data.some((n) => n.kind === 'frame');
  const shape = common(data.map((n) => n.shape ?? 'rounded'));
  const color = common(data.map((n) => n.color ?? null));
  const font = common(data.map((n) => n.fontSize ?? (n.kind === 'text' ? DEFAULT_TEXT_FONT_SIZE : DEFAULT_FONT_SIZE)));
  const sized = !anyFrame && data.some((n) => n.width && n.height);
  const single = data.length === 1 ? data[0] : null;
  const sticky = shape === 'sticky';
  const fill: Fill = (c) => {
    if (allText) return c ? PALETTE[c].text : '#37352f';
    if (sticky) return c ? PALETTE[c].sticky : DEFAULT_STICKY;
    return c ? PALETTE[c].bg : '#fff';
  };
  const noneLabel = allText ? 'Noir (par défaut)' : sticky ? 'Jaune (par défaut)' : 'Blanc (par défaut)';
  const apply = (patch: Partial<NodeStyle>) => {
    actions.style(patch);
    setMenu(null);
  };
  // Un seul menu ouvert : Propriétés se ferme quand on en ouvre un autre, et au clic hors de la barre.
  const propsOpen = !!actions.propertiesOpen;
  const closeProps = useRef(actions.properties);
  closeProps.current = actions.properties;
  useEffect(() => {
    if (menu && propsOpen) closeProps.current?.();
  }, [menu]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!propsOpen) return;
    setMenu(null);
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) closeProps.current?.();
    };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [propsOpen, ref, setMenu]);

  // Toujours au-dessus des nœuds (React Flow la place juste au-dessus des nœuds choisis : sous le fond pour un cadre).
  return (
    <NodeToolbar nodeId={ids} isVisible position={Position.Top} offset={14} style={{ zIndex: 3000 }}>
      <div className="style-toolbar nodrag nopan" ref={ref} onDoubleClick={(e) => e.stopPropagation()}>
        {!anyText && !anyFrame && (
          <div className="tb-group">
            <ToolButton title="Forme" active={menu === 'shape'} onClick={() => toggle('shape')}>
              <ShapeIcon shape={shape ?? 'rounded'} />
              <span className="tb-caret">▾</span>
            </ToolButton>
            {menu === 'shape' && (
              <div className="tb-menu tb-shapes">
                {SHAPES.map((s) => (
                  <button key={s} type="button" className={`tb-item${shape === s ? ' active' : ''}`} title={SHAPE_LABELS[s]} onClick={() => apply({ shape: s === 'rounded' ? null : s })}>
                    <ShapeIcon shape={s} size={22} />
                    <span>{SHAPE_LABELS[s]}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="tb-group">
          <ToolButton title={allText ? 'Couleur du texte' : 'Couleur'} active={menu === 'color'} onClick={() => toggle('color')}>
            {allText ? (
              <span className="tb-text-color" style={{ borderColor: fill(color) }}>
                A
              </span>
            ) : (
              <Swatch color={color} fill={fill} />
            )}
          </ToolButton>
          {menu === 'color' && <ColorMenu value={color} fill={fill} onPick={(c) => apply({ color: c })} noneLabel={noneLabel} />}
        </div>
        {!anyFrame && (
        <div className="tb-group">
          <ToolButton title="Taille du texte" active={menu === 'font'} onClick={() => toggle('font')} wide>
            <span className="tb-font">{font ?? '–'}</span>
            <span className="tb-caret">▾</span>
          </ToolButton>
          {menu === 'font' && (
            <div className="tb-menu tb-list">
              {FONT_SIZES.map((f) => (
                <button key={f} type="button" className={`tb-item${font === f ? ' active' : ''}`} onClick={() => apply({ fontSize: f })}>
                  <span style={{ fontSize: Math.min(f, 24) }}>{f}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        )}
        {sized && (
          <ToolButton title="Taille automatique (selon le texte)" onClick={() => apply({ width: null, height: null })}>
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
              <path d="M3 8V3h5M17 12v5h-5M3 3l5 5M17 17l-5-5" fill="none" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </ToolButton>
        )}
        <Sep />
        {single && (
          <ToolButton title={single.kind === 'text' ? 'Modifier le texte (F2)' : single.kind === 'frame' ? 'Renommer le cadre (F2)' : 'Renommer (F2)'} onClick={actions.rename}>
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
              <path d="M4 16h3l9-9-3-3-9 9v3zM12 5l3 3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            </svg>
          </ToolButton>
        )}
        {single && (single.kind === 'page' || single.kind === 'shortcut') && (
          <ToolButton title="Ouvrir la page dans le panneau" onClick={actions.open}>
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
              <rect x="3" y="4" width="14" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M11 4v12" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </ToolButton>
        )}
        {actions.properties && (
          <div className="tb-group">
            <ToolButton title="Propriétés (P)" active={propsOpen} onClick={actions.properties}>
              <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
                <path d="M3 5h3M3 10h3M3 15h3M9 5h8M9 10h8M9 15h5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </ToolButton>
            {propsOpen && actions.propertiesPanel}
          </div>
        )}
        <ToolButton title="Supprimer (Suppr)" onClick={actions.remove}>
          <TrashIcon />
        </ToolButton>
      </div>
    </NodeToolbar>
  );
}

function TrashIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
      <path d="M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

// --- Flèches ------------------------------------------------------------------------------

export type EdgeToolbarActions = {
  style(patch: EdgeStylePatch): void;
  editLabel(): void;
  remove(): void;
};

const DIRS: { value: EdgeDirection; label: string; d: string }[] = [
  { value: 'forward', label: 'Vers l’enfant', d: 'M3 10h12M11 6l4 4-4 4' },
  { value: 'backward', label: 'Vers le parent', d: 'M17 10H5M9 6l-4 4 4 4' },
  { value: 'both', label: 'Dans les deux sens', d: 'M5 10h10M8 6l-4 4 4 4M12 6l4 4-4 4' },
  { value: 'none', label: 'Sans pointe', d: 'M3 10h14' },
];
const LINES = [
  { value: 'solid' as const, label: 'Trait plein', dash: undefined },
  { value: 'dashed' as const, label: 'Tirets', dash: '4 3' },
  { value: 'dotted' as const, label: 'Pointillés', dash: '0.5 3' },
];

function DirIcon({ dir }: { dir: EdgeDirection }) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
      <path d={DIRS.find((d) => d.value === dir)!.d} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function LineIcon({ dash }: { dash?: string }) {
  return (
    <svg width="22" height="18" viewBox="0 0 22 20" aria-hidden>
      <path d="M2 10h18" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray={dash} strokeLinecap="round" />
    </svg>
  );
}
function HeadIcon({ open }: { open: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
      <path d="M3 10h9" stroke="currentColor" strokeWidth="1.6" />
      {open ? (
        <path d="M10 5l6 5-6 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      ) : (
        <path d="M10 5l7 5-7 5z" fill="currentColor" />
      )}
    </svg>
  );
}

/** Barre au milieu de la première flèche sélectionnée ; s'applique à toutes les flèches sélectionnées. */
export function EdgeStyleToolbar({ edges, actions }: { edges: MindFlowEdge[]; actions: EdgeToolbarActions }) {
  const first = edges[0];
  const s = useInternalNode<MindFlowNode>(first.source);
  const t = useInternalNode<MindFlowNode>(first.target);
  const { menu, setMenu, toggle, ref } = useMenu(edges.map((e) => e.id).join(','));
  if (!s || !t) return null;
  // Au milieu de la partie visible de la flèche (là où s'affiche son texte), au-dessus.
  const a = borderPoint(s, t);
  const b = borderPoint(t, s);
  const looks = edges.map((e) => edgeLook(e.data?.style));
  const color = common(looks.map((l) => l.color));
  const line = common(looks.map((l) => l.line));
  const dir = common(looks.map((l) => l.dir));
  const head = common(looks.map((l) => l.head));
  const apply = (patch: EdgeStylePatch) => {
    actions.style(patch);
    setMenu(null);
  };

  return (
    <EdgeToolbar edgeId={first.id} x={(a.x + b.x) / 2} y={(a.y + b.y) / 2} isVisible alignY="bottom">
      <div className="style-toolbar edge nodrag nopan" ref={ref} onDoubleClick={(e) => e.stopPropagation()}>
        <div className="tb-group">
          <ToolButton title="Couleur de la flèche" active={menu === 'color'} onClick={() => toggle('color')}>
            <span className="tb-swatch line" style={{ background: color ? PALETTE[color].stroke : DEFAULT_STROKE }} />
          </ToolButton>
          {menu === 'color' && (
            <ColorMenu value={color} fill={(c) => (c ? PALETTE[c].stroke : DEFAULT_STROKE)} onPick={(c) => apply({ color: c })} noneLabel="Gris (par défaut)" />
          )}
        </div>
        <div className="tb-group">
          <ToolButton title="Trait" active={menu === 'line'} onClick={() => toggle('line')} wide>
            <LineIcon dash={LINES.find((l) => l.value === (line ?? 'solid'))!.dash} />
            <span className="tb-caret">▾</span>
          </ToolButton>
          {menu === 'line' && (
            <div className="tb-menu tb-list">
              {LINES.map((l) => (
                <button key={l.value} type="button" className={`tb-item${line === l.value ? ' active' : ''}`} title={l.label} onClick={() => apply({ line: l.value })}>
                  <LineIcon dash={l.dash} />
                  <span>{l.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="tb-group">
          <ToolButton title="Sens de la flèche" active={menu === 'dir'} onClick={() => toggle('dir')} wide>
            <DirIcon dir={dir ?? 'forward'} />
            <span className="tb-caret">▾</span>
          </ToolButton>
          {menu === 'dir' && (
            <div className="tb-menu tb-list">
              {DIRS.map((d) => (
                <button key={d.value} type="button" className={`tb-item${dir === d.value ? ' active' : ''}`} onClick={() => apply({ dir: d.value })}>
                  <DirIcon dir={d.value} />
                  <span>{d.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <ToolButton title={head === 'open' ? 'Pointe vide (cliquer pour pleine)' : 'Pointe pleine (cliquer pour vide)'} onClick={() => apply({ head: head === 'open' ? 'filled' : 'open' })}>
          <HeadIcon open={head === 'open'} />
        </ToolButton>
        <Sep />
        {edges.length === 1 && (
          <ToolButton title="Texte sur la flèche (double-clic sur la flèche)" onClick={actions.editLabel}>
            <span className="tb-font">T</span>
          </ToolButton>
        )}
        <ToolButton title="Supprimer la flèche (Suppr)" onClick={actions.remove}>
          <TrashIcon />
        </ToolButton>
      </div>
    </EdgeToolbar>
  );
}
