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
  useReactFlowStoreApi,
  type Connection,
  type EdgeChangeset,
  type EdgeTypes,
  type NodeChangeset,
  type NodeTypes,
  type OnBeforeDelete,
  type ResizeParams,
  SelectionMode,
  ConnectionMode,
} from '@xyflow/react';
import type { AppError, MindmapNode, MindmapSummary, NodeCopy, NodePosition, PageHit, PresenceState, Result, ValueConflict } from '@shared/types';
import type { EdgeStylePatch, EdgeStyleSet, NodeStyle } from '@shared/styles';
import { panelUrl } from '@shared/notion-ids';
import { mergeEdges, mergeNodes, toFlow, type MindFlowEdge, type MindFlowNode } from '../canvas/flow';
import { MindNode, NodeEditorContext, type NodeEditor } from '../canvas/MindNode';
import { FrameNode } from '../canvas/FrameNode';
import { carried, frameAround, FRAME_SIZE, fullyInside, type Box } from '../canvas/frames';
import { clipText, copiesBounds, copyIds, draftFromCopy, DUPLICATE_GAP, placeCopies, toCopies } from '../canvas/clip';
import { EdgeEditorContext, FloatingEdge, type EdgeEditor } from '../canvas/FloatingEdge';
import { EdgeStyleToolbar, NodeStyleToolbar, type EdgeToolbarActions, type NodeToolbarActions } from '../canvas/StyleToolbar';
import { useMindmapSync, type SyncState } from '../canvas/useMindmapSync';
import { PeekPanel } from '../canvas/PeekPanel';
import { InboxButton, InboxPanel, useInbox } from '../canvas/InboxPanel';
import { ShortcutPicker } from '../canvas/ShortcutPicker';
import { ShortcutsHelp } from '../canvas/ShortcutsHelp';
import { PropsPanel, type PropsPanelActions } from '../canvas/PropsPanel';
import { plainId, PresenceBar, PresenceContext, viewersByNode } from '../canvas/Presence';
import { nodeValue, renamePropValues, schemaAfter, setSchema, type PropAction } from '../canvas/card';
import { EMPTY_SCHEMA, type MindmapSchema, type PropValue } from '@shared/props';
import {
  addLink,
  addNode,
  childPosition,
  conflictMessage,
  deleteConfirmText,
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
  styleEdges,
  styleNodes,
} from '../canvas/editing';

/** Champ « titre » d'un conflit (marqueur interne : une propriété peut s'appeler « Nom »). */
const TITLE_FIELD = '\u0000titre';
import { deleteStep, edgeStylesBefore, History, mapOpIds, opNodeIds, opPatch, styleBefore, type Op, type Step } from '../canvas/history';

const nodeTypes: NodeTypes = { mind: MindNode, frame: FrameNode };
const edgeTypes: EdgeTypes = { floating: FloatingEdge };
const timeFmt = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'short' });
/** Clic molette (1) ou clic droit (2) + glisser : déplacer la caméra. Clic gauche + glisser sur le fond : sélection. */
const PAN_BUTTONS = [1, 2];
const isMac = navigator.platform.toLowerCase().includes('mac');
/** Décalage pour qu'un nouveau nœud soit centré sur le point cliqué (taille approximative). */
const NEW_NODE_OFFSET = { x: 60, y: 18 };
const FIT_OPTIONS = { padding: 0.2, maxZoom: 1.2 };
const STICKY_SIZE = 160;

/** Dernière copie faite dans l'app (Ctrl+C) et le texte mis dans le presse-papiers pour elle. */
let lastClip: { text: string; items: NodeCopy[] } | null = null;

/** Nœud qui a une page à ouvrir et peut avoir des enfants (pas un texte libre ni un cadre). */
const hasPage = (n: MindmapNode) => n.kind === 'page' || n.kind === 'shortcut';

/** Boîte d'un nœud React Flow (taille mesurée, sinon fixée). */
const boxOf = (n: MindFlowNode): Box => ({
  id: n.id,
  x: n.position.x,
  y: n.position.y,
  width: n.measured?.width ?? n.width ?? 0,
  height: n.measured?.height ?? n.height ?? 0,
  frame: n.type === 'frame',
});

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
  /** Nœuds à sélectionner (seuls) au prochain affichage : ceux qu'on vient de coller ou dupliquer. */
  const selectNext = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!graph) return;
    setNodes((prev) => {
      const next = mergeNodes(graph.nodes, prev ?? [], realIds.current);
      const sel = selectNext.current;
      if (!sel || !next.some((n) => sel.has(n.id))) return next;
      selectNext.current = null;
      return next.map((n) => (n.selected === sel.has(n.id) ? n : { ...n, selected: sel.has(n.id) }));
    });
    setEdges((prev) => mergeEdges(graph.edges, prev));
  }, [graph]);
  // Sélection par zone : un cadre n'est pris que s'il est entièrement dans la zone (sinon sélectionner son contenu
  // le prendrait aussi). Pendant le glisser, les cadres sont laissés de côté ; à la fin, ceux qui sont dedans sont ajoutés.
  const store = useReactFlowStoreApi<MindFlowNode, MindFlowEdge>();
  const lastZone = useRef<Box | null>(null);
  useEffect(
    () =>
      store.selectionStore.subscribe(({ userSelectionRect: r }) => {
        if (!r) return;
        const [tx, ty, zoom] = store.viewportStore.getState().transform;
        lastZone.current = { id: '', x: (r.x - tx) / zoom, y: (r.y - ty) / zoom, width: r.width / zoom, height: r.height / zoom, frame: false };
      }),
    [store],
  );
  const onNodesChange = useCallback(
    (c: NodeChangeset<MindFlowNode>) => {
      if (store.selectionStore.getState().userSelectionRect) {
        const { nodeLookup } = store.nodesStore.getState();
        for (const ch of c.getByType('select')) if (ch.selected && nodeLookup.get(ch.id)?.type === 'frame') c.remove(ch);
      }
      setNodes((ns) => (ns ? c.applyTo(ns) : ns));
    },
    [store],
  );
  const onSelectionStart = () => {
    lastZone.current = null;
  };
  const onSelectionEnd = () => {
    const zone = lastZone.current;
    lastZone.current = null;
    if (!zone || !zone.width || !zone.height) return;
    setNodes((ns) => ns && ns.map((n) => (n.type === 'frame' && !n.selected && !isTemp(n.id) && fullyInside(boxOf(n), zone) ? { ...n, selected: true } : n)));
  };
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

  // --- Annuler / rétablir ----------------------------------------------------------------

  const history = useRef(new History());
  /** Re-rendu des boutons Annuler / Rétablir. */
  const [, setHistoryVersion] = useState(0);
  /** Derniers états des nœuds supprimés (réaffichés tout de suite si on annule). */
  const graveyard = useRef(new Map<string, MindmapNode>());
  /** Nœuds en cours de création dans Notion : on attend leur ID avant d'annuler quoi que ce soit. */
  const creating = useRef(new Set<string>());
  const record = (step: Step) => {
    history.current.record(step);
    setHistoryVersion((v) => v + 1);
  };
  const bury = (ids: string[]) => {
    const set = new Set(ids);
    for (const n of current()?.nodes ?? []) if (set.has(n.id)) graveyard.current.set(n.id, n);
  };

  /** Liens à écrire : jamais d'ID provisoire (nœud pas encore créé). */
  const linkDelta = (id: string, add: string[], remove: string[]) => {
    const a = add.filter((x) => !isTemp(x));
    const r = remove.filter((x) => !isTemp(x));
    return a.length || r.length ? window.api.updateLinks(id, a, r) : null;
  };
  const edgeStyleSet = (id: string, set: EdgeStyleSet) => {
    const clean = Object.fromEntries(Object.entries(set).filter(([k]) => !isTemp(k)));
    return Object.keys(clean).length ? window.api.patchEdgeStyles(dsId, id, clean) : null;
  };

  // --- Modifications en même temps -------------------------------------------------------
  // Notion est relu juste avant d'écrire un nom ou des valeurs : si quelqu'un d'autre les avait changés entre-temps,
  // notre version est écrite, un message prévient, et Ctrl+Z remet la sienne (pour une modification qu'on vient de faire).

  const [conflict, setConflict] = useState<string | null>(null);
  useEffect(() => {
    if (!conflict) return;
    const t = setTimeout(() => setConflict(null), 30_000);
    return () => clearTimeout(t);
  }, [conflict]);
  const viewersRef = useRef<ReadonlyMap<string, { name: string }[]>>(new Map());
  const onConflict = (id: string, fields: ValueConflict[], amend: boolean) => {
    if (!fields.length) return;
    const node = current()?.nodes.find((n) => n.id === id);
    const who = (viewersRef.current.get(plainId(id)) ?? []).map((p) => p.name);
    setConflict(conflictMessage(node?.name ?? '', fields.map((f) => (f.name === TITLE_FIELD ? { ...f, name: 'Nom' } : f)), who));
    if (!amend) return;
    const title = fields.find((f) => f.name === TITLE_FIELD);
    if (title) history.current.theirsOnUndo(id, { name: typeof title.theirs === 'string' ? title.theirs : '' });
    const values = Object.fromEntries(fields.filter((f) => f.name !== TITLE_FIELD).map((f) => [f.name, f.theirs]));
    if (Object.keys(values).length) history.current.theirsOnUndo(id, { values });
  };
  const writeRename = (id: string, name: string, base: string | undefined, amend: boolean) =>
    window.api.renameNode(id, name, base).then((r) => {
      if (r.ok && r.data.conflict !== null) onConflict(id, [{ name: TITLE_FIELD, theirs: r.data.conflict }], amend);
      return r;
    });
  const writeValues = (id: string, values: Record<string, PropValue>, base: Record<string, PropValue> | undefined, amend: boolean) =>
    window.api.setNodeValues(dsId, id, values, base).then((r) => {
      if (r.ok) {
        apply(setSchema(r.data.schema));
        onConflict(id, r.data.conflicts, amend);
      }
      return r;
    });

  const writeOp = (op: Op, amend = false): Promise<Result<unknown>> | null => {
    const d = current();
    const alive = new Set(d?.nodes.map((n) => n.id));
    switch (op.t) {
      case 'rename':
        return alive.has(op.id) ? writeRename(op.id, op.name, op.base, amend) : null;
      case 'move': {
        const ps = op.positions.filter((p) => alive.has(p.id));
        return ps.length ? window.api.moveNodes(ps) : null;
      }
      case 'style': {
        const ps = op.patches.filter((p) => alive.has(p.id));
        return ps.length ? window.api.styleNodes(dsId, ps) : null;
      }
      case 'links':
        return alive.has(op.id) ? linkDelta(op.id, op.add, op.remove) : null;
      case 'edgeStyles':
        return alive.has(op.id) ? edgeStyleSet(op.id, op.set) : null;
      case 'trash':
        return window.api.trashNodes(op.ids);
      case 'restore':
        return window.api.restoreNodes(op.ids);
      case 'values':
        return alive.has(op.id) ? writeValues(op.id, op.values, op.base, amend) : null;
    }
  };

  /** Schéma renvoyé par Notion après une écriture (options ajoutées, couleurs) : il remplace l'affichage local. */
  const keepSchema = <T extends { ok: boolean; data?: MindmapSchema }>(r: T): T => {
    if (r.ok && r.data) apply(setSchema(r.data));
    return r;
  };

  /** `amend` : modification qu'on vient d'enregistrer dans l'historique (pas un annuler / rétablir). */
  const runOps = (ops: Op[], amend = false) => {
    for (const raw of ops) {
      const op = mapOpIds(raw, resolve);
      if (opNodeIds(op).some(isTemp)) continue; // nœud jamais créé dans Notion
      if (op.t === 'trash') bury(op.ids);
      apply(opPatch(op, graveyard.current));
      save(() => writeOp(op, amend));
    }
  };

  /** Annuler juste après une création : on attend que Notion ait donné l'ID du nœud (une fraction de seconde). */
  const whenCreated = (f: () => void) => {
    if (creating.current.size) setTimeout(() => whenCreated(f), 100);
    else f();
  };
  const travel = (pick: () => Op[] | null) => {
    if (editingId || editingEdgeId || moving) return;
    whenCreated(() => {
      const ops = pick();
      if (!ops) return;
      runOps(ops);
      setHistoryVersion((v) => v + 1);
    });
  };
  const undo = () => travel(() => history.current.undo());
  const redo = () => travel(() => history.current.redo());

  // --- Créer ---------------------------------------------------------------------------

  const startDraft = useCallback(
    (x: number, y: number, parentId: string | null = null, kind: 'page' | 'text' | 'frame' = 'page', style: Partial<NodeStyle> = {}) => {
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

  /** Nouveau nœud, post-it, texte ou cadre : sous la souris (clavier) ou au centre du canva (bouton). */
  const addFree = (what: 'node' | 'sticky' | 'text' | 'frame', atPointer = false) => {
    const r = canvasRef.current?.getBoundingClientRect();
    if (!r) return;
    // Cadre avec des nœuds sélectionnés : il les entoure.
    const around = what === 'frame' ? frameAround(flow.getNodes().filter((n) => n.selected && !isTemp(n.id)).map(boxOf)) : null;
    // Le nouveau cadre est seul sélectionné (pas les nœuds qu'il entoure).
    if (what === 'frame') setNodes((ns) => ns && ns.map((n) => (n.selected ? { ...n, selected: false } : n)));
    if (around) return startDraft(around.x, around.y, null, 'frame', { width: around.width, height: around.height });
    const screen = atPointer && pointer.current ? pointer.current : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const p = flow.screenToFlowPosition(screen);
    if (what === 'sticky') {
      startDraft(p.x - STICKY_SIZE / 2, p.y - STICKY_SIZE / 2, null, 'page', { shape: 'sticky', width: STICKY_SIZE, height: STICKY_SIZE });
    } else if (what === 'text') {
      startDraft(p.x - 20, p.y - 14, null, 'text');
    } else if (what === 'frame') {
      startDraft(p.x - FRAME_SIZE.width / 2, p.y - FRAME_SIZE.height / 2, null, 'frame', { ...FRAME_SIZE });
    } else {
      startDraft(p.x - NEW_NODE_OFFSET.x, p.y - NEW_NODE_OFFSET.y);
    }
  };

  // --- Raccourcis vers des pages existantes -------------------------------------------------

  /** Fenêtre de recherche ouverte : où placer le raccourci, et le nœud dont il sera l'enfant. */
  const [picker, setPicker] = useState<{ x: number; y: number; parentId: string | null } | null>(null);

  const openPicker = (atPointer = false) => {
    // Un nœud sélectionné (pas un texte ni un cadre) : le raccourci devient son enfant, placé comme avec Tab.
    if (single && hasPage(single.data.node)) {
      const d = current();
      const parent = d?.nodes.find((n) => n.id === single.id);
      const rf = flow.getNode(single.id);
      if (d && parent && rf) return setPicker({ ...childPosition(d, parent, rf.position, rf.measured?.width ?? 150), parentId: single.id });
    }
    const r = canvasRef.current?.getBoundingClientRect();
    if (!r) return;
    const screen = atPointer && pointer.current ? pointer.current : { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const p = flow.screenToFlowPosition(screen);
    setPicker({ x: p.x - NEW_NODE_OFFSET.x, y: p.y - NEW_NODE_OFFSET.y, parentId: null });
  };

  /** Page choisie : le raccourci est créé tout de suite (son nom = le titre de la page, modifiable ensuite). */
  const pickShortcut = (hit: PageHit) => {
    if (!picker) return;
    setPicker(null);
    const id = newTempId();
    const name = hit.title.trim().slice(0, 2000) || 'Sans titre';
    draftParents.current.set(id, picker.parentId);
    apply(addNode({ ...draftNode(id, Math.round(picker.x), Math.round(picker.y), 'shortcut'), name, target: hit.url, icon: hit.icon }, picker.parentId));
    createInNotion(id, name);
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
      creating.current.add(tempId);
      // Annuler une création = mettre le nœud à la corbeille ; rétablir = l'en sortir (et le rattacher à son parent).
      record({
        undo: [{ t: 'trash', ids: [tempId] }],
        redo: [{ t: 'restore', ids: [tempId] }, ...(parentTemp ? [{ t: 'links' as const, id: parentTemp, add: [tempId], remove: [] }] : [])],
      });
      save(
        async () => {
          try {
            const d = current();
            const n = d?.nodes.find((x) => x.id === tempId);
            if (!d || !n) return null; // supprimé entre-temps
            // Le parent était peut-être lui-même provisoire : il a été créé juste avant (file d'attente ordonnée).
            const parentId = parentTemp ? resolve(parentTemp) : null;
            const parentOk = parentId && !isTemp(parentId) && d.nodes.some((x) => x.id === parentId);
            return await window.api.createNode({
              dataSourceId: dsId,
              name,
              x: n.x ?? 0,
              y: n.y ?? 0,
              parent: parentOk ? { id: parentId } : null,
              kind: n.kind,
              target: n.kind === 'shortcut' ? n.target : null,
              icon: n.kind === 'shortcut' ? n.icon : null,
            });
          } finally {
            // Juste avant `onSaved` (sans événement clavier entre les deux) : l'ID réel est connu quand on peut de nouveau annuler.
            creating.current.delete(tempId);
          }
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

  // --- Copier, coller, dupliquer ------------------------------------------------------------
  // Les copies reprennent nom, type, style, Description, Tags et propriétés, et les flèches entre nœuds copiés ;
  // pas le contenu des pages. Un cadre copié emporte ce qu'il contient.

  /** Copies des nœuds sélectionnés (positions du canva), ou null si rien à copier. */
  const selectionCopies = (): NodeCopy[] | null => {
    const d = current();
    const all = flow.getNodes().filter((n) => !isTemp(n.id));
    const ids = copyIds(all.filter((n) => n.selected).map((n) => n.id), all.map(boxOf));
    if (!d || !ids.length) return null;
    return toCopies(d.nodes, ids, new Map(all.map((n) => [n.id, n.position])));
  };
  const sizesOf = () => new Map(flow.getNodes().map((n) => [n.id, { width: n.measured?.width ?? 0, height: n.measured?.height ?? 0 }]));

  /** Crée les copies (déjà placées, clés provisoires) : affichées tout de suite, écrites dans Notion en un lot. */
  const insertCopies = (items: NodeCopy[]) => {
    if (!items.length) return;
    const keys = items.map((i) => i.key);
    for (const k of keys) creating.current.add(k);
    record({ undo: [{ t: 'trash', ids: keys }], redo: [{ t: 'restore', ids: keys }] });
    selectNext.current = new Set(keys);
    apply((d) => ({ ...d, nodes: [...d.nodes, ...items.map(draftFromCopy)] }));
    save(
      async () => {
        try {
          return await window.api.copyNodes(dsId, items);
        } finally {
          for (const k of keys) creating.current.delete(k);
        }
      },
      ({ nodes: real, schema }) => {
        apply(setSchema(schema));
        real.forEach((r, i) => {
          realIds.current.set(keys[i], r.id);
          apply(replaceTemp(keys[i], r));
        });
      },
    );
  };

  const copySelection = () => {
    const items = selectionCopies();
    if (!items) return false;
    const text = clipText(items);
    lastClip = { text, items };
    window.api.clipboardWrite(text);
    return true;
  };

  /** Ctrl+V : la dernière copie de l'app, centrée sous la souris (sinon au centre du canva) ; un texte venu d'ailleurs devient un texte libre. */
  const paste = async () => {
    const text = await window.api.clipboardRead();
    const r = canvasRef.current?.getBoundingClientRect();
    if (!r) return;
    const at = flow.screenToFlowPosition(pointer.current ?? { x: r.left + r.width / 2, y: r.top + r.height / 2 });
    if (lastClip && text === lastClip.text) {
      const box = copiesBounds(lastClip.items, sizesOf());
      insertCopies(placeCopies(lastClip.items, at.x - box.x - box.width / 2, at.y - box.y - box.height / 2, newTempId).items);
    } else if (text.trim()) {
      const name = text.replace(/\s+/g, ' ').trim().slice(0, 2000);
      insertCopies([{ key: newTempId(), name, kind: 'text', target: null, icon: null, x: Math.round(at.x - 20), y: Math.round(at.y - 14), color: null, shape: null, width: null, height: null, fontSize: null, values: {}, links: [], edgeStyles: {} }]);
    }
  };

  /** Ctrl+D : copie posée juste à droite de la sélection. */
  const duplicate = () => {
    const items = selectionCopies();
    if (!items) return;
    const box = copiesBounds(items, sizesOf());
    insertCopies(placeCopies(items, box.width + DUPLICATE_GAP, 0, newTempId).items);
  };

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
          // Nœud vide abandonné : rien n'est créé (un cadre sans titre s'appelle « Cadre »).
          const final = name || (node.kind === 'frame' ? 'Cadre' : '');
          if (!final) return apply(removeNodes([id]));
          apply(renameNode(id, final));
          createInNotion(id, final);
        } else if (name && name !== node.name) {
          record({ undo: [{ t: 'rename', id, name: node.name, base: name }], redo: [{ t: 'rename', id, name, base: node.name }] });
          apply(renameNode(id, name));
          save(() => writeRename(id, name, node.name, true));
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
      schema: data?.schema,
      resizeEnd(id, box: ResizeParams) {
        releaseResize.current?.();
        releaseResize.current = null;
        setMoving(false);
        if (isTemp(id)) return;
        const b = { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
        const d = current();
        if (d) record({ undo: [{ t: 'style', patches: styleBefore(d, [id], b) }], redo: [{ t: 'style', patches: [{ id, ...b }] }] });
        apply(resizeNode(id, b));
        save(() => window.api.styleNodes(dsId, [{ id, ...b }]));
      },
    }),
    [addChild, apply, createInNotion, current, dsId, hold, save, data?.schema],
  );

  const startRename = (id: string) => {
    if (!isTemp(id)) setEditingId(id);
  };

  // --- Déplacer ------------------------------------------------------------------------

  const releaseDrag = useRef<(() => void) | null>(null);
  /** Pendant le glisser d'un cadre : nœuds emportés → cadre qui les emporte, et positions de départ. */
  const carry = useRef<{ by: Map<string, string>; start: Map<string, { x: number; y: number }> } | null>(null);
  /** Alt + glisser : positions de départ des nœuds glissés (ils y reviennent, des copies sont posées à l'arrivée). */
  const altCopy = useRef<Map<string, { x: number; y: number }> | null>(null);
  const onNodeDragStart = (e: { altKey?: boolean }, __: unknown, dragged: MindFlowNode[]) => {
    releaseDrag.current ??= hold();
    setMoving(true);
    carry.current = null;
    altCopy.current = e.altKey ? new Map(flow.getNodes().map((n) => [n.id, { ...n.position }])) : null;
    document.body.classList.toggle('copy-drag', !!e.altKey);
    if (!dragged.some((n) => n.type === 'frame')) return;
    const all = flow.getNodes().filter((n) => !isTemp(n.id));
    const by = carried(dragged.map((n) => n.id), all.map(boxOf));
    if (!by.size) return;
    const start = new Map([...all, ...dragged].map((n) => [n.id, { ...n.position }]));
    carry.current = { by, start };
  };
  const onNodeDrag = (_: unknown, __: unknown, dragged: MindFlowNode[]) => {
    const c = carry.current;
    if (!c) return;
    const delta = new Map(dragged.map((n) => {
      const s = c.start.get(n.id) ?? n.position;
      return [n.id, { x: n.position.x - s.x, y: n.position.y - s.y }];
    }));
    setNodes((ns) =>
      ns &&
      ns.map((n) => {
        const frame = c.by.get(n.id);
        const d = frame && delta.get(frame);
        const s = c.start.get(n.id);
        return d && s ? { ...n, position: { x: s.x + d.x, y: s.y + d.y } } : n;
      }),
    );
  };
  const onNodeDragStop = (_: unknown, __: unknown, dragged: MindFlowNode[]) => {
    releaseDrag.current?.();
    releaseDrag.current = null;
    setMoving(false);
    const c = carry.current;
    carry.current = null;
    const moved = [...dragged, ...(c ? flow.getNodes().filter((n) => c.by.has(n.id)) : [])];
    const startAt = altCopy.current;
    altCopy.current = null;
    document.body.classList.remove('copy-drag');
    if (startAt) {
      // Alt + glisser : les originaux reviennent à leur place, leurs copies sont posées là où on a lâché.
      const d = current();
      const ids = moved.filter((n) => !isTemp(n.id)).map((n) => n.id);
      const items = d ? toCopies(d.nodes, ids, new Map(moved.map((n) => [n.id, n.position]))) : [];
      setNodes((ns) => ns && ns.map((n) => (startAt.has(n.id) && moved.some((m) => m.id === n.id) ? { ...n, position: startAt.get(n.id)! } : n)));
      insertCopies(placeCopies(items, 0, 0, newTempId).items);
      return;
    }
    const before = new Map(current()?.nodes.map((n) => [n.id, n]));
    const positions: NodePosition[] = moved
      .filter((n) => !isTemp(n.id))
      .map((n) => ({ id: n.id, x: Math.round(n.position.x), y: Math.round(n.position.y) }))
      .filter((p) => before.get(p.id)?.x !== p.x || before.get(p.id)?.y !== p.y);
    if (!positions.length) return;
    record({
      undo: [{ t: 'move', positions: positions.map((p) => ({ id: p.id, x: before.get(p.id)?.x ?? 0, y: before.get(p.id)?.y ?? 0 })) }],
      redo: [{ t: 'move', positions }],
    });
    apply(moveNodes(positions));
    save(() => window.api.moveNodes(positions));
  };

  // --- Relier --------------------------------------------------------------------------

  // Écritures par différence (ajouts / retraits, styles de certaines flèches) : Notion relit le nœud juste avant,
  // les changements faits entre-temps par quelqu'un d'autre sont gardés.
  const writeLinks = (from: string, add: string[], remove: string[]) => save(() => linkDelta(from, add, remove));
  const writeEdgeStyles = (from: string, set: EdgeStyleSet) => save(() => edgeStyleSet(from, set));

  const onConnect = (c: Connection) => {
    const { source, target } = c;
    if (!source || !target || source === target || isTemp(source) || isTemp(target)) return;
    if (current()?.nodes.find((n) => n.id === source)?.links.includes(target)) return;
    record({ undo: [{ t: 'links', id: source, add: [], remove: [target] }], redo: [{ t: 'links', id: source, add: [target], remove: [] }] });
    apply(addLink(source, target));
    writeLinks(source, [target], []);
  };

  // --- Supprimer -----------------------------------------------------------------------

  const onBeforeDelete: OnBeforeDelete<MindFlowNode, MindFlowEdge> = async ({ nodes: ns, edges: es }) => {
    const real = ns.filter((n) => !isTemp(n.id));
    // Question seulement pour les pages-nœuds (contenu écrit dedans) ; post-its, textes, raccourcis : Ctrl+Z suffit.
    const question = deleteConfirmText(real.map((n) => n.data.node));
    if (question && !window.confirm(question)) return false;
    return { nodes: real, edges: es };
  };

  const onDelete = ({ nodes: ns, edges: es }: { nodes: MindFlowNode[]; edges: MindFlowEdge[] }) => {
    const ids = ns.map((n) => n.id).filter((id) => !isTemp(id));
    const d = current();
    if (d) record(deleteStep(d, ids, es.filter((e) => !isTemp(e.source) && !isTemp(e.target))));
    bury(ids);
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
      writeLinks(source, [], targets);
      if (styled) writeEdgeStyles(source, Object.fromEntries(targets.map((t) => [t, null])));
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
    // Un texte libre ou le titre d'un cadre se modifie sur place ; les autres nœuds s'ouvrent dans le panneau.
    if (!hasPage(n.data.node)) startRename(n.id);
    else openNode(n.data.node);
  };
  const onNodeClick = (_: unknown, n: MindFlowNode) => {
    if (peek && !n.data.editing && hasPage(n.data.node) && n.id !== peek.nodeId) openNode(n.data.node);
  };
  const closePeek = useCallback(() => setPeek(null), []);

  // Changement de page dans le panneau ou fermeture : relecture immédiate (titre modifié dans Notion).
  const peekNode = peek?.nodeId;
  useEffect(() => {
    if (!peekNode) return;
    return () => {
      void refresh({ silent: true });
      // Image ajoutée ou changée dans la page : relue tout de suite, sans attendre la relecture régulière.
      if (!isTemp(peekNode)) void window.api.scanNodeImage(dsId, peekNode);
    };
  }, [peekNode, refresh, dsId]);

  // --- Styles (barres d'outils flottantes) ------------------------------------------------

  const selected = (nodes ?? []).filter((n) => n.selected && !isTemp(n.id));
  const selectedEdges = edges.filter((e) => e.selected && !isTemp(e.source) && !isTemp(e.target));
  const single = selected.length === 1 ? selected[0] : null;
  const hasSelection = selected.length > 0 || edges.some((e) => e.selected);

  // --- Fiche : panneau Propriétés ------------------------------------------------------------

  /** Panneau Propriétés ouvert (pour le nœud Page sélectionné seul). */
  const [propsOpen, setPropsOpen] = useState(false);
  const propsNode = single && single.data.node.kind === 'page' && !isTemp(single.id) ? single.data.node : null;
  // Menu déroulant : il se referme quand la sélection change.
  const propsNodeId = propsNode?.id ?? null;
  useEffect(() => setPropsOpen(false), [propsNodeId]);
  // Échap ferme d'abord le menu (avant React Flow, qui désélectionnerait le nœud) ; dans un champ, il annule la saisie.
  useEffect(() => {
    if (!propsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target as HTMLElement | null)?.closest('input, textarea, select')) return;
      e.stopPropagation();
      setPropsOpen(false);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [propsOpen]);

  const propsActions: PropsPanelActions = {
    setValues(values) {
      const id = propsNode?.id;
      const schema = current()?.schema ?? EMPTY_SCHEMA;
      const node = current()?.nodes.find((n) => n.id === id);
      if (!id || !node) return;
      const before: Record<string, PropValue> = {};
      for (const name of Object.keys(values)) {
        const type = name === 'Description' ? 'text' : name === 'Tags' ? 'multi_select' : (schema.props.find((p) => p.name === name)?.type ?? 'text');
        before[name] = nodeValue(node, name, type);
      }
      record({ undo: [{ t: 'values', id, values: before, base: values }], redo: [{ t: 'values', id, values, base: before }] });
      runOps([{ t: 'values', id, values, base: before }], true);
    },
    propAction(action: PropAction) {
      const schema = current()?.schema ?? EMPTY_SCHEMA;
      apply(setSchema(schemaAfter(schema, action)));
      if (action.t === 'rename') apply(renamePropValues(action.name, action.to));
      save(() => {
        switch (action.t) {
          case 'add':
            return window.api.addProperty(dsId, action.name, action.type).then(keepSchema);
          case 'rename':
            return window.api.updateProperty(dsId, action.name, { rename: action.to }).then(keepSchema);
          case 'hide':
            return window.api.updateProperty(dsId, action.name, { hidden: action.hidden }).then(keepSchema);
          case 'delete':
            return window.api.deleteProperty(dsId, action.name).then(keepSchema);
        }
      });
    },
    close: () => setPropsOpen(false),
  };

  // --- Qui est connecté ---------------------------------------------------------------------

  const [presence, setPresence] = useState<PresenceState | null>(null);
  useEffect(() => {
    setPresence(null);
    return window.api.onPresence((s) => plainId(s.dataSourceId) === plainId(dsId) && setPresence(s));
  }, [dsId]);
  const presenceNodeId = single && !isTemp(single.id) ? single.id : null;
  useEffect(() => window.api.setPresence({ dataSourceId: dsId, nodeId: presenceNodeId }), [dsId, presenceNodeId]);
  useEffect(() => () => window.api.setPresence(null), [dsId]);
  const viewers = useMemo(() => viewersByNode(presence?.status === 'ok' ? presence.people : []), [presence]);
  viewersRef.current = viewers;
  const nodeByPlain = useMemo(() => new Map((data?.nodes ?? []).map((n) => [plainId(n.id), n])), [data]);
  const locate = (plain: string) => {
    const n = nodeByPlain.get(plain);
    const internal = n && flow.getInternalNode(n.id);
    if (!internal) return;
    const { x, y } = internal.internals.positionAbsolute;
    void flow.setCenter(x + (internal.measured.width ?? 0) / 2, y + (internal.measured.height ?? 0) / 2, { zoom: flow.getZoom(), duration: 400 });
  };

  // --- Inbox (commentaires des pages) -------------------------------------------------------

  const [inboxOpen, setInboxOpen] = useState(false);
  const [notionMe, setNotionMe] = useState<string | null>(null);
  useEffect(() => {
    void window.api.getSettings().then((r) => r.ok && setNotionMe(r.data.notionUser?.id ?? null));
  }, []);
  // Les commentaires se lisent une fois la mindmap relue dans Notion (le processus principal connaît alors ses pages).
  const [synced, setSynced] = useState(false);
  useEffect(() => {
    if (sync.status === 'ok') setSynced(true);
  }, [sync.status]);
  const inbox = useInbox(dsId, synced, notionMe);
  const openFromInbox = (node: MindmapNode) => {
    openNode(node);
    // Centré une fois le panneau de la page ouvert (le canva a rétréci).
    setTimeout(() => locate(plainId(node.id)), 300);
  };

  // Images des fiches lues en arrière-plan : relecture (rapide) pour les afficher.
  useEffect(() => window.api.onImagesUpdated((id) => id === dsId && void refresh({ silent: true })), [dsId, refresh]);

  const nodeActions: NodeToolbarActions = {
    style(patch) {
      const ids = selected.map((n) => n.id);
      const d = current();
      if (!ids.length || !d) return;
      record({ undo: [{ t: 'style', patches: styleBefore(d, ids, patch) }], redo: [{ t: 'style', patches: ids.map((id) => ({ id, ...patch })) }] });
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
    properties: propsNode ? () => setPropsOpen((o) => !o) : undefined,
    propertiesOpen: propsOpen && !!propsNode,
    propertiesPanel: propsNode && <PropsPanel node={propsNode} schema={data?.schema ?? EMPTY_SCHEMA} actions={propsActions} />,
  };

  const styleEdgeList = (pairs: { source: string; target: string }[], patch: EdgeStylePatch) => {
    const d = current();
    if (!pairs.length || !d) return;
    const before = edgeStylesBefore(d, pairs);
    apply(styleEdges(pairs, patch));
    const after = edgeStylesBefore(current() ?? d, pairs);
    record({ undo: before, redo: after });
    for (const op of after) if (op.t === 'edgeStyles') writeEdgeStyles(op.id, op.set);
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

  /** Déplace la vue en suivant la souris jusqu'au relâchement du clic droit. */
  const panFrom = (x0: number, y0: number) => {
    const v0 = flow.getViewport();
    const move = (e: MouseEvent) => void flow.setViewport({ ...v0, x: v0.x + e.clientX - x0, y: v0.y + e.clientY - y0 });
    const stop = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', stop);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', stop);
  };

  // --- Clavier : F2 / Entrée = renommer, Tab = enfant, T = texte, N = post-it, F = cadre -----

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable="true"], .props-panel')) return;
      if (e.key === 'Escape' && peek && !editingId) return closePeek();
      if (e.key === 'Escape' && !editingId && !editingEdgeId && hasSelection) {
        // Échap : tout désélectionner.
        setNodes((ns) => ns && ns.map((n) => (n.selected ? { ...n, selected: false } : n)));
        setEdges((es) => es.map((x) => (x.selected ? { ...x, selected: false } : x)));
        return;
      }
      if ((isMac ? e.metaKey : e.ctrlKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'z' || key === 'y') {
          e.preventDefault();
          if (key === 'y' || e.shiftKey) redo();
          else undo();
        } else if ((key === 'c' || key === 'x' || key === 'd' || key === 'v') && !editingId && !editingEdgeId && nodes) {
          // Copier, couper, dupliquer, coller (dans un champ de saisie, ces touches gardent leur rôle habituel).
          e.preventDefault();
          if (key === 'v') void paste();
          else if (key === 'd') duplicate();
          else if (copySelection() && key === 'x') deleteSelected();
        } else if (key === 'a' && !editingId && !editingEdgeId) {
          // Ctrl+A : tous les nœuds (pas les nœuds en cours de création).
          e.preventDefault();
          setNodes((ns) => ns && ns.map((n) => ({ ...n, selected: !isTemp(n.id) })));
        }
        return;
      }
      if (editingId || editingEdgeId || !nodes || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 't' || key === 'n' || key === 'f') {
        e.preventDefault();
        return addFree(key === 't' ? 'text' : key === 'f' ? 'frame' : 'sticky', true);
      }
      if (key === 'r') {
        e.preventDefault();
        return openPicker(true);
      }
      if (key === 'p' && propsNode) {
        e.preventDefault();
        return setPropsOpen((o) => !o);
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
      } else if (e.key === 'Tab' && hasPage(single.data.node)) {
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
        <span className="canvas-title" title={mindmap.title}>
          {mindmap.icon ?? '🧠'} {mindmap.title}
        </span>
        <span className="toolbar-sep" />
        <button className="history-btn" onClick={undo} disabled={!history.current.canUndo} title="Annuler (Ctrl+Z)" aria-label="Annuler">
          ↶
        </button>
        <button className="history-btn" onClick={redo} disabled={!history.current.canRedo} title="Rétablir (Ctrl+Y)" aria-label="Rétablir">
          ↷
        </button>
        <span className="toolbar-sep" />
        <button onClick={() => addFree('node')} disabled={!nodes} title="Nouvelle page (ou double-clic sur le fond)">
          + Page
        </button>
        <button onClick={() => addFree('sticky')} disabled={!nodes} title="Nouveau post-it (N)">
          + Post-it
        </button>
        <button onClick={() => addFree('text')} disabled={!nodes} title="Texte libre sur le canva (T)">
          + Texte
        </button>
        <button onClick={() => addFree('frame')} disabled={!nodes} title="Cadre (F) ; autour des nœuds sélectionnés s'il y en a. Déplacer le cadre déplace ce qu'il contient.">
          + Cadre
        </button>
        <button
          onClick={() => openPicker()}
          disabled={!nodes}
          title="Raccourci vers une page Notion existante (R) ; enfant du nœud sélectionné s'il y en a un"
        >
          + Raccourci
        </button>
        <button onClick={() => single && addChild(single.id)} disabled={!single || !hasPage(single.data.node)} title="Ajouter un enfant au nœud sélectionné (Tab)">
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
        <InboxButton inbox={inbox} open={inboxOpen} onToggle={() => setInboxOpen((o) => !o)} />
        <PresenceBar state={presence} nodeName={(plain) => nodeByPlain.get(plain)?.name ?? null} onLocate={locate} />
        <SyncBadge sync={sync} />
        <button onClick={() => void refresh({ full: true })} disabled={sync.status === 'syncing' || sync.status === 'saving'} title="Relire depuis Notion">
          ↻
        </button>
        <button onClick={() => window.api.openExternal(mindmap.url)} title="Ouvrir la page dans Notion">
          Notion ↗
        </button>
      </div>
      {sync.status === 'error' && <div className="alert error canvas-alert">{sync.error.message}</div>}
      {conflict && (
        <div className="alert warn canvas-alert" role="status">
          <span>{conflict}</span>
          <button type="button" className="alert-close" title="Fermer" onClick={() => setConflict(null)}>
            ×
          </button>
        </div>
      )}
      <div className="mindmap-body">
        {inboxOpen && <InboxPanel inbox={inbox} nodeById={(id) => nodeByPlain.get(plainId(id))} onOpen={openFromInbox} onClose={() => setInboxOpen(false)} />}
        <div
          className="canvas"
          ref={canvasRef}
          onDoubleClick={onCanvasDoubleClick}
          // Clic molette : déplacer la vue, pas le défilement automatique du navigateur.
          onMouseDownCapture={(e) => {
            if (e.button === 1) e.preventDefault();
            // Clic droit sur un nœud ou une flèche : React Flow ne déplace pas la vue (zone « nopan »), on le fait ici.
            else if (e.button === 2 && (e.target as Element).closest('.nopan')) panFrom(e.clientX, e.clientY);
          }}
          // Le clic droit sert à déplacer la vue : pas de menu contextuel sur le canva.
          onContextMenu={(e) => {
            if (!(e.target as Element).closest('input, textarea')) e.preventDefault();
          }}
          onPointerMove={(e) => {
            pointer.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerLeave={() => {
            pointer.current = null;
          }}
        >
          {nodes ? (
            <NodeEditorContext.Provider value={editor}>
              <PresenceContext.Provider value={viewers}>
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
                  onSelectionStart={onSelectionStart}
                  onSelectionEnd={onSelectionEnd}
                  onNodeDragStart={onNodeDragStart}
                  onNodeDrag={onNodeDrag}
                  onNodeDragStop={onNodeDragStop}
                  onConnect={onConnect}
                  connectionMode={ConnectionMode.Loose}
                  onBeforeDelete={onBeforeDelete}
                  onDelete={onDelete}
                  deleteKeyCode={['Delete', 'Backspace']}
                  zoomOnDoubleClick={false}
                  panOnDrag={PAN_BUTTONS}
                  selectionOnDrag
                  selectionMode={SelectionMode.Partial}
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
                  {nodes.length === 0 ? (
                    <Panel position="bottom-center" className="canvas-help">
                      <b>Mindmap vide : double-clique sur le fond pour créer le premier nœud.</b>
                    </Panel>
                  ) : (
                    <Panel position="bottom-center" className="shortcuts-host">
                      <ShortcutsHelp />
                    </Panel>
                  )}
                </ReactFlow>
              </EdgeEditorContext.Provider>
              </PresenceContext.Provider>
            </NodeEditorContext.Provider>
          ) : (
            <p className="muted empty">Chargement de la mindmap…</p>
          )}
          {picker && (
            <ShortcutPicker
              dataSourceId={dsId}
              parentName={picker.parentId ? (current()?.nodes.find((n) => n.id === picker.parentId)?.name ?? null) : null}
              onPick={pickShortcut}
              onClose={() => setPicker(null)}
            />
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
  if (sync.status === 'offline')
    return (
      <span className="sync-error" title={`${sync.error.message}
Les modifications sont gardées et envoyées dès que Notion répond (laisse l'app ouverte).`}>
        {sync.error.code === 'busy' ? 'Notion indisponible' : 'Hors ligne'} · {sync.pending} modification{sync.pending > 1 ? 's' : ''} en attente
      </span>
    );
  if (sync.status === 'error') {
    const label = sync.error.code === 'network' ? 'Hors ligne' : sync.error.code === 'busy' ? 'Notion indisponible' : sync.error.code === 'timeout' ? 'Notion ne répond pas' : 'Erreur de synchro';
    return <span className="sync-error">{label}</span>;
  }
  return <span className="muted">À jour ({timeFmt.format(sync.at)})</span>;
}
