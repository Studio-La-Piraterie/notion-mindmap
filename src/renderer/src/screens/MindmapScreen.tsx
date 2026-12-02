import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChangeset,
  type EdgeTypes,
  type NodeChangeset,
  type NodeTypes,
  type OnBeforeDelete,
} from '@xyflow/react';
import type { AppError, MindmapNode, MindmapSummary, NodePosition } from '@shared/types';
import { panelUrl } from '@shared/notion-ids';
import { mergeEdges, mergeNodes, toFlow, type MindFlowNode } from '../canvas/flow';
import { MindNode, NodeEditorContext, type NodeEditor } from '../canvas/MindNode';
import { FloatingEdge } from '../canvas/FloatingEdge';
import { useMindmapSync, type SyncState } from '../canvas/useMindmapSync';
import { PeekPanel } from '../canvas/PeekPanel';
import {
  addLink,
  addNode,
  childPosition,
  draftNode,
  isTemp,
  moveNodes,
  newTempId,
  removeLinks,
  removeNodes,
  renameNode,
  replaceTemp,
  savedLinks,
} from '../canvas/editing';

const nodeTypes: NodeTypes = { mind: MindNode };
const edgeTypes: EdgeTypes = { floating: FloatingEdge };
const defaultEdgeOptions = { markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 } };
const timeFmt = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'short' });
/** Décalage pour qu'un nouveau nœud soit centré sur le point cliqué (taille approximative). */
const NEW_NODE_OFFSET = { x: 60, y: 18 };
const FIT_OPTIONS = { padding: 0.2, maxZoom: 1.2 };
/** Relecture plus fréquente pendant qu'une page est ouverte dans le panneau (titre modifié dans Notion). */
const PEEK_REFRESH_MS = 15_000;

type Props = { mindmap: MindmapSummary; onBack: () => void; onAuthError: (e: AppError) => void };

export function MindmapScreen(props: Props) {
  return (
    <ReactFlowProvider>
      <MindmapEditor {...props} />
    </ReactFlowProvider>
  );
}

function MindmapEditor({ mindmap, onBack, onAuthError }: Props) {
  const { data, sync, refresh, apply, save, current, hold } = useMindmapSync(mindmap.dataSourceId, onAuthError);
  const flow = useReactFlow<MindFlowNode, Edge>();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** Page affichée dans le panneau Notion (et le nœud correspondant). */
  const [peek, setPeek] = useState<{ url: string; nodeId: string } | null>(null);
  const graph = useMemo(() => (data ? toFlow(data.nodes, editingId, peek?.nodeId ?? null) : null), [data, editingId, peek?.nodeId]);

  /** Nœuds provisoires → parent choisi à la création ; provisoire → ID Notion une fois créé. */
  const draftParents = useRef(new Map<string, string | null>());
  const realIds = useRef(new Map<string, string>());

  // Nœuds et flèches contrôlés : React Flow y écrit sélection, glisser et tailles ; on les reconstruit à chaque changement de données.
  const [nodes, setNodes] = useState<MindFlowNode[] | null>(null);
  const [edges, setEdges] = useState<Edge[]>([]);
  useEffect(() => {
    if (!graph) return;
    setNodes((prev) => mergeNodes(graph.nodes, prev ?? [], realIds.current));
    setEdges((prev) => mergeEdges(graph.edges, prev));
  }, [graph]);
  const onNodesChange = useCallback((c: NodeChangeset<MindFlowNode>) => setNodes((ns) => (ns ? c.applyTo(ns) : ns)), []);
  const onEdgesChange = useCallback((c: EdgeChangeset<Edge>) => setEdges((es) => c.applyTo(es)), []);

  // Cadrage initial, une fois les nœuds mesurés (sinon les nœuds sans taille faussent le calcul).
  const initialized = useNodesInitialized();
  const fitted = useRef(false);
  useEffect(() => {
    if (initialized && !fitted.current) {
      fitted.current = true;
      void flow.fitView(FIT_OPTIONS);
    }
  }, [initialized, flow]);

  // Pendant la saisie d'un nom, une relecture n'écrase pas l'écran.
  useEffect(() => (editingId ? hold() : undefined), [editingId, hold]);

  const resolve = (id: string) => realIds.current.get(id) ?? id;

  // --- Créer ---------------------------------------------------------------------------

  const startDraft = useCallback(
    (x: number, y: number, parentId: string | null = null) => {
      const id = newTempId();
      draftParents.current.set(id, parentId);
      apply(addNode(draftNode(id, Math.round(x), Math.round(y)), parentId));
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
      startDraft(x, y, parentId);
    },
    [current, flow, startDraft],
  );

  const addAtCenter = () => {
    const r = canvasRef.current?.getBoundingClientRect();
    if (!r) return;
    const p = flow.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    startDraft(p.x - NEW_NODE_OFFSET.x, p.y - NEW_NODE_OFFSET.y);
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
            dataSourceId: mindmap.dataSourceId,
            name,
            x: n.x ?? 0,
            y: n.y ?? 0,
            parent: parentOk ? { id: parentId, links: savedLinks(d, parentId) } : null,
          });
        },
        (real) => {
          realIds.current.set(tempId, real.id);
          apply(replaceTemp(tempId, real));
        },
      );
    },
    [apply, current, mindmap.dataSourceId, save],
  );

  // --- Renommer ------------------------------------------------------------------------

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
    }),
    [addChild, apply, createInNotion, current, save],
  );

  const startRename = (id: string) => {
    if (!isTemp(id)) setEditingId(id);
  };

  // --- Déplacer ------------------------------------------------------------------------

  const releaseDrag = useRef<(() => void) | null>(null);
  const onNodeDragStart = () => {
    releaseDrag.current ??= hold();
  };
  const onNodeDragStop = (_: unknown, __: unknown, dragged: MindFlowNode[]) => {
    releaseDrag.current?.();
    releaseDrag.current = null;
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

  const onConnect = (c: Connection) => {
    const { source, target } = c;
    if (!source || !target || source === target || isTemp(source) || isTemp(target)) return;
    if (current()?.nodes.find((n) => n.id === source)?.links.includes(target)) return;
    apply(addLink(source, target));
    writeLinks(source);
  };

  // --- Supprimer -----------------------------------------------------------------------

  const onBeforeDelete: OnBeforeDelete<MindFlowNode, Edge> = async ({ nodes: ns, edges: es }) => {
    const real = ns.filter((n) => !isTemp(n.id));
    if (real.length) {
      const what = real.length === 1 ? `« ${real[0].data.node.name || 'Sans titre'} »` : `${real.length} nœuds`;
      if (!window.confirm(`Mettre ${what} à la corbeille Notion ?\n\nRécupérable depuis la corbeille de Notion (avec ses flèches).`)) return false;
    }
    return { nodes: real, edges: es };
  };

  const onDelete = ({ nodes: ns, edges: es }: { nodes: MindFlowNode[]; edges: Edge[] }) => {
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
      apply(removeLinks(source, targets));
      writeLinks(source);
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
    if (!n.data.editing) openNode(n.data.node);
  };
  const onNodeClick = (_: unknown, n: MindFlowNode) => {
    if (peek && !n.data.editing && n.id !== peek.nodeId) openNode(n.data.node);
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

  // --- Clavier : F2 / Entrée = renommer, Tab = ajouter un enfant ------------------------------

  const selected = (nodes ?? []).filter((n) => n.selected && !isTemp(n.id));
  const single = selected.length === 1 ? selected[0] : null;
  const hasSelection = selected.length > 0 || edges.some((e) => e.selected);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'Escape' && peek && !editingId) return closePeek();
      if (!single || editingId) return;
      if (e.key === 'F2' || e.key === 'Enter') {
        e.preventDefault();
        startRename(single.id);
      } else if (e.key === 'Tab') {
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
        <button onClick={addAtCenter} disabled={!nodes} title="Nouveau nœud (ou double-clic sur le fond)">
          + Nœud
        </button>
        <button onClick={() => single && addChild(single.id)} disabled={!single} title="Ajouter un enfant au nœud sélectionné (Tab)">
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
      <div className="canvas" ref={canvasRef} onDoubleClick={onCanvasDoubleClick}>
        {nodes ? (
          <NodeEditorContext.Provider value={editor}>
            <ReactFlow<MindFlowNode, Edge>
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              defaultEdgeOptions={defaultEdgeOptions}
              onNodeDoubleClick={onNodeDoubleClick}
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
              <Panel position="bottom-center" className="canvas-help">
                {nodes.length === 0 ? (
                  <b>Mindmap vide : double-clique sur le fond pour créer le premier nœud.</b>
                ) : (
                  <details>
                    <summary>Raccourcis</summary>
                    <ul>
                      <li>Double-clic sur le fond : nouveau nœud</li>
                      <li><kbd>Tab</kbd> : ajouter un enfant au nœud sélectionné (aussi pendant la saisie du nom)</li>
                      <li><kbd>F2</kbd> ou <kbd>Entrée</kbd> : renommer · <kbd>Échap</kbd> : annuler la saisie</li>
                      <li>Tirer depuis le point bleu d'un nœud vers un autre : flèche</li>
                      <li><kbd>Suppr</kbd> : supprimer la sélection (nœuds → corbeille Notion, ou flèches)</li>
                      <li><kbd>Maj</kbd> + glisser sur le fond : sélectionner plusieurs nœuds</li>
                      <li>Double-clic sur un nœud : ouvrir sa page dans le panneau ; panneau ouvert, un clic suffit</li>
                      <li><kbd>Échap</kbd> : fermer le panneau</li>
                    </ul>
                  </details>
                )}
              </Panel>
            </ReactFlow>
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
