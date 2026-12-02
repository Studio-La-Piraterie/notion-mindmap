import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  type Connection,
  type EdgeChangeset,
  type EdgeTypes,
  type NodeChangeset,
  type NodeTypes,
  type OnBeforeDelete,
  type ResizeParams,
} from '@xyflow/react';
import type { AppError, MindmapNode, MindmapSummary, NodePosition } from '@shared/types';
import type { EdgeStylePatch, NodeStyle } from '@shared/styles';
import { panelUrl } from '@shared/notion-ids';
import { mergeEdges, mergeNodes, toFlow, type MindFlowEdge, type MindFlowNode } from '../canvas/flow';
import { MindNode, NodeEditorContext, type NodeEditor } from '../canvas/MindNode';
import { EdgeEditorContext, FloatingEdge, type EdgeEditor } from '../canvas/FloatingEdge';
import { EdgeStyleToolbar, NodeStyleToolbar, type EdgeToolbarActions, type NodeToolbarActions } from '../canvas/StyleToolbar';
import { useMindmapSync, type SyncState } from '../canvas/useMindmapSync';
import { PeekPanel } from '../canvas/PeekPanel';
import {
  addLink,
  addNode,
  childPosition,
  draftNode,
  draftStyle,
  isTemp,
  moveNodes,
  newTempId,
  removeLinks,
  removeNodes,
  renameNode,
  replaceTemp,
  resizeNode,
  savedEdgeStyles,
  savedLinks,
  styleEdges,
  styleNodes,
} from '../canvas/editing';

const nodeTypes: NodeTypes = { mind: MindNode };
const edgeTypes: EdgeTypes = { floating: FloatingEdge };
const timeFmt = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'short' });
/** Décalage pour qu'un nouveau nœud soit centré sur le point cliqué (taille approximative). */
const NEW_NODE_OFFSET = { x: 60, y: 18 };
const FIT_OPTIONS = { padding: 0.2, maxZoom: 1.2 };
/** Relecture plus fréquente pendant qu'une page est ouverte dans le panneau (titre modifié dans Notion). */
const PEEK_REFRESH_MS = 15_000;
const STICKY_SIZE = 160;

/** Parties du style qu'un enfant créé avec Tab reprend de son parent. */
const inherited = (n: MindmapNode): Partial<NodeStyle> => ({
  ...(n.shape && n.shape !== 'sticky' ? { shape: n.shape } : {}),
  ...(n.color ? { color: n.color } : {}),
  ...(n.fontSize ? { fontSize: n.fontSize } : {}),
});

/** « source->cible » → les deux IDs. */
const edgeEnds = (id: string) => {
  const [source = '', target = ''] = id.split('->');
  return { source, target };
};

type Props = { mindmap: MindmapSummary; onBack: () => void; onAuthError: (e: AppError) => void };

export function MindmapScreen(props: Props) {
  return (
    <ReactFlowProvider>
      <MindmapEditor {...props} />
    </ReactFlowProvider>
  );
}

function MindmapEditor({ mindmap, onBack, onAuthError }: Props) {
  const dsId = mindmap.dataSourceId;
  const { data, sync, refresh, apply, save, current, hold } = useMindmapSync(dsId, onAuthError);
  const flow = useReactFlow<MindFlowNode, MindFlowEdge>();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** Flèche dont on saisit le texte. */
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);
  /** Glisser ou redimensionnement en cours : les barres d'outils se cachent. */
  const [moving, setMoving] = useState(false);
  /** Dernière position de la souris sur le canva (création au clavier). */
  const pointer = useRef<{ x: number; y: number } | null>(null);
  /** Page affichée dans le panneau Notion (et le nœud correspondant). */
  const [peek, setPeek] = useState<{ url: string; nodeId: string } | null>(null);
  const graph = useMemo(
    () => (data ? toFlow(data.nodes, editingId, peek?.nodeId ?? null, editingEdgeId) : null),
    [data, editingId, peek?.nodeId, editingEdgeId],
  );

  /** Nœuds provisoires → parent choisi à la création ; provisoire → ID Notion une fois créé. */
  const draftParents = useRef(new Map<string, string | null>());
  const realIds = useRef(new Map<string, string>());

  // Nœuds et flèches contrôlés : React Flow y écrit sélection, glisser et tailles ; on les reconstruit à chaque changement de données.
  const [nodes, setNodes] = useState<MindFlowNode[] | null>(null);
  const [edges, setEdges] = useState<MindFlowEdge[]>([]);
  useEffect(() => {
    if (!graph) return;
    setNodes((prev) => mergeNodes(graph.nodes, prev ?? [], realIds.current));
    setEdges((prev) => mergeEdges(graph.edges, prev));
  }, [graph]);
  const onNodesChange = useCallback((c: NodeChangeset<MindFlowNode>) => setNodes((ns) => (ns ? c.applyTo(ns) : ns)), []);
  const onEdgesChange = useCallback((c: EdgeChangeset<MindFlowEdge>) => setEdges((es) => c.applyTo(es)), []);

  // Cadrage initial, une fois les nœuds mesurés (sinon les nœuds sans taille faussent le calcul).
  const initialized = useNodesInitialized();
  const fitted = useRef(false);
  useEffect(() => {
    if (initialized && !fitted.current) {
      fitted.current = true;
      void flow.fitView(FIT_OPTIONS);
    }
  }, [initialized, flow]);

  // Pendant une saisie, une relecture n'écrase pas l'écran.
  useEffect(() => (editingId ? hold() : undefined), [editingId, hold]);
  useEffect(() => (editingEdgeId ? hold() : undefined), [editingEdgeId, hold]);

  const resolve = (id: string) => realIds.current.get(id) ?? id;

  // --- Créer ---------------------------------------------------------------------------

  const startDraft = useCallback(
    (x: number, y: number, parentId: string | null = null, kind: 'page' | 'text' = 'page', style: Partial<NodeStyle> = {}) => {
      const id = newTempId();
      draftParents.current.set(id, parentId);
      apply(addNode(draftNode(id, Math.round(x), Math.round(y), kind, style), parentId));
      setEditingId(id);
    },
    [apply],
  );

  const addChild = useCallback(
    (parentId: string) => {
      const d = current();
      const parent = d?.nodes.find((n) => n.id === parentId);
      const rf = flow.getNode(parentId);
      if (!d || !parent || !rf) return;
      const { x, y } = childPosition(d, parent, rf.position, rf.measured?.width ?? 150);
      startDraft(x, y, parentId, 'page', inherited(parent));
    },
    [current, flow, startDraft],
  );

  /** Nouveau nœud, post-it ou texte : sous la souris (clavier) ou au centre du canva (bouton). */
  const addFree = (what: 'node' | 'sticky' | 'text', atPointer = false) => {
    const r = canvasRef.current?.getBoundingClientRect();
    if (!r) return;
    const screen = atPointer && pointer.current ? pointer.current : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const p = flow.screenToFlowPosition(screen);
    if (what === 'sticky') {
      startDraft(p.x - STICKY_SIZE / 2, p.y - STICKY_SIZE / 2, null, 'page', { shape: 'sticky', width: STICKY_SIZE, height: STICKY_SIZE });
    } else if (what === 'text') {
      startDraft(p.x - 20, p.y - 14, null, 'text');
    } else {
      startDraft(p.x - NEW_NODE_OFFSET.x, p.y - NEW_NODE_OFFSET.y);
    }
  };

  const onCanvasDoubleClick = (e: ReactMouseEvent) => {
    if (!(e.target as Element).classList.contains('react-flow__pane')) return;
    const p = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    startDraft(p.x - NEW_NODE_OFFSET.x, p.y - NEW_NODE_OFFSET.y);
  };

  const createInNotion = useCallback(
    (tempId: string, name: string) => {
      const parentTemp = draftParents.current.get(tempId) ?? null;
      draftParents.current.delete(tempId);
      save(
        () => {
          const d = current();
          const n = d?.nodes.find((x) => x.id === tempId);
          if (!d || !n) return null; // supprimé entre-temps
          // Le parent était peut-être lui-même provisoire : il a été créé juste avant (file d'attente ordonnée).
          const parentId = parentTemp ? resolve(parentTemp) : null;
          const parentOk = parentId && !isTemp(parentId) && d.nodes.some((x) => x.id === parentId);
          return window.api.createNode({
            dataSourceId: dsId,
            name,
            x: n.x ?? 0,
            y: n.y ?? 0,
            parent: parentOk ? { id: parentId, links: savedLinks(d, parentId) } : null,
            kind: n.kind === 'text' ? 'text' : 'page',
          });
        },
        (real) => {
          const draft = current()?.nodes.find((x) => x.id === tempId);
          const style = draft ? draftStyle(draft) : null;
          realIds.current.set(tempId, real.id);
          apply(replaceTemp(tempId, real));
          // Style choisi à la création (post-it, style du parent) : écrit juste après la page.
          if (style) save(() => window.api.styleNodes(dsId, [{ id: real.id, ...style }]));
        },
      );
    },
    [apply, current, dsId, save],
  );

  // --- Renommer, redimensionner --------------------------------------------------------

  const releaseResize = useRef<(() => void) | null>(null);
  const editor: NodeEditor = useMemo(
    () => ({
      commitName(id, raw, next) {
        const name = raw.trim();
        setEditingId(null);
        const node = current()?.nodes.find((n) => n.id === id);
        if (!node) return;
        if (isTemp(id)) {
          if (!name) return apply(removeNodes([id])); // nœud vide abandonné : rien n'est créé
          apply(renameNode(id, name));
          createInNotion(id, name);
        } else if (name && name !== node.name) {
          apply(renameNode(id, name));
          save(() => window.api.renameNode(id, name));
        }
        if (next === 'child') addChild(id);
      },
      cancelEdit(id) {
        setEditingId(null);
        if (isTemp(id)) apply(removeNodes([id]));
      },
      resizeStart() {
        releaseResize.current ??= hold();
        setMoving(true);
      },
      resizeEnd(id, box: ResizeParams) {
        releaseResize.current?.();
        releaseResize.current = null;
        setMoving(false);
        if (isTemp(id)) return;
        const b = { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
        apply(resizeNode(id, b));
        save(() => window.api.styleNodes(dsId, [{ id, ...b }]));
      },
    }),
    [addChild, apply, createInNotion, current, dsId, hold, save],
  );

  const startRename = (id: string) => {
    if (!isTemp(id)) setEditingId(id);
  };

  // --- Déplacer ------------------------------------------------------------------------

  const releaseDrag = useRef<(() => void) | null>(null);
  const onNodeDragStart = () => {
    releaseDrag.current ??= hold();
    setMoving(true);
  };
  const onNodeDragStop = (_: unknown, __: unknown, dragged: MindFlowNode[]) => {
    releaseDrag.current?.();
    releaseDrag.current = null;
    setMoving(false);
    const before = new Map(current()?.nodes.map((n) => [n.id, n]));
    const positions: NodePosition[] = dragged
      .filter((n) => !isTemp(n.id))
      .map((n) => ({ id: n.id, x: Math.round(n.position.x), y: Math.round(n.position.y) }))
      .filter((p) => before.get(p.id)?.x !== p.x || before.get(p.id)?.y !== p.y);
    if (!positions.length) return;
    apply(moveNodes(positions));
    save(() => window.api.moveNodes(positions));
  };

  // --- Relier --------------------------------------------------------------------------

  const writeLinks = useCallback(
    (from: string) => save(() => window.api.setLinks(from, savedLinks(current(), from))),
    [current, save],
  );
  const writeEdgeStyles = useCallback(
    (from: string) => save(() => window.api.setEdgeStyles(dsId, from, savedEdgeStyles(current(), from))),
    [current, dsId, save],
  );

  const onConnect = (c: Connection) => {
    const { source, target } = c;
    if (!source || !target || source === target || isTemp(source) || isTemp(target)) return;
    if (current()?.nodes.find((n) => n.id === source)?.links.includes(target)) return;
    apply(addLink(source, target));
    writeLinks(source);
  };

  // --- Supprimer -----------------------------------------------------------------------

  const onBeforeDelete: OnBeforeDelete<MindFlowNode, MindFlowEdge> = async ({ nodes: ns, edges: es }) => {
    const real = ns.filter((n) => !isTemp(n.id));
    if (real.length) {
      const what = real.length === 1 ? `« ${real[0].data.node.name || 'Sans titre'} »` : `${real.length} nœuds`;
      if (!window.confirm(`Mettre ${what} à la corbeille Notion ?\n\nRécupérable depuis la corbeille de Notion (avec ses flèches).`)) return false;
    }
    return { nodes: real, edges: es };
  };

  const onDelete = ({ nodes: ns, edges: es }: { nodes: MindFlowNode[]; edges: MindFlowEdge[] }) => {
    const ids = ns.map((n) => n.id).filter((id) => !isTemp(id));
    const gone = new Set(ids);
    // Les flèches d'un nœud supprimé restent dans Notion (elles reviennent s'il est restauré) : on ne retire que les flèches choisies.
    const bySource = new Map<string, string[]>();
    for (const e of es) {
      if (gone.has(e.source) || gone.has(e.target)) continue;
      bySource.set(e.source, [...(bySource.get(e.source) ?? []), e.target]);
    }
    if (ids.length) {
      apply(removeNodes(ids));
      save(() => window.api.trashNodes(ids));
    }
    for (const [source, targets] of bySource) {
      const styled = targets.some((t) => current()?.nodes.find((n) => n.id === source)?.edgeStyles?.[t]);
      apply(removeLinks(source, targets));
      writeLinks(source);
      if (styled) writeEdgeStyles(source);
    }
  };

  const deleteSelected = () => {
    const ns = flow.getNodes().filter((n) => n.selected);
    const es = flow.getEdges().filter((e) => e.selected);
    void flow.deleteElements({ nodes: ns, edges: es });
  };

  // --- Ouvrir dans le panneau ------------------------------------------------------------

  /** Double-clic (ou clic quand le panneau est ouvert) : la page du nœud, ou la cible d'un raccourci. */
  const openNode = (node: MindmapNode) => {
    if (isTemp(node.id)) return;
    const link = node.kind === 'shortcut' && node.target ? node.target : node.url;
    const url = panelUrl(link);
    if (url) setPeek({ url, nodeId: node.id });
    else window.api.openExternal(link); // raccourci vers un lien qui n'est pas une page Notion
  };
  const onNodeDoubleClick = (_: unknown, n: MindFlowNode) => {
    if (n.data.editing) return;
    // Un texte libre se modifie sur place ; les autres nœuds s'ouvrent dans le panneau.
    if (n.data.node.kind === 'text') startRename(n.id);
    else openNode(n.data.node);
  };
  const onNodeClick = (_: unknown, n: MindFlowNode) => {
    if (peek && !n.data.editing && n.data.node.kind !== 'text' && n.id !== peek.nodeId) openNode(n.data.node);
  };
  const closePeek = useCallback(() => setPeek(null), []);

  // Panneau ouvert : relecture régulière ; changement de page ou fermeture : relecture immédiate (titre modifié dans Notion).
  const peekNode = peek?.nodeId;
  useEffect(() => {
    if (!peekNode) return;
    const timer = setInterval(() => void refresh(), PEEK_REFRESH_MS);
    return () => {
      clearInterval(timer);
      void refresh();
    };
  }, [peekNode, refresh]);

  // --- Styles (barres d'outils flottantes) ------------------------------------------------

  const selected = (nodes ?? []).filter((n) => n.selected && !isTemp(n.id));
  const selectedEdges = edges.filter((e) => e.selected && !isTemp(e.source) && !isTemp(e.target));
  const single = selected.length === 1 ? selected[0] : null;
  const hasSelection = selected.length > 0 || edges.some((e) => e.selected);

  const nodeActions: NodeToolbarActions = {
    style(patch) {
      const ids = selected.map((n) => n.id);
      if (!ids.length) return;
      apply(styleNodes(ids, patch));
      save(() => {
        const alive = new Set(current()?.nodes.map((n) => n.id));
        const live = ids.filter((id) => alive.has(id));
        return live.length ? window.api.styleNodes(dsId, live.map((id) => ({ id, ...patch }))) : null;
      });
    },
    open: () => single && openNode(single.data.node),
    rename: () => single && startRename(single.id),
    remove: deleteSelected,
  };

  const styleEdgeList = (pairs: { source: string; target: string }[], patch: EdgeStylePatch) => {
    if (!pairs.length) return;
    apply(styleEdges(pairs, patch));
    for (const source of new Set(pairs.map((p) => p.source))) writeEdgeStyles(source);
  };
  const startLabel = (id: string) => {
    const { source, target } = edgeEnds(id);
    if (source && target && !isTemp(source) && !isTemp(target)) setEditingEdgeId(id);
  };
  const edgeActions: EdgeToolbarActions = {
    style: (patch) => styleEdgeList(selectedEdges.map((e) => ({ source: e.source, target: e.target })), patch),
    editLabel: () => selectedEdges[0] && startLabel(selectedEdges[0].id),
    remove: deleteSelected,
  };
  const edgeEditor: EdgeEditor = {
    startLabel,
    commitLabel(id, raw) {
      setEditingEdgeId(null);
      const { source, target } = edgeEnds(id);
      const label = raw.trim();
      const old = current()?.nodes.find((n) => n.id === source)?.edgeStyles?.[target]?.label ?? '';
      if (label !== old) styleEdgeList([{ source, target }], { label });
    },
    cancelLabel: () => setEditingEdgeId(null),
  };

  // --- Clavier : F2 / Entrée = renommer, Tab = enfant, T = texte, N = post-it ---------------

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'Escape' && peek && !editingId) return closePeek();
      if (editingId || editingEdgeId || !nodes || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 't' || key === 'n') {
        e.preventDefault();
        return addFree(key === 't' ? 'text' : 'sticky', true);
      }
      if (!single) {
        if ((e.key === 'F2' || e.key === 'Enter') && selectedEdges.length === 1) {
          e.preventDefault();
          startLabel(selectedEdges[0].id);
        }
        return;
      }
      if (e.key === 'F2' || e.key === 'Enter') {
        e.preventDefault();
        startRename(single.id);
      } else if (e.key === 'Tab' && single.data.node.kind !== 'text') {
        e.preventDefault();
        addChild(single.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="mindmap-screen">
      <div className="canvas-bar">
        <button onClick={onBack}>← Mindmaps</button>
        <span className="canvas-title">
          {mindmap.icon ?? '🧠'} {mindmap.title}
        </span>
        <span className="toolbar-sep" />
        <button onClick={() => addFree('node')} disabled={!nodes} title="Nouveau nœud (ou double-clic sur le fond)">
          + Nœud
        </button>
        <button onClick={() => addFree('sticky')} disabled={!nodes} title="Nouveau post-it (N)">
          + Post-it
        </button>
        <button onClick={() => addFree('text')} disabled={!nodes} title="Texte libre sur le canva (T)">
          + Texte
        </button>
        <button onClick={() => single && addChild(single.id)} disabled={!single || single.data.node.kind === 'text'} title="Ajouter un enfant au nœud sélectionné (Tab)">
          + Enfant
        </button>
        <button onClick={() => single && startRename(single.id)} disabled={!single} title="Renommer le nœud sélectionné (F2)">
          Renommer
        </button>
        <button onClick={deleteSelected} disabled={!hasSelection} title="Supprimer la sélection (Suppr)">
          Supprimer
        </button>
        <span className="spacer" />
        {graph && graph.unplaced > 0 && (
          <span className="muted" title="Nœuds ajoutés dans Notion sans X/Y : affichés en colonne à droite. Déplace-les pour les placer.">
            {graph.unplaced} sans position
          </span>
        )}
        <SyncBadge sync={sync} />
        <button onClick={refresh} disabled={sync.status === 'syncing' || sync.status === 'saving'} title="Relire depuis Notion">
          ↻
        </button>
        <button onClick={() => window.api.openExternal(mindmap.url)} title="Ouvrir la page dans Notion">
          Notion ↗
        </button>
      </div>
      {sync.status === 'error' && <div className="alert error canvas-alert">{sync.error.message}</div>}
      <div className="mindmap-body">
        <div
          className="canvas"
          ref={canvasRef}
          onDoubleClick={onCanvasDoubleClick}
          onPointerMove={(e) => {
            pointer.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerLeave={() => {
            pointer.current = null;
          }}
        >
          {nodes ? (
            <NodeEditorContext.Provider value={editor}>
              <EdgeEditorContext.Provider value={edgeEditor}>
                <ReactFlow<MindFlowNode, MindFlowEdge>
                  nodes={nodes}
                  edges={edges}
                  onNodesChange={onNodesChange}
                  onEdgesChange={onEdgesChange}
                  nodeTypes={nodeTypes}
                  edgeTypes={edgeTypes}
                  onNodeDoubleClick={onNodeDoubleClick}
                  onEdgeDoubleClick={(_, e) => startLabel(e.id)}
                  onNodeClick={onNodeClick}
                  onNodeDragStart={onNodeDragStart}
                  onNodeDragStop={onNodeDragStop}
                  onConnect={onConnect}
                  onBeforeDelete={onBeforeDelete}
                  onDelete={onDelete}
                  deleteKeyCode={['Delete', 'Backspace']}
                  zoomOnDoubleClick={false}
                  minZoom={0.1}
                  maxZoom={2.5}
                  fitViewOptions={FIT_OPTIONS}
                  proOptions={{ hideAttribution: true }}
                >
                  <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
                  <Controls showInteractive={false} />
                  <MiniMap pannable zoomable />
                  {!moving && !editingId && selected.length > 0 && <NodeStyleToolbar nodes={selected} actions={nodeActions} />}
                  {!moving && !editingEdgeId && selected.length === 0 && selectedEdges.length > 0 && (
                    <EdgeStyleToolbar edges={selectedEdges} actions={edgeActions} />
                  )}
                  <Panel position="bottom-center" className="canvas-help">
                    {nodes.length === 0 ? (
                      <b>Mindmap vide : double-clique sur le fond pour créer le premier nœud.</b>
                    ) : (
                      <details>
                        <summary>Raccourcis</summary>
                        <ul>
                          <li>
                            Double-clic sur le fond : nouveau nœud · <kbd>N</kbd> : post-it · <kbd>T</kbd> : texte (sous la souris)
                          </li>
                          <li><kbd>Tab</kbd> : ajouter un enfant au nœud sélectionné (aussi pendant la saisie du nom)</li>
                          <li><kbd>F2</kbd> ou <kbd>Entrée</kbd> : renommer · <kbd>Échap</kbd> : annuler la saisie</li>
                          <li>Sélectionner un nœud ou une flèche : barre de style au-dessus (forme, couleur, texte…)</li>
                          <li>Tirer un coin ou un bord d'un nœud sélectionné : le redimensionner</li>
                          <li>Tirer depuis le point bleu d'un nœud vers un autre : flèche · double-clic sur une flèche : son texte</li>
                          <li><kbd>Suppr</kbd> : supprimer la sélection (nœuds → corbeille Notion, ou flèches)</li>
                          <li><kbd>Maj</kbd> + glisser sur le fond : sélectionner plusieurs éléments</li>
                          <li>Double-clic sur un nœud : ouvrir sa page dans le panneau ; panneau ouvert, un clic suffit</li>
                          <li>Double-clic sur un texte : le modifier · <kbd>Échap</kbd> : fermer le panneau</li>
                        </ul>
                      </details>
                    )}
                  </Panel>
                </ReactFlow>
              </EdgeEditorContext.Provider>
            </NodeEditorContext.Provider>
          ) : (
            <p className="muted empty">Chargement de la mindmap…</p>
          )}
        </div>
        {peek && <PeekPanel url={peek.url} onClose={closePeek} />}
      </div>
    </div>
  );
}

function SyncBadge({ sync }: { sync: SyncState }) {
  if (sync.status === 'syncing') return <span className="muted">Synchronisation…</span>;
  if (sync.status === 'saving') return <span className="muted">Enregistrement…</span>;
  if (sync.status === 'error') return <span className="sync-error">{sync.error.code === 'network' ? 'Hors ligne' : 'Erreur de synchro'}</span>;
  return <span className="muted">À jour ({timeFmt.format(sync.at)})</span>;
}
