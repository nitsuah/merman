import { useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo, useContext, createContext } from 'react';
import {
  ReactFlow, Background, Controls, MiniMap,
  useNodesState, useEdgesState,
  useReactFlow, ReactFlowProvider, Panel,
  type Connection, type Edge, type Node,
  type NodeTypes, type EdgeTypes, type OnConnect,
  type OnNodesChange, type OnEdgesChange,
  BaseEdge, EdgeLabelRenderer, getBezierPath,
  type EdgeProps, type NodeChangeset, ConnectionMode, useNodesInitialized,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  MousePointer2, Plus, Copy, ZoomIn, ZoomOut, Maximize2, Trash2, GitBranch,
  Pencil, Unlink, ArrowLeftRight, LayoutGrid, CheckSquare, Clipboard, Grid3x3,
  AlignStartVertical, AlignCenterVertical, AlignEndVertical,
  AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
  AlignHorizontalSpaceAround, AlignVerticalSpaceAround, HelpCircle, Route, Spline,
} from 'lucide-react';

import { EditorContext, type Tool } from './EditorContext';
import { ContextMenu, type MenuEntry } from './ContextMenu';
import ServiceNode from './nodes/ServiceNode';
import SubgraphNode from './nodes/SubgraphNode';
import { diagramToFlow, flowToDiagram, edgeVisual, edgeMarkers, setLinkStyleProp, parseLinkStyle, NODE_W, NODE_H } from '../utils/diagramToFlow';
import { routeEdge, reconnectAnchors, ROUTE_MODES, type Rect, type RouteMode, type Side } from '../utils/routeEdge';
import type { ParsedDiagram, LineStyle, NodeShape, HeadKind } from '../utils/parseMermaid';
import { measuredSizes } from '../utils/retargetLayout';
import { buildSvg, svgToPng } from '../utils/exportSvg';

// ─── Edge kinds ──────────────────────────────────────────────────────────────

export const EDGE_KINDS: { id: string; label: string; lineStyle: LineStyle; arrowStart: boolean; arrowEnd: boolean; endHead?: HeadKind }[] = [
  { id: 'arrow',  label: '-->',  lineStyle: 'solid',  arrowStart: false, arrowEnd: true },
  { id: 'dotted', label: '-.->', lineStyle: 'dotted', arrowStart: false, arrowEnd: true },
  { id: 'thick',  label: '==>',  lineStyle: 'thick',  arrowStart: false, arrowEnd: true },
  { id: 'open',   label: '---',  lineStyle: 'solid',  arrowStart: false, arrowEnd: false },
  { id: 'bidir',  label: '<-->', lineStyle: 'solid',  arrowStart: true,  arrowEnd: true },
  { id: 'cross',  label: '--x',  lineStyle: 'solid',  arrowStart: false, arrowEnd: true, endHead: 'cross' },
  { id: 'circle', label: '--o',  lineStyle: 'solid',  arrowStart: false, arrowEnd: true, endHead: 'circle' },
  { id: 'invisible', label: '~~~', lineStyle: 'invisible', arrowStart: false, arrowEnd: false },
];

/** linkStyle colours offered in the edge menu (written as `linkStyle N stroke:...`). */
const EDGE_COLORS: { id: string; label: string; color?: string }[] = [
  { id: '', label: 'default' },
  { id: 'red', label: 'red', color: '#ef4444' },
  { id: 'orange', label: 'orange', color: '#f97316' },
  { id: 'green', label: 'green', color: '#22c55e' },
  { id: 'blue', label: 'blue', color: '#3b82f6' },
  { id: 'purple', label: 'purple', color: '#a855f7' },
];
const kindMatches = (k: typeof EDGE_KINDS[number], d: EdgeData) =>
  k.lineStyle === d.lineStyle && k.arrowStart === d.arrowStart && k.arrowEnd === d.arrowEnd
  && (k.endHead ?? 'arrow') === (d.endHead ?? 'arrow') && (d.startHead ?? 'arrow') === 'arrow';

const SHAPE_OPTS: { id: NodeShape; label: string }[] = [
  { id: 'rect', label: '[ ]' }, { id: 'round', label: '( )' }, { id: 'stadium', label: '([ ])' },
  { id: 'diamond', label: '{ }' }, { id: 'cylinder', label: '[( )]' }, { id: 'circle', label: '(( ))' },
  { id: 'hexagon', label: '{{ }}' }, { id: 'subroutine', label: '[[ ]]' },
];

type EdgeData = {
  lineStyle: LineStyle; arrowStart: boolean; arrowEnd: boolean; label?: string; manualHandles?: boolean;
  startHead?: HeadKind; endHead?: HeadKind; length?: number; linkStyle?: string;
};

function styledEdge(e: Edge, d: EdgeData, defaultStyle?: string): Edge {
  const data = { ...(e.data as EdgeData), ...d };
  if (data.lineStyle === 'invisible') { data.label = undefined; }
  return {
    ...e, data, label: data.lineStyle === 'invisible' ? undefined : e.label,
    style: edgeVisual(data.lineStyle, data.linkStyle, defaultStyle),
    ...edgeMarkers(data, defaultStyle),
  };
}

// ─── Routing context: node boxes + mode, shared by every edge ────────────────

const RouteContext = createContext<{ rects: Rect[]; mode: RouteMode }>({ rects: [], mode: 'smart' });
const ROUTE_KEY = 'merman-route';
const loadRouteMode = (): RouteMode => {
  try {
    const fromHash = /[#&]route=(\w+)/.exec(location.hash)?.[1];
    const v = (fromHash ?? localStorage.getItem(ROUTE_KEY)) as RouteMode | null;
    return v && ROUTE_MODES.includes(v) ? v : 'smart';
  } catch { return 'smart'; }
};
const ROUTE_LABEL: Record<RouteMode, string> = {
  smart: 'Edges: curved, routed around nodes when blocked',
  orthogonal: 'Edges: orthogonal routes around nodes',
  curved: 'Edges: plain curves (no routing)',
};

/** Custom x / o arrowheads referenced as markerStart/markerEnd ids. */
function MarkerDefs() {
  return (
    <svg style={{ position: 'absolute', width: 0, height: 0 }} aria-hidden>
      <defs>
        <marker id="merman-cross" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="11" markerHeight="11" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
          <path d="M1,1L9,9M9,1L1,9" stroke="#6b7280" strokeWidth="2" />
        </marker>
        <marker id="merman-circle" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="10" markerHeight="10" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
          <circle cx="5" cy="5" r="4" fill="#fff" stroke="#6b7280" strokeWidth="1.5" />
        </marker>
      </defs>
    </svg>
  );
}

export interface EditorApi {
  exportSvg: (opts?: { isDark?: boolean }) => string;
  exportPng: (scale?: number, opts?: { isDark?: boolean }) => Promise<string>;
  isReady: () => boolean;
}

// ─── Geometry helpers ────────────────────────────────────────────────────────

function getAbsPos(node: Node, all: Node[], depth = 0): { x: number; y: number } {
  if (!node.parentId || depth > 50) return node.position;
  const parent = all.find(n => n.id === node.parentId);
  if (!parent) return node.position;
  const p = getAbsPos(parent, all, depth + 1);
  return { x: p.x + node.position.x, y: p.y + node.position.y };
}
const sizeOf = (n: Node) => ({
  w: Number(n.measured?.width ?? n.width ?? n.style?.width ?? NODE_W),
  h: Number(n.measured?.height ?? n.height ?? n.style?.height ?? NODE_H),
});

// ─── Editable edge ───────────────────────────────────────────────────────────

const RECONNECT_RADIUS = 14;

function EditableEdge({
  id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition,
  label, style, markerStart, markerEnd, selected, data,
}: EdgeProps) {
  const { onEdgeLabelChange, isDark } = useContext(EditorContext);
  const { rects, mode } = useContext(RouteContext);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const probeRef = useRef<SVGGElement>(null);
  const invisible = (data as EdgeData | undefined)?.lineStyle === 'invisible';
  const [bezier, bx, by] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  const sp = sourcePosition as Side, tp = targetPosition as Side;
  const route = useMemo(
    () => routeEdge({ x: sourceX, y: sourceY }, sp, { x: targetX, y: targetY }, tp, rects, [source, target], invisible ? 'curved' : mode),
    [sourceX, sourceY, targetX, targetY, sp, tp, rects, source, target, mode, invisible],
  );
  const path = route.kind === 'orthogonal' ? route.path! : bezier;
  const anchors = useMemo(
    () => reconnectAnchors({ x: sourceX, y: sourceY }, sp, { x: targetX, y: targetY }, tp, route.points, RECONNECT_RADIUS),
    [sourceX, sourceY, targetX, targetY, sp, tp, route],
  );
  // On short edges the label would sit on top of both reconnect anchors: lift it off the line.
  const horizontalish = Math.abs(targetX - sourceX) >= Math.abs(targetY - sourceY);
  const lift = anchors.adjusted && label ? 20 : 0;
  const lx = (route.label?.x ?? bx) + (horizontalish ? 0 : lift), ly = (route.label?.y ?? by) - (horizontalish ? lift : 0);

  // Short edges: React Flow's two reconnect circles overlap; move them onto the path.
  useLayoutEffect(() => {
    const g = probeRef.current?.closest('.react-flow__edge');
    if (!g) return;
    const a = anchors;
    for (const [cls, p] of [['source', a.source], ['target', a.target]] as const) {
      const c = g.querySelector(`.react-flow__edgeupdater-${cls}`);
      if (!c) continue;
      c.setAttribute('cx', String(p.x)); c.setAttribute('cy', String(p.y)); c.setAttribute('r', String(a.r));
    }
    g.toggleAttribute('data-short', a.adjusted);
  });
  const commit = () => { setEditing(false); if (draft !== (label ?? '')) onEdgeLabelChange(id, draft.trim()); };
  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);
  const st = style as React.CSSProperties;

  return (
    <>
      <g ref={probeRef} data-route={route.kind} />
      <BaseEdge
        id={id} path={path} interactionWidth={18}
        style={{ ...st, stroke: selected ? '#6366f1' : st?.stroke, strokeWidth: Number(st?.strokeWidth ?? 1.5) + (selected ? 1 : 0) }}
        markerStart={markerStart as string} markerEnd={markerEnd as string}
      />
      <EdgeLabelRenderer>
        <div
          style={{ position: 'absolute', transform: `translate(-50%,-50%) translate(${lx}px,${ly}px)`, pointerEvents: anchors.adjusted && !label && !editing ? 'none' : 'all', zIndex: 10 }}
          className="nodrag nopan merman-edge-label"
          data-edge-id={id}
          onDoubleClick={e => { e.stopPropagation(); setDraft(String(label ?? '')); setEditing(true); }}
        >
          {editing ? (
            <input
              ref={inputRef} value={draft}
              onChange={e => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); e.stopPropagation(); }}
              style={{ border: '1px solid #6366f1', borderRadius: 4, padding: '2px 6px', fontSize: 11, background: '#fff', color: '#111', outline: 'none', minWidth: 90 }}
            />
          ) : invisible ? null : label ? (
            <div title="Double-click to edit" style={{ background: isDark ? 'rgba(31,41,55,.95)' : 'rgba(249,250,251,.95)', border: `1px solid ${selected ? '#6366f1' : isDark ? '#374151' : '#e5e7eb'}`, borderRadius: 4, padding: '1px 6px', fontSize: 11, color: isDark ? '#d1d5db' : '#4b5563', cursor: 'text', whiteSpace: 'nowrap' }}>
              {label as string}
            </div>
          ) : (
            // on short edges the empty hit-area would cover the reconnect anchors; use the menu's Edit Label there
            <div title="Double-click to add a label" style={{ width: 26, height: 16, cursor: 'text', borderRadius: 4, border: selected && !anchors.adjusted ? '1px dashed #6366f1' : 'none', pointerEvents: anchors.adjusted ? 'none' : undefined }} />
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

const NODE_TYPES: NodeTypes = { serviceNode: ServiceNode as never, subgraphNode: SubgraphNode as never };
const EDGE_TYPES: EdgeTypes = { editableEdge: EditableEdge as never };

// ─── Toolbar button ──────────────────────────────────────────────────────────

function ToolBtn({ active, onClick, title, children, isDark, testId }: {
  active?: boolean; onClick: () => void; title: string; isDark: boolean; children: React.ReactNode; testId?: string;
}) {
  const [hov, setHov] = useState(false);
  return (
    <button title={title} aria-label={title} onClick={onClick} data-testid={testId}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: 30, height: 30, borderRadius: 6, border: 'none', flexShrink: 0,
        background: active ? '#6366f1' : hov ? (isDark ? '#374151' : '#f3f4f6') : 'transparent',
        color: active ? '#fff' : isDark ? '#d1d5db' : '#374151',
        cursor: 'pointer', transition: 'background .1s, color .1s',
      }}
    >{children}</button>
  );
}
const Sep = (isDark: boolean) => <div style={{ width: 1, height: 20, background: isDark ? '#374151' : '#e5e7eb', margin: '0 2px', flexShrink: 0 }} />;

const SHORTCUTS: [string, string][] = [
  ['Drag from a node edge', 'Connect (snaps to nearest handle)'],
  ['Drag an edge end', 'Reconnect to another node/handle'],
  ['Double-click node / edge label', 'Edit label (\\n = line break)'],
  ['R', 'Reverse selected edge(s)'],
  ['T', 'Cycle arrow type on selected edge(s)'],
  ['Del / Backspace', 'Delete selection'],
  ['Shift + drag', 'Box-select'],
  ['Ctrl/⌘ + click', 'Add to selection'],
  ['Ctrl/⌘ + A', 'Select all'],
  ['Ctrl/⌘ + C / V', 'Copy / paste'],
  ['Ctrl/⌘ + Z', 'Undo'],
  ['Ctrl/⌘ + Shift + Z / Ctrl + Y', 'Redo'],
  ['G', 'Toggle snap to grid'],
  ['E', 'Cycle edge routing: smart → orthogonal → curved'],
  ['F', 'Fit view'],
  ['?', 'Toggle this help'],
  ['Right-click', 'Context menu (shapes, styles, arrow types)'],
];

// ─── Context menu state ──────────────────────────────────────────────────────

interface CMState { type: 'node' | 'edge' | 'pane'; x: number; y: number; canvasX?: number; canvasY?: number; targetId?: string }

// ─── Inner editor ────────────────────────────────────────────────────────────

interface Props { diagram: ParsedDiagram; isDark: boolean; onChange: (d: ParsedDiagram) => void; apiRef?: React.MutableRefObject<EditorApi | null> }

const diagramKey = (d: ParsedDiagram) =>
  JSON.stringify({ n: d.nodes, s: d.subgraphs, e: d.edges, l: d.layout, c: d.classDefs, st: d.styles, d: d.direction });

function VisualEditorInner({ diagram, isDark, onChange, apiRef }: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [tool, setTool] = useState<Tool>('select');
  const [cm, setCm] = useState<CMState | null>(null);
  const [snap, setSnap] = useState(false);
  const [routeMode, setRouteMode] = useState<RouteMode>(loadRouteMode);
  const cycleRoute = useCallback(() => setRouteMode(m => {
    const next = ROUTE_MODES[(ROUTE_MODES.indexOf(m) + 1) % ROUTE_MODES.length];
    try { localStorage.setItem(ROUTE_KEY, next); } catch { /* private mode */ }
    return next;
  }), []);
  const [help, setHelp] = useState(false);
  const rf = useReactFlow();

  const diagramRef = useRef(diagram);
  diagramRef.current = diagram;
  const clipboard = useRef<{ nodes: Node[]; edges: Edge[] }>({ nodes: [], edges: [] });
  const lastKey = useRef('');

  const uid = useCallback((prefix = 'node') => {
    const used = new Set(rf.getNodes().map(n => n.id).concat(rf.getEdges().map(e => e.id)));
    let k = 1; while (used.has(`${prefix}${k}`)) k++;
    return `${prefix}${k}`;
  }, [rf]);

  // ── Cursor CSS ────────────────────────────────────────────────────────────
  useEffect(() => {
    const el = document.createElement('style');
    el.id = 'rf-cursors';
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
  useEffect(() => {
    const el = document.getElementById('rf-cursors') as HTMLStyleElement | null;
    if (!el) return;
    const common = `.rf-wrap .react-flow__handle.connectingto,.rf-wrap .react-flow__handle.valid{background:#22c55e!important;opacity:1!important;transform:translate(-50%,-50%) scale(1.6)!important}
.rf-wrap .react-flow__handle-top.connectingto,.rf-wrap .react-flow__handle-top.valid{transform:translate(-50%,-50%) scale(1.6)!important}
.rf-wrap .react-flow__edgeupdater{cursor:move;}
.rf-wrap .react-flow__edge.selected .react-flow__edgeupdater{fill:#6366f1;fill-opacity:.35;stroke:#6366f1;}
.rf-wrap .react-flow__connection-path{stroke:#6366f1;stroke-width:2;stroke-dasharray:5 4}`;
    if (tool === 'addNode') {
      el.textContent = common + `.rf-wrap .react-flow__pane{cursor:crosshair!important}.rf-wrap .react-flow__node{cursor:default!important}`;
    } else if (tool === 'clone') {
      el.textContent = common + `.rf-wrap .react-flow__pane{cursor:default!important}.rf-wrap .react-flow__node{cursor:copy!important}`;
    } else {
      el.textContent = common + `.rf-wrap .react-flow__node{cursor:grab}.rf-wrap .react-flow__node.dragging{cursor:grabbing}.rf-wrap .react-flow__handle{cursor:crosshair!important}`;
    }
  }, [tool]);

  // ── Sync from diagram prop ────────────────────────────────────────────────
  useEffect(() => {
    const key = diagramKey(diagram);
    if (key === lastKey.current) return;
    lastKey.current = key;
    const { nodes: rfN, edges: rfE } = diagramToFlow(diagram);
    setNodes(rfN);
    setEdges(rfE);
  }, [diagram, setNodes, setEdges]);

  // Refit when the layout is regenerated (e.g. direction toggle)
  const prevDir = useRef(diagram.direction);
  useEffect(() => {
    if (prevDir.current !== diagram.direction) {
      prevDir.current = diagram.direction;
      setTimeout(() => rf.fitView({ duration: 300, padding: 0.12 }), 50);
    }
  }, [diagram.direction, rf]);

  // ── Push changes up ───────────────────────────────────────────────────────
  const pushChange = useCallback((ns: Node[], es: Edge[]) => {
    const d = flowToDiagram(ns, es, diagramRef.current);
    const key = diagramKey(d);
    if (key === lastKey.current) return;
    lastKey.current = key;
    onChange(d);
  }, [onChange]);

  /** Apply new nodes/edges to the canvas and serialize. */
  const commit = useCallback((ns: Node[], es: Edge[]) => {
    setNodes(ns); setEdges(es); pushChange(ns, es);
  }, [pushChange, setEdges, setNodes]);

  const mapEdges = useCallback((fn: (e: Edge) => Edge) => {
    commit(rf.getNodes(), rf.getEdges().map(fn));
  }, [commit, rf]);

  // ── Drag stop: re-parent service nodes, persist positions ────────────────
  const handleNodeDragStop = useCallback((_: unknown, _node: Node, dragged: Node[]) => {
    let all = rf.getNodes();
    for (const node of dragged ?? [_node]) {
      if (node.type !== 'serviceNode') continue;
      const cur = all.find(n => n.id === node.id)!;
      const abs = getAbsPos(cur, all);
      const { w, h } = sizeOf(cur);
      const cx = abs.x + w / 2, cy = abs.y + h / 2;
      const groups = all
        .filter(n => n.type === 'subgraphNode')
        .map(g => ({ g, p: getAbsPos(g, all), ...sizeOf(g) }))
        .filter(({ p, w: gw, h: gh }) => cx > p.x && cy > p.y && cx < p.x + gw && cy < p.y + gh)
        .sort((a, b) => a.w * a.h - b.w * b.h);
      const newParentId = groups[0]?.g.id;
      if (newParentId !== cur.parentId) {
        const pp = newParentId ? groups[0].p : { x: 0, y: 0 };
        all = all.map(n => n.id === cur.id
          ? { ...n, parentId: newParentId, position: { x: abs.x - pp.x, y: abs.y - pp.y } }
          : n);
        // React Flow requires parents before children
        const subs = all.filter(n => n.type === 'subgraphNode');
        const rest = all.filter(n => n.type !== 'subgraphNode');
        all = [...subs, ...rest];
      }
    }
    const ids = new Set((dragged ?? [_node]).map(n => n.id));
    all = all.map(n => ids.has(n.id) ? { ...n, position: { x: Math.round(n.position.x), y: Math.round(n.position.y) } } : n);
    commit(all, rf.getEdges());
  }, [rf, commit]);

  // ── Labels ────────────────────────────────────────────────────────────────
  const handleLabelChange = useCallback((id: string, label: string) => {
    commit(rf.getNodes().map(n => n.id === id ? { ...n, data: { ...n.data, label } } : n), rf.getEdges());
  }, [commit, rf]);

  const handleEdgeLabelChange = useCallback((id: string, label: string) => {
    mapEdges(e => e.id === id ? { ...e, label: label || undefined, data: { ...e.data, label: label || undefined } } : e);
  }, [mapEdges]);

  // ── Clone ─────────────────────────────────────────────────────────────────
  const handleCloneNode = useCallback((id: string) => {
    const ns = rf.getNodes();
    const src = ns.find(n => n.id === id); if (!src) return;
    const newId = uid(src.type === 'subgraphNode' ? 'group' : 'node');
    const clone: Node = { ...src, id: newId, position: { x: src.position.x + 40, y: src.position.y + 40 }, selected: false, data: { ...src.data } };
    commit([...ns, clone], rf.getEdges());
  }, [rf, uid, commit]);

  // ── Connect / reconnect ───────────────────────────────────────────────────
  const handleConnect: OnConnect = useCallback((conn: Connection) => {
    if (!conn.source || !conn.target || conn.source === conn.target) return;
    const k = EDGE_KINDS[0];
    const e = styledEdge({
      id: uid('e'), type: 'editableEdge', source: conn.source, target: conn.target,
      sourceHandle: conn.sourceHandle, targetHandle: conn.targetHandle, reconnectable: true,
    } as Edge, { lineStyle: k.lineStyle, arrowStart: k.arrowStart, arrowEnd: k.arrowEnd, manualHandles: true }, diagramRef.current.linkStyleDefault);
    commit(rf.getNodes(), [...rf.getEdges(), e]);
  }, [rf, uid, commit]);

  const handleReconnect = useCallback((oldEdge: Edge, conn: Connection) => {
    if (!conn.source || !conn.target) return;
    mapEdges(e => e.id === oldEdge.id
      ? { ...e, source: conn.source, target: conn.target, sourceHandle: conn.sourceHandle, targetHandle: conn.targetHandle, data: { ...e.data, manualHandles: true } }
      : e);
  }, [mapEdges]);

  // ── Edge ops ──────────────────────────────────────────────────────────────
  const reverseEdges = useCallback((ids: string[]) => {
    if (!ids.length) return;
    const set = new Set(ids);
    mapEdges(e => {
      if (!set.has(e.id)) return e;
      const d = e.data as EdgeData;
      return styledEdge({ ...e, source: e.target, target: e.source, sourceHandle: e.targetHandle, targetHandle: e.sourceHandle }, d, diagramRef.current.linkStyleDefault);
    });
  }, [mapEdges]);

  const setEdgeKind = useCallback((ids: string[], kindId: string | 'cycle') => {
    const set = new Set(ids);
    mapEdges(e => {
      if (!set.has(e.id)) return e;
      const d = e.data as EdgeData;
      let k = EDGE_KINDS.find(x => x.id === kindId);
      if (kindId === 'cycle') {
        // T skips `~~~`: it would drop the label; pick invisible from the menu instead
        const cyc = EDGE_KINDS.filter(x => x.id !== 'invisible');
        const cur = cyc.findIndex(x => kindMatches(x, d));
        k = cyc[(cur + 1) % cyc.length];
      }
      if (!k) return e;
      return styledEdge(e, { ...d, lineStyle: k.lineStyle, arrowStart: k.arrowStart, arrowEnd: k.arrowEnd, endHead: k.endHead, startHead: undefined }, diagramRef.current.linkStyleDefault);
    });
  }, [mapEdges]);

  const setEdgeColor = useCallback((ids: string[], color: string | undefined) => {
    const set = new Set(ids);
    mapEdges(e => {
      if (!set.has(e.id)) return e;
      const d = e.data as EdgeData;
      return styledEdge(e, { ...d, linkStyle: setLinkStyleProp(d.linkStyle, 'stroke', color) }, diagramRef.current.linkStyleDefault);
    });
  }, [mapEdges]);

  const autoRoute = useCallback((ids: string[]) => {
    const set = new Set(ids);
    mapEdges(e => set.has(e.id) ? { ...e, sourceHandle: null, targetHandle: null, data: { ...e.data, manualHandles: false } } : e);
  }, [mapEdges]);

  // ── Delete ────────────────────────────────────────────────────────────────
  const removeNodes = useCallback((ids: Set<string>, extraEdgeIds = new Set<string>()) => {
    // also remove children of deleted groups
    const all = rf.getNodes();
    let grew = true;
    while (grew) {
      grew = false;
      for (const n of all) if (n.parentId && ids.has(n.parentId) && !ids.has(n.id)) { ids.add(n.id); grew = true; }
    }
    const kept = all.filter(n => !ids.has(n.id));
    const es = rf.getEdges().filter(e => !extraEdgeIds.has(e.id) && !ids.has(e.source) && !ids.has(e.target));
    commit(kept, es);
  }, [rf, commit]);

  const deleteSelected = useCallback(() => {
    removeNodes(new Set(rf.getNodes().filter(n => n.selected).map(n => n.id)), new Set(rf.getEdges().filter(e => e.selected).map(e => e.id)));
  }, [rf, removeNodes]);

  const disconnectNode = useCallback((id: string) => {
    commit(rf.getNodes(), rf.getEdges().filter(e => e.source !== id && e.target !== id));
  }, [rf, commit]);

  // ── Classes & shapes ──────────────────────────────────────────────────────
  const applyClass = useCallback((nodeId: string, className: string) => {
    const defs = diagramRef.current.classDefs;
    commit(rf.getNodes().map(n => {
      if (n.id !== nodeId) return n;
      const current = (n.data.classNames as string[]) ?? [];
      const classNames = !className ? [] : current.includes(className) ? current.filter(c => c !== className) : [className];
      const styles: Record<string, string> = {};
      for (const c of classNames) {
        const def = defs.find(d => d.name === c);
        def?.rawStyles.split(/,(?![^(]*\))/).forEach(p => {
          const i = p.indexOf(':'); if (i < 0) return;
          const key = p.slice(0, i).trim(), val = p.slice(i + 1).trim();
          if (key === 'fill') styles.backgroundColor = val;
          else if (key === 'stroke') styles.borderColor = val;
          else if (key === 'stroke-width') styles.borderWidth = val;
          else if (key === 'color') styles.color = val;
          else if (key === 'stroke-dasharray') styles.borderStyle = 'dashed';
        });
      }
      return { ...n, data: { ...n.data, classNames, styles } };
    }), rf.getEdges());
  }, [rf, commit]);

  const applyShape = useCallback((nodeId: string, shape: string) => {
    commit(rf.getNodes().map(n => n.id === nodeId ? { ...n, data: { ...n.data, shape } } : n), rf.getEdges());
  }, [rf, commit]);

  // ── Add ───────────────────────────────────────────────────────────────────
  const addNodeAt = useCallback((cx: number, cy: number) => {
    const n: Node = { id: uid('node'), type: 'serviceNode', position: { x: cx, y: cy }, data: { label: 'New Node', shape: 'rect', classNames: [], styles: {} } };
    commit([...rf.getNodes(), n], rf.getEdges());
  }, [rf, uid, commit]);

  const addSubgraphAt = useCallback((cx: number, cy: number) => {
    const n: Node = {
      id: uid('group'), type: 'subgraphNode', position: { x: cx, y: cy },
      style: { width: 240, height: 160 }, width: 240, height: 160, zIndex: -1,
      data: { label: 'New Section', classNames: [], styles: {} },
    };
    const ns = rf.getNodes();
    commit([...ns.filter(x => x.type === 'subgraphNode'), n, ...ns.filter(x => x.type !== 'subgraphNode')], rf.getEdges());
  }, [rf, uid, commit]);

  // ── Align / distribute (absolute coords) ──────────────────────────────────
  const selectedNodes = nodes.filter(n => n.selected);
  const align = useCallback((mode: 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom' | 'hdist' | 'vdist') => {
    const all = rf.getNodes();
    const sel = all.filter(n => n.selected);
    if (sel.length < 2) return;
    const info = sel.map(n => ({ n, abs: getAbsPos(n, all), ...sizeOf(n) }));
    const minX = Math.min(...info.map(i => i.abs.x)), maxX = Math.max(...info.map(i => i.abs.x + i.w));
    const minY = Math.min(...info.map(i => i.abs.y)), maxY = Math.max(...info.map(i => i.abs.y + i.h));
    const target = new Map<string, { x: number; y: number }>();
    if (mode === 'hdist' || mode === 'vdist') {
      const horiz = mode === 'hdist';
      const sorted = [...info].sort((a, b) => horiz ? a.abs.x - b.abs.x : a.abs.y - b.abs.y);
      const total = sorted.reduce((s, i) => s + (horiz ? i.w : i.h), 0);
      const gap = ((horiz ? maxX - minX : maxY - minY) - total) / (sorted.length - 1);
      let cur = horiz ? minX : minY;
      for (const i of sorted) {
        target.set(i.n.id, horiz ? { x: cur, y: i.abs.y } : { x: i.abs.x, y: cur });
        cur += (horiz ? i.w : i.h) + gap;
      }
    } else {
      for (const i of info) {
        let { x, y } = i.abs;
        if (mode === 'left') x = minX;
        if (mode === 'right') x = maxX - i.w;
        if (mode === 'hcenter') x = (minX + maxX) / 2 - i.w / 2;
        if (mode === 'top') y = minY;
        if (mode === 'bottom') y = maxY - i.h;
        if (mode === 'vcenter') y = (minY + maxY) / 2 - i.h / 2;
        target.set(i.n.id, { x, y });
      }
    }
    commit(all.map(n => {
      const t = target.get(n.id);
      if (!t) return n;
      const parent = n.parentId ? all.find(p => p.id === n.parentId) : undefined;
      const pp = parent ? getAbsPos(parent, all) : { x: 0, y: 0 };
      return { ...n, position: { x: Math.round(t.x - pp.x), y: Math.round(t.y - pp.y) } };
    }), rf.getEdges());
  }, [rf, commit]);

  // ── Paste ─────────────────────────────────────────────────────────────────
  const paste = useCallback((at?: { x: number; y: number }) => {
    const { nodes: cn, edges: ce } = clipboard.current;
    if (!cn.length) return;
    const ns = rf.getNodes();
    const used = new Set(ns.map(n => n.id).concat(rf.getEdges().map(e => e.id)));
    const fresh = (p: string) => { let k = 1; while (used.has(`${p}${k}`)) k++; used.add(`${p}${k}`); return `${p}${k}`; };
    const idMap = new Map<string, string>();
    const pasted = cn.map(n => {
      const nid = fresh(n.type === 'subgraphNode' ? 'group' : 'node'); idMap.set(n.id, nid);
      const pos = at ? { x: at.x + (n.position.x - cn[0].position.x), y: at.y + (n.position.y - cn[0].position.y) } : { x: n.position.x + 40, y: n.position.y + 40 };
      const keepParent = n.parentId && idMap.has(n.parentId) ? idMap.get(n.parentId) : at ? undefined : n.parentId;
      return { ...n, id: nid, position: pos, parentId: keepParent, selected: true, data: { ...n.data } };
    });
    const pe = ce.filter(e => idMap.has(e.source) && idMap.has(e.target))
      .map(e => ({ ...e, id: fresh('e'), source: idMap.get(e.source)!, target: idMap.get(e.target)!, selected: false }));
    const merged = [...ns.map(n => ({ ...n, selected: false })), ...pasted];
    commit([...merged.filter(n => n.type === 'subgraphNode'), ...merged.filter(n => n.type !== 'subgraphNode')],
      [...rf.getEdges().map(e => ({ ...e, selected: false })), ...pe]);
  }, [rf, commit]);

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const h = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) return;
      const mod = ev.metaKey || ev.ctrlKey;
      const selEdges = rf.getEdges().filter(e => e.selected).map(e => e.id);
      if (ev.key === 'Escape') { setCm(null); setTool('select'); setHelp(false); }
      else if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); deleteSelected(); }
      else if (mod && ev.key.toLowerCase() === 'c') {
        const ns = rf.getNodes();
        clipboard.current = { nodes: ns.filter(n => n.selected), edges: rf.getEdges().filter(e => {
          const sel = new Set(ns.filter(n => n.selected).map(n => n.id));
          return sel.has(e.source) && sel.has(e.target);
        }) };
      }
      else if (mod && ev.key.toLowerCase() === 'v') { ev.preventDefault(); paste(); }
      else if (mod && ev.key.toLowerCase() === 'a') {
        ev.preventDefault();
        setNodes(ns => ns.map(n => ({ ...n, selected: true })));
      }
      else if (mod) return; // leave Ctrl+Z etc. to App
      else if (ev.key === 'r' || ev.key === 'R') reverseEdges(selEdges);
      else if (ev.key === 't' || ev.key === 'T') { if (selEdges.length) setEdgeKind(selEdges, 'cycle'); }
      else if (ev.key === 'g' || ev.key === 'G') setSnap(s => !s);
      else if (ev.key === 'e' || ev.key === 'E') cycleRoute();
      else if (ev.key === 'f' || ev.key === 'F') rf.fitView({ duration: 300, padding: 0.12 });
      else if (ev.key === '?') setHelp(h => !h);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [rf, deleteSelected, paste, reverseEdges, setEdgeKind, setNodes, cycleRoute]);

  // ── Pane click: add node / close menu ─────────────────────────────────────
  const handlePaneClick = useCallback((ev: React.MouseEvent) => {
    setCm(null);
    if (tool !== 'addNode') return;
    const p = rf.screenToFlowPosition({ x: ev.clientX, y: ev.clientY });
    addNodeAt(p.x - NODE_W / 2, p.y - 20);
  }, [tool, rf, addNodeAt]);

  // ── Context menus ─────────────────────────────────────────────────────────
  const handleNodeCtx = useCallback((ev: React.MouseEvent, node: Node) => {
    ev.preventDefault(); ev.stopPropagation();
    setCm({ type: 'node', x: ev.clientX, y: ev.clientY, targetId: node.id });
  }, []);
  const handleEdgeCtx = useCallback((ev: React.MouseEvent, edge: Edge) => {
    ev.preventDefault(); ev.stopPropagation();
    setCm({ type: 'edge', x: ev.clientX, y: ev.clientY, targetId: edge.id });
  }, []);
  const handlePaneCtx = useCallback((ev: React.MouseEvent | MouseEvent) => {
    ev.preventDefault();
    const p = rf.screenToFlowPosition({ x: ev.clientX, y: ev.clientY });
    setCm({ type: 'pane', x: ev.clientX, y: ev.clientY, canvasX: p.x, canvasY: p.y });
  }, [rf]);

  const cmEntries = useMemo((): MenuEntry[] => {
    if (!cm) return [];
    if (cm.type === 'node') {
      const nodeId = cm.targetId!;
      const node = nodes.find(n => n.id === nodeId);
      const isGroup = node?.type === 'subgraphNode';
      const curClasses = (node?.data.classNames as string[]) ?? [];
      const curShape = (node?.data.shape as string) ?? 'rect';
      return [
        {
          label: 'Edit Label', icon: <Pencil size={13} />, shortcut: 'dbl-click',
          onClick: () => {
            const el = document.querySelector(`.react-flow__node[data-id="${CSS.escape(nodeId)}"] [data-shape], .react-flow__node[data-id="${CSS.escape(nodeId)}"] > div > div:last-child`) as HTMLElement | null;
            el?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
          },
        },
        { label: 'Clone (no connections)', icon: <Copy size={13} />, onClick: () => handleCloneNode(nodeId) },
        ...(!isGroup ? [{ kind: 'sep' } as MenuEntry, {
          kind: 'chips', label: 'Shape',
          options: SHAPE_OPTS.map(s => ({ id: s.id, label: s.label, active: curShape === s.id })),
          onSelect: (id: string) => applyShape(nodeId, id),
        } as MenuEntry] : []),
        { kind: 'sep' },
        {
          kind: 'chips', label: 'Style',
          options: [
            { id: '', label: 'none', active: curClasses.length === 0 },
            ...diagram.classDefs.map(d => ({
              id: d.name, label: diagram.legend?.[d.name] ?? d.name, active: curClasses.includes(d.name),
              dot: /stroke:\s*([^,;]+)/.exec(d.rawStyles)?.[1],
            })),
          ],
          onSelect: (id) => applyClass(nodeId, id),
        },
        { kind: 'sep' },
        { label: 'Disconnect All', icon: <Unlink size={13} />, onClick: () => disconnectNode(nodeId) },
        { label: isGroup ? 'Delete Section (and contents)' : 'Delete Node', icon: <Trash2 size={13} />, danger: true, shortcut: '⌫', onClick: () => removeNodes(new Set([nodeId])) },
      ];
    }
    if (cm.type === 'edge') {
      const edgeId = cm.targetId!;
      const edge = edges.find(e => e.id === edgeId);
      const d = (edge?.data ?? {}) as EdgeData;
      return [
        {
          label: 'Edit Label', icon: <Pencil size={13} />, shortcut: 'dbl-click',
          onClick: () => {
            const el = document.querySelector(`.merman-edge-label[data-edge-id="${CSS.escape(edgeId)}"]`) as HTMLElement | null;
            el?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
          },
        },
        { label: 'Reverse Direction', icon: <ArrowLeftRight size={13} />, shortcut: 'R', onClick: () => reverseEdges([edgeId]) },
        {
          kind: 'chips', label: 'Arrow type (T cycles)',
          options: EDGE_KINDS.map(k => ({ id: k.id, label: k.label, active: kindMatches(k, d) })),
          onSelect: (id) => setEdgeKind([edgeId], id),
        },
        ...(d.lineStyle !== 'invisible' ? [{
          kind: 'chips', label: 'Colour (linkStyle)',
          options: EDGE_COLORS.map(c => {
            const cur = parseLinkStyle(d.linkStyle).stroke;
            return { id: c.id, label: c.label, dot: c.color, active: c.color ? cur === c.color : !cur };
          }),
          onSelect: (id: string) => setEdgeColor([edgeId], EDGE_COLORS.find(c => c.id === id)?.color),
        } as MenuEntry] : []),
        { label: 'Auto-route Handles', icon: <Route size={13} />, disabled: !d.manualHandles, onClick: () => autoRoute([edgeId]) },
        { kind: 'sep' },
        { label: 'Delete Connection', icon: <Trash2 size={13} />, danger: true, shortcut: '⌫', onClick: () => commit(rf.getNodes(), rf.getEdges().filter(e => e.id !== edgeId)) },
      ];
    }
    const cx = cm.canvasX ?? 0, cy = cm.canvasY ?? 0;
    return [
      { label: 'Add Node Here', icon: <Plus size={13} />, onClick: () => addNodeAt(cx, cy) },
      { label: 'Add Section Here', icon: <LayoutGrid size={13} />, onClick: () => addSubgraphAt(cx, cy) },
      { kind: 'sep' },
      { label: 'Paste', icon: <Clipboard size={13} />, shortcut: '⌘V', disabled: !clipboard.current.nodes.length, onClick: () => paste({ x: cx, y: cy }) },
      { kind: 'sep' },
      { label: 'Select All', icon: <CheckSquare size={13} />, shortcut: '⌘A', onClick: () => setNodes(ns => ns.map(n => ({ ...n, selected: true }))) },
      { label: 'Fit View', icon: <Maximize2 size={13} />, shortcut: 'F', onClick: () => rf.fitView({ duration: 300, padding: 0.12 }) },
    ];
  }, [cm, nodes, edges, diagram.classDefs, diagram.legend, handleCloneNode, applyClass, applyShape, disconnectNode, removeNodes, reverseEdges, setEdgeKind, setEdgeColor, autoRoute, addNodeAt, addSubgraphAt, paste, rf, commit, setNodes]);

  // ── Change wrappers ───────────────────────────────────────────────────────
  const wrappedNodesChange: OnNodesChange<Node> = useCallback((changes: NodeChangeset<Node>) => {
    const resizeEnd = changes.toArray().some(c => c.type === 'dimensions' && 'resizing' in c && c.resizing === false);
    onNodesChange(changes);
    if (resizeEnd) setTimeout(() => pushChange(rf.getNodes(), rf.getEdges()), 0);
  }, [onNodesChange, pushChange, rf]);

  const wrappedEdgesChange: OnEdgesChange<Edge> = useCallback((changes) => {
    onEdgesChange(changes);
  }, [onEdgesChange]);

  // ── Auto handles: pick the facing sides for edges without manual handles ──
  const renderEdges = useMemo(() => {
    const byId = new Map(nodes.map(n => [n.id, n]));
    for (const n of nodes) if (n.measured?.width) measuredSizes.set(n.id, { w: n.measured.width, h: n.measured.height ?? NODE_H });
    return edges.map(e => {
      if ((e.data as EdgeData)?.manualHandles && e.sourceHandle && e.targetHandle) return e;
      const s = byId.get(e.source), t = byId.get(e.target);
      if (!s || !t) return e;
      const sa = getAbsPos(s, nodes), ta = getAbsPos(t, nodes);
      const ss = sizeOf(s), tsz = sizeOf(t);
      const dx = (ta.x + tsz.w / 2) - (sa.x + ss.w / 2);
      const dy = (ta.y + tsz.h / 2) - (sa.y + ss.h / 2);
      const horiz = Math.abs(dx) > Math.abs(dy);
      const sourceHandle = horiz ? (dx > 0 ? 'r' : 'l') : (dy > 0 ? 'b' : 't');
      const targetHandle = horiz ? (dx > 0 ? 'l' : 'r') : (dy > 0 ? 't' : 'b');
      return { ...e, sourceHandle, targetHandle };
    });
  }, [nodes, edges]);

  // ── Node boxes for edge routing (absolute coords) ──
  const routeCtx = useMemo(() => {
    const rects: Rect[] = nodes
      .filter(n => n.type === 'serviceNode' && !n.hidden)
      .map(n => { const p = getAbsPos(n, nodes); const sz = sizeOf(n); return { id: n.id, x: p.x, y: p.y, w: sz.w, h: sz.h }; });
    return { rects, mode: routeMode };
  }, [nodes, routeMode]);

  // ── Export / headless API ──────────────────────────────────────────────────
  const nodesInitialized = useNodesInitialized();
  const settledRef = useRef(false);
  useEffect(() => {
    if (!nodesInitialized) { settledRef.current = false; return; }
    const t = setTimeout(() => { settledRef.current = true; }, 150);
    return () => clearTimeout(t);
  }, [nodesInitialized, nodes, edges]);
  useEffect(() => {
    if (!apiRef) return;
    const root = () => document.querySelector('.rf-wrap') ?? document;
    apiRef.current = {
      exportSvg: (o) => buildSvg(rf.getNodes(), rf.getEdges(), root(), { isDark: o?.isDark ?? isDark }),
      exportPng: (scale = 2, o) => svgToPng(buildSvg(rf.getNodes(), rf.getEdges(), root(), { isDark: o?.isDark ?? isDark }), scale),
      isReady: () => settledRef.current && rf.getNodes().every(n => !!n.measured?.width),
    };
  }, [apiRef, rf, isDark]);

  const ctx = useMemo(() => ({ tool, isDark, onLabelChange: handleLabelChange, onEdgeLabelChange: handleEdgeLabelChange, onCloneNode: handleCloneNode }),
    [tool, isDark, handleLabelChange, handleEdgeLabelChange, handleCloneNode]);

  const panelBg = isDark ? 'rgba(17,24,39,.95)' : '#fff';
  const panelBdr = isDark ? '#374151' : '#e5e7eb';
  const canvasBg = isDark ? '#0d1117' : '#f8fafc';
  const gridCol = isDark ? '#1a2233' : '#e2e5e9';
  const T = (p: { active?: boolean; onClick: () => void; title: string; children: React.ReactNode; testId?: string }) => <ToolBtn {...p} isDark={isDark} />;
  const toolbarStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: 2, background: panelBg, border: `1px solid ${panelBdr}`,
    borderRadius: 8, padding: '4px 6px', boxShadow: isDark ? '0 4px 12px rgba(0,0,0,.5)' : '0 2px 8px rgba(0,0,0,.08)',
    backdropFilter: 'blur(8px)', userSelect: 'none', flexWrap: 'wrap',
  };

  return (
    <EditorContext.Provider value={ctx}>
     <RouteContext.Provider value={routeCtx}>
      <div className="rf-wrap" style={{ width: '100%', height: '100%' }}>
        <MarkerDefs />
        <ReactFlow
          nodes={nodes} edges={renderEdges}
          onNodesChange={wrappedNodesChange}
          onEdgesChange={wrappedEdgesChange}
          onConnect={handleConnect}
          onReconnect={handleReconnect}
          edgesReconnectable
          reconnectRadius={RECONNECT_RADIUS}
          connectionRadius={36}
          connectionMode={ConnectionMode.Loose}
          onNodeDragStop={handleNodeDragStop}
          onPaneClick={handlePaneClick}
          onNodeContextMenu={handleNodeCtx as never}
          onEdgeContextMenu={handleEdgeCtx as never}
          onPaneContextMenu={handlePaneCtx as never}
          nodeTypes={NODE_TYPES} edgeTypes={EDGE_TYPES}
          defaultEdgeOptions={{ type: 'editableEdge' }}
          fitView fitViewOptions={{ padding: 0.12 }}
          snapToGrid={snap} snapGrid={[16, 16]}
          nodesDraggable={tool === 'select'}
          nodesConnectable={tool === 'select'}
          elementsSelectable={tool === 'select'}
          panOnDrag={tool !== 'addNode'}
          selectionKeyCode="Shift"
          multiSelectionKeyCode={['Meta', 'Control']}
          deleteKeyCode={null}
          minZoom={0.1}
          style={{ background: canvasBg }}
          forceColorMode={isDark ? 'dark' : 'light'}
        >
          <Background color={gridCol} gap={snap ? 16 : 24} size={snap ? 1.5 : 1} />
          <Controls showInteractive={false} style={{ background: panelBg, border: `1px solid ${panelBdr}`, borderRadius: 8 }} />
          <MiniMap zoomable pannable nodeStrokeWidth={2} style={{ background: isDark ? '#1a2233' : '#f9fafb', border: `1px solid ${panelBdr}`, borderRadius: 8 }} />

          <Panel position="top-left">
            <div style={toolbarStyle}>
              <T active={tool === 'select'} onClick={() => setTool('select')} title="Select / Move"><MousePointer2 size={15} /></T>
              <T active={tool === 'addNode'} onClick={() => setTool('addNode')} title="Add node: click canvas to place"><Plus size={15} /></T>
              <T active={tool === 'clone'} onClick={() => setTool('clone')} title="Clone: click a node to copy"><Copy size={15} /></T>
              {Sep(isDark)}
              <T onClick={() => rf.zoomIn({ duration: 200 })} title="Zoom in"><ZoomIn size={15} /></T>
              <T onClick={() => rf.zoomOut({ duration: 200 })} title="Zoom out"><ZoomOut size={15} /></T>
              <T onClick={() => rf.fitView({ duration: 300, padding: 0.12 })} title="Fit view (F)"><Maximize2 size={15} /></T>
              <T active={snap} onClick={() => setSnap(s => !s)} title="Snap to grid (G)" testId="snap-toggle"><Grid3x3 size={15} /></T>
              <T active={routeMode !== 'curved'} onClick={cycleRoute} title={`${ROUTE_LABEL[routeMode]} (E cycles)`} testId="route-mode">
                {routeMode === 'orthogonal' ? <Route size={15} /> : <Spline size={15} />}
              </T>
              {Sep(isDark)}
              <T onClick={deleteSelected} title="Delete selected (Del)"><Trash2 size={15} /></T>
              <T active={help} onClick={() => setHelp(h => !h)} title="Keyboard shortcuts (?)" testId="help-toggle"><HelpCircle size={15} /></T>
            </div>
            {selectedNodes.length >= 2 && (
              <div style={{ ...toolbarStyle, marginTop: 6 }} data-testid="align-bar">
                <T onClick={() => align('left')} title="Align left"><AlignStartVertical size={15} /></T>
                <T onClick={() => align('hcenter')} title="Align centers horizontally"><AlignCenterVertical size={15} /></T>
                <T onClick={() => align('right')} title="Align right"><AlignEndVertical size={15} /></T>
                {Sep(isDark)}
                <T onClick={() => align('top')} title="Align top"><AlignStartHorizontal size={15} /></T>
                <T onClick={() => align('vcenter')} title="Align middles vertically"><AlignCenterHorizontal size={15} /></T>
                <T onClick={() => align('bottom')} title="Align bottom"><AlignEndHorizontal size={15} /></T>
                {selectedNodes.length >= 3 && <>
                  {Sep(isDark)}
                  <T onClick={() => align('hdist')} title="Distribute horizontally"><AlignHorizontalSpaceAround size={15} /></T>
                  <T onClick={() => align('vdist')} title="Distribute vertically"><AlignVerticalSpaceAround size={15} /></T>
                </>}
              </div>
            )}
            {tool === 'addNode' && (
              <div style={{ marginTop: 8, padding: '5px 10px', background: '#6366f1', color: '#fff', borderRadius: 6, fontSize: 11, fontWeight: 500 }}>
                Click canvas to place · Esc to exit
              </div>
            )}
            {tool === 'clone' && (
              <div style={{ marginTop: 8, padding: '5px 10px', background: '#d97706', color: '#fff', borderRadius: 6, fontSize: 11, fontWeight: 500 }}>
                Click any node to clone it (no connections)
              </div>
            )}
            {help && (
              <div data-testid="help-panel" style={{ ...toolbarStyle, marginTop: 6, display: 'block', padding: '8px 12px', maxWidth: 380, fontSize: 11, color: isDark ? '#d1d5db' : '#374151' }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>Shortcuts</div>
                <table style={{ borderCollapse: 'collapse' }}><tbody>
                  {SHORTCUTS.map(([k, v]) => (
                    <tr key={k}>
                      <td style={{ padding: '2px 10px 2px 0', whiteSpace: 'nowrap' }}><code style={{ background: isDark ? '#1f2937' : '#f3f4f6', borderRadius: 4, padding: '1px 5px' }}>{k}</code></td>
                      <td style={{ padding: '2px 0' }}>{v}</td>
                    </tr>
                  ))}
                </tbody></table>
              </div>
            )}
          </Panel>

          <Panel position="bottom-left">
            <div style={{ fontSize: 10, color: isDark ? '#6b7280' : '#9ca3af', display: 'flex', alignItems: 'center', gap: 5, padding: '3px 8px', background: isDark ? 'rgba(17,24,39,.7)' : 'rgba(255,255,255,.75)', border: `1px solid ${panelBdr}`, borderRadius: 6, marginLeft: 44 }}>
              <GitBranch size={10} />
              Drag node edges to connect · drag edge ends to reconnect · R reverse · T arrow type · ? help
            </div>
          </Panel>
        </ReactFlow>
      </div>

      {cm && <ContextMenu x={cm.x} y={cm.y} entries={cmEntries} onClose={() => setCm(null)} isDark={isDark} />}
     </RouteContext.Provider>
    </EditorContext.Provider>
  );
}

export type VisualEditorProps = Props;

export function VisualEditor(props: VisualEditorProps) {
  return (
    <ReactFlowProvider>
      <VisualEditorInner {...props} />
    </ReactFlowProvider>
  );
}
