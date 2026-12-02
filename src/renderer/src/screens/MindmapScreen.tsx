import { useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  type EdgeTypes,
  type NodeTypes,
} from '@xyflow/react';
import type { AppError, MindmapSummary } from '@shared/types';
import { toFlow, type FlowGraph, type MindFlowNode } from '../canvas/flow';
import { MindNode } from '../canvas/MindNode';
import { FloatingEdge } from '../canvas/FloatingEdge';
import { useMindmapSync, type SyncState } from '../canvas/useMindmapSync';

const nodeTypes: NodeTypes = { mind: MindNode };
const edgeTypes: EdgeTypes = { floating: FloatingEdge };
const defaultEdgeOptions = { markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 } };
const timeFmt = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'short' });

type Props = { mindmap: MindmapSummary; onBack: () => void; onAuthError: (e: AppError) => void };

export function MindmapScreen({ mindmap, onBack, onAuthError }: Props) {
  const { data, sync, refresh } = useMindmapSync(mindmap.dataSourceId, onAuthError);
  const graph = useMemo(() => (data ? toFlow(data.nodes) : null), [data]);

  return (
    <div className="mindmap-screen">
      <div className="canvas-bar">
        <button onClick={onBack}>← Mindmaps</button>
        <span className="canvas-title">
          {mindmap.icon ?? '🧠'} {mindmap.title}
        </span>
        <span className="spacer" />
        {graph && graph.unplaced > 0 && (
          <span className="muted" title="Nœuds ajoutés dans Notion sans X/Y : affichés en colonne à droite">
            {graph.unplaced} sans position
          </span>
        )}
        <SyncBadge sync={sync} />
        <button onClick={refresh} disabled={sync.status === 'syncing'} title="Relire depuis Notion">
          ↻
        </button>
        <button onClick={() => window.api.openExternal(mindmap.url)} title="Ouvrir la page dans le navigateur">
          Notion ↗
        </button>
      </div>
      {sync.status === 'error' && <div className="alert error canvas-alert">{sync.error.message}</div>}
      <div className="canvas">
        {graph ? (
          graph.nodes.length > 0 ? (
            <ReactFlowProvider>
              <Canvas graph={graph} />
            </ReactFlowProvider>
          ) : (
            <div className="empty">
              <p>Cette mindmap ne contient encore aucun nœud.</p>
            </div>
          )
        ) : (
          <p className="muted empty">Chargement de la mindmap…</p>
        )}
      </div>
    </div>
  );
}

function Canvas({ graph }: { graph: FlowGraph }) {
  // Double-clic : ouvre la page (ou la cible d'un raccourci) dans le navigateur, en attendant le panneau latéral (étape 4).
  const onNodeDoubleClick = (_: unknown, n: MindFlowNode) => {
    const node = n.data.node;
    window.api.openExternal(node.kind === 'shortcut' && node.target ? node.target : node.url);
  };
  return (
    <ReactFlow
      nodes={graph.nodes}
      edges={graph.edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      defaultEdgeOptions={defaultEdgeOptions}
      onNodeDoubleClick={onNodeDoubleClick}
      nodesDraggable={false}
      nodesConnectable={false}
      zoomOnDoubleClick={false}
      minZoom={0.1}
      maxZoom={2.5}
      fitView
      fitViewOptions={{ padding: 0.2, maxZoom: 1.2 }}
      proOptions={{ hideAttribution: true }}
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} />
      <Controls showInteractive={false} />
      <MiniMap pannable zoomable />
    </ReactFlow>
  );
}

function SyncBadge({ sync }: { sync: SyncState }) {
  if (sync.status === 'syncing') return <span className="muted">Synchronisation…</span>;
  if (sync.status === 'error') return <span className="sync-error">{sync.error.code === 'network' ? 'Hors ligne' : 'Erreur de synchro'}</span>;
  return <span className="muted">À jour ({timeFmt.format(sync.at)})</span>;
}
