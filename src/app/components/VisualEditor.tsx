import {
  useCallback, useEffect, useRef, useState, useMemo,
} from 'react';
import {
  ReactFlow, Background, Controls, MiniMap,
  useNodesState, useEdgesState, addEdge,
  useReactFlow, ReactFlowProvider, Panel,
  MarkerType, type Connection, type Edge, type Node,
  type NodeTypes, type EdgeTypes, type OnConnect,
  type OnNodesChange, type OnEdgesChange,
  BaseEdge, EdgeLabelRenderer, getBezierPath,
  type EdgeProps, type NodeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  MousePointer2, Plus, Copy, ZoomIn, ZoomOut, Maximize2, Trash2, GitBranch,
  Pencil, Unlink, ArrowLeftRight, Minus, LayoutGrid, CheckSquare, Clipboard,
} from 'lucide-react';

import { EditorContext, type Tool } from './EditorContext';
import { ContextMenu, type MenuEntry } from './ContextMenu';
import ServiceNode from './nodes/ServiceNode';
import SubgraphNode from './nodes/SubgraphNode';
import { diagramToFlow, flowToDiagram } from '../utils/diagramToFlow';
import type { ParsedDiagram } from '../utils/parseMermaid';

// ─── Absolute position helper ────────────────────────────────────────────────

function getAbsPos(node: Node, all: Node[]): { x: number; y: number } {
  if (!node.parentId) return node.position;
  const parent = all.find(n => n.id === node.parentId);
  return parent
    ? { x: getAbsPos(parent, all).x + node.position.x, y: getAbsPos(parent, all).y + node.position.y }
    : node.position;
}

// ─── Editable edge ───────────────────────────────────────────────────────────

function EditableEdge({
  id, sourceX, sourceY, targetX, targetY,
  sourcePosition, targetPosition,
  label, style, markerStart, markerEnd, selected,
}: EdgeProps) {
  const { setEdges } = useReactFlow();
  const [editing, setEditing] = useState(false);
  const [draft,   setDraft]   = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const [path, lx, ly] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  const commit = () => { setEditing(false); setEdges(es => es.map(e => e.id === id ? { ...e, label: draft } : e)); };
  useEffect(() => { if (editing) inputRef.current?.focus(); }, [editing]);

  return (
    <>
      <BaseEdge
        id={id} path={path}
        style={{ ...(style as React.CSSProperties), strokeWidth: selected ? 2.5 : 1.5 }}
        markerStart={markerStart as string}
        markerEnd={markerEnd as string}
      />
      <EdgeLabelRenderer>
        <div
          style={{ position: 'absolute', transform: `translate(-50%,-50%) translate(${lx}px,${ly}px)`, pointerEvents: 'all', zIndex: 10 }}
          className="nodrag nopan"
        >
          {editing ? (
            <input
              ref={inputRef} value={draft}
              onChange={e => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); e.stopPropagation(); }}
              style={{ border: '1px solid #6366f1', borderRadius: 4, padding: '2px 6px', fontSize: 11, background: '#fff', outline: 'none', minWidth: 80 }}
            />
          ) : label ? (
            <div
              onDoubleClick={() => { setDraft(String(label)); setEditing(true); }}
              style={{ background: 'rgba(249,250,251,.92)', border: '1px solid #e5e7eb', borderRadius: 4, padding: '1px 6px', fontSize: 11, color: '#6b7280', cursor: 'text', whiteSpace: 'nowrap' }}
            >{label as string}</div>
          ) : (
            <div onDoubleClick={() => { setDraft(''); setEditing(true); }} style={{ width: 24, height: 14, cursor: 'text' }} />
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

// ─── Type maps ───────────────────────────────────────────────────────────────

const NODE_TYPES: NodeTypes = { serviceNode: ServiceNode as never, subgraphNode: SubgraphNode as never };
const EDGE_TYPES: EdgeTypes = { editableEdge: EditableEdge as never };

// ─── Toolbar button ───────────────────────────────────────────────────────────

function ToolBtn({ active, onClick, title, children, isDark }: {
  active?: boolean; onClick: () => void; title: string; isDark: boolean; children: React.ReactNode;
}) {
  const [hov, setHov] = useState(false);
  return (
    <button title={title} onClick={onClick}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: 32, height: 32, borderRadius: 6, border: 'none', flexShrink: 0,
        background: active ? '#6366f1' : hov ? (isDark ? '#374151' : '#f3f4f6') : 'transparent',
        color: active ? '#fff' : isDark ? '#d1d5db' : '#374151',
        cursor: 'pointer', transition: 'background .1s, color .1s',
      }}
    >{children}</button>
  );
}

const Sep = (isDark: boolean) => (
  <div style={{ width: 1, height: 20, background: isDark ? '#374151' : '#e5e7eb', margin: '0 2px', flexShrink: 0 }} />
);

// ─── UID ─────────────────────────────────────────────────────────────────────

let _c = 3000;
const uid = () => `n${_c++}`;

// ─── Context menu state ───────────────────────────────────────────────────────

interface CMState {
  type: 'node' | 'edge' | 'pane';
  x: number; y: number;
  canvasX?: number; canvasY?: number; // for pane clicks (diagram coords)
  targetId?: string;
}

// ─── Inner editor ────────────────────────────────────────────────────────────

interface Props { diagram: ParsedDiagram; isDark: boolean; onChange: (d: ParsedDiagram) => void; }

function VisualEditorInner({ diagram, isDark, onChange }: Props) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [tool, setTool]   = useState<Tool>('select');
  const [cm,   setCm]     = useState<CMState | null>(null);
  const rf = useReactFlow();

  const posMap  = useRef(new Map<string, { x: number; y: number }>());
  const sizeMap = useRef(new Map<string, { width: number; height: number }>());
  const diagramRef = useRef(diagram);
  diagramRef.current = diagram;
  const clipboard = useRef<{ nodes: Node[]; edges: Edge[] }>({ nodes: [], edges: [] });
  const lastKey   = useRef('');

  // ── CSS cursor overrides ──────────────────────────────────────────────────
  useEffect(() => {
    const el = document.createElement('style');
    el.id = 'rf-cursors';
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
  useEffect(() => {
    const el = document.getElementById('rf-cursors') as HTMLStyleElement | null;
    if (!el) return;
    if (tool === 'addNode') {
      el.textContent = `.rf-wrap .react-flow__pane{cursor:crosshair!important}.rf-wrap .react-flow__node{cursor:default!important}.rf-wrap .react-flow__handle{cursor:default!important}`;
    } else if (tool === 'clone') {
      el.textContent = `.rf-wrap .react-flow__pane{cursor:default!important}.rf-wrap .react-flow__node{cursor:copy!important}`;
    } else {
      el.textContent = `.rf-wrap .react-flow__node{cursor:grab!important}.rf-wrap .react-flow__node.dragging,.rf-wrap .react-flow__node:active{cursor:grabbing!important}.rf-wrap .react-flow__pane{cursor:grab!important}.rf-wrap .react-flow__pane:active{cursor:grabbing!important}.rf-wrap .react-flow__handle{cursor:crosshair!important}`;
    }
  }, [tool]);

  // ── Sync from diagram prop ────────────────────────────────────────────────
  useEffect(() => {
    const key = JSON.stringify({ n: diagram.nodes, s: diagram.subgraphs, e: diagram.edges });
    if (key === lastKey.current) return;
    lastKey.current = key;
    const { nodes: rfN, edges: rfE } = diagramToFlow(diagram, posMap.current, sizeMap.current);
    setNodes(rfN);
    setEdges(rfE.map(e => ({ ...e, type: 'editableEdge' })));
  }, [diagram, setNodes, setEdges]);

  // ── Push changes up ───────────────────────────────────────────────────────
  const pushChange = useCallback((ns: Node[], es: Edge[]) => {
    const d = flowToDiagram(ns, es, diagramRef.current);
    const key = JSON.stringify({ n: d.nodes, s: d.subgraphs, e: d.edges });
    if (key === lastKey.current) return;
    lastKey.current = key;
    onChange(d);
  }, [onChange]);

  // ── Drag stop: save position + re-parent ─────────────────────────────────
  const handleNodeDragStop = useCallback((_: unknown, node: Node) => {
    const all = rf.getNodes();
    const abs = getAbsPos(node, all);
    const groups = all
      .filter(n => n.type === 'subgraphNode' && n.id !== node.id)
      .map(g => ({ g, p: getAbsPos(g, all), w: Number(g.style?.width ?? 200), h: Number(g.style?.height ?? 150) }))
      .filter(({ p, w, h }) => {
        const cx = abs.x + 60, cy = abs.y + 28;
        return cx > p.x && cy > p.y && cx < p.x + w && cy < p.y + h;
      })
      .sort((a, b) => a.w * a.h - b.w * b.h);

    const newParentId = groups[0]?.g.id;
    if (newParentId !== node.parentId) {
      setNodes(ns => ns.map(n => {
        if (n.id !== node.id) return n;
        let pos = abs;
        if (newParentId) {
          const pp = getAbsPos(groups[0].g, ns);
          pos = { x: abs.x - pp.x, y: abs.y - pp.y };
        }
        posMap.current.set(n.id, pos);
        return { ...n, parentId: newParentId, position: pos, extent: newParentId ? 'parent' : undefined };
      }));
    } else {
      posMap.current.set(node.id, node.position);
    }
  }, [rf, setNodes]);

  // ── Label change ──────────────────────────────────────────────────────────
  const handleLabelChange = useCallback((id: string, label: string) => {
    setNodes(ns => { const u = ns.map(n => n.id === id ? { ...n, data: { ...n.data, label } } : n); pushChange(u, edges); return u; });
  }, [edges, pushChange, setNodes]);

  // ── Clone ─────────────────────────────────────────────────────────────────
  const handleCloneNode = useCallback((id: string) => {
    const src = nodes.find(n => n.id === id); if (!src) return;
    const newId = uid();
    const pos = { x: src.position.x + 40, y: src.position.y + 40 };
    posMap.current.set(newId, pos);
    const clone: Node = { ...src, id: newId, position: pos, selected: false, data: { ...src.data } };
    const u = [...nodes, clone];
    setNodes(u); pushChange(u, edges);
  }, [nodes, edges, pushChange, setNodes]);

  // ── Connect (with bidir merge) ────────────────────────────────────────────
  const handleConnect: OnConnect = useCallback((conn: Connection) => {
    const rev = edges.find(e => e.source === conn.target && e.target === conn.source);
    if (rev) {
      setEdges(es => {
        const u = es.map(e => e.id === rev.id
          ? { ...e,
              markerStart: { type: MarkerType.ArrowClosed, color: '#6b7280', width: 14, height: 14 },
              markerEnd:   { type: MarkerType.ArrowClosed, color: '#6b7280', width: 14, height: 14 },
            }
          : e);
        pushChange(nodes, u); return u;
      });
      return;
    }
    const newEdge: Edge = {
      ...(conn as Partial<Edge>), id: uid(), type: 'editableEdge',
      markerEnd: { type: MarkerType.ArrowClosed, color: '#6b7280', width: 14, height: 14 },
      style: { stroke: isDark ? '#6b7280' : '#9ca3af', strokeWidth: 1.5 },
    } as Edge;
    setEdges(es => { const u = addEdge(newEdge, es); pushChange(nodes, u); return u; });
  }, [edges, nodes, isDark, pushChange, setEdges]);

  // ── Delete ────────────────────────────────────────────────────────────────
  const deleteSelected = useCallback(() => {
    setNodes(ns => {
      const kept = ns.filter(n => !n.selected);
      const ids  = new Set(kept.map(n => n.id));
      setEdges(es => { const ke = es.filter(e => !e.selected && ids.has(e.source) && ids.has(e.target)); pushChange(kept, ke); return ke; });
      return kept;
    });
  }, [pushChange, setEdges, setNodes]);

  // ── Delete specific node ───────────────────────────────────────────────────
  const deleteNode = useCallback((id: string) => {
    setNodes(ns => {
      const kept = ns.filter(n => n.id !== id);
      const ids  = new Set(kept.map(n => n.id));
      setEdges(es => { const ke = es.filter(e => ids.has(e.source) && ids.has(e.target)); pushChange(kept, ke); return ke; });
      return kept;
    });
  }, [pushChange, setEdges, setNodes]);

  // ── Delete specific edge ───────────────────────────────────────────────────
  const deleteEdge = useCallback((id: string) => {
    setEdges(es => { const u = es.filter(e => e.id !== id); pushChange(nodes, u); return u; });
  }, [nodes, pushChange, setEdges]);

  // ── Disconnect all edges from a node ─────────────────────────────────────
  const disconnectNode = useCallback((id: string) => {
    setEdges(es => { const u = es.filter(e => e.source !== id && e.target !== id); pushChange(nodes, u); return u; });
  }, [nodes, pushChange, setEdges]);

  // ── Toggle edge bidirectional ─────────────────────────────────────────────
  const toggleBidir = useCallback((id: string) => {
    setEdges(es => {
      const u = es.map(e => {
        if (e.id !== id) return e;
        const hasBoth = !!e.markerStart;
        return hasBoth
          ? { ...e, markerStart: undefined }
          : { ...e, markerStart: { type: MarkerType.ArrowClosed, color: '#6b7280', width: 14, height: 14 } };
      });
      pushChange(nodes, u); return u;
    });
  }, [nodes, pushChange, setEdges]);

  // ── Toggle edge dashed ────────────────────────────────────────────────────
  const toggleDashed = useCallback((id: string) => {
    setEdges(es => {
      const u = es.map(e => {
        if (e.id !== id) return e;
        const style = (e.style ?? {}) as React.CSSProperties;
        const isDashed = !!style.strokeDasharray;
        return { ...e, style: { ...style, strokeDasharray: isDashed ? undefined : '6 4' } };
      });
      pushChange(nodes, u); return u;
    });
  }, [nodes, pushChange, setEdges]);

  // ── Apply class to node ───────────────────────────────────────────────────
  const applyClass = useCallback((nodeId: string, className: string) => {
    setNodes(ns => {
      const u = ns.map(n => {
        if (n.id !== nodeId) return n;
        const current = (n.data.classNames as string[]) ?? [];
        // toggle if already set, otherwise replace
        const classDefs = diagramRef.current.classDefs;
        const styles = className
          ? (() => {
              const def = classDefs.find(d => d.name === className);
              if (!def) return {};
              const css: Record<string, string> = {};
              def.rawStyles.split(/,(?![^(]*\))/).forEach(p => {
                const [k, v] = p.trim().split(':');
                if (!k || !v) return;
                const key = k.trim(), val = v.trim();
                if (key === 'fill') css.backgroundColor = val;
                else if (key === 'stroke') css.borderColor = val;
                else if (key === 'stroke-width') css.borderWidth = val;
                else if (key === 'color') css.color = val;
                else if (key === 'stroke-dasharray') css.borderStyle = 'dashed';
              });
              return css;
            })()
          : {};
        const newClasses = current.includes(className)
          ? current.filter(c => c !== className)
          : [className];
        return { ...n, data: { ...n.data, classNames: newClasses, styles } };
      });
      pushChange(u, edges);
      return u;
    });
  }, [edges, pushChange, setNodes]);

  // ── Add node ──────────────────────────────────────────────────────────────
  const addNodeAt = useCallback((cx: number, cy: number) => {
    const newId = uid();
    const pos = { x: cx, y: cy };
    posMap.current.set(newId, pos);
    const n: Node = {
      id: newId, type: 'serviceNode', position: pos,
      data: { label: 'New Node', classNames: [], styles: {} },
    };
    setNodes(ns => { const u = [...ns, n]; pushChange(u, edges); return u; });
  }, [edges, pushChange, setNodes]);

  // ── Add subgraph ──────────────────────────────────────────────────────────
  const addSubgraphAt = useCallback((cx: number, cy: number) => {
    const newId = uid();
    const pos = { x: cx, y: cy };
    posMap.current.set(newId, pos);
    sizeMap.current.set(newId, { width: 200, height: 150 });
    const n: Node = {
      id: newId, type: 'subgraphNode', position: pos,
      style: { width: 200, height: 150 }, zIndex: -1,
      data: { label: 'New Section', classNames: [], styles: {}, direction: 'TB' },
    };
    setNodes(ns => { const u = [...ns, n]; pushChange(u, edges); return u; });
  }, [edges, pushChange, setNodes]);

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const h = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return;
      if (ev.key === 'Escape') { setCm(null); setTool('select'); }
      if (ev.key === 'Delete' || ev.key === 'Backspace') deleteSelected();
      if ((ev.metaKey || ev.ctrlKey) && ev.key === 'c') {
        clipboard.current = { nodes: nodes.filter(n => n.selected), edges: edges.filter(e => e.selected) };
      }
      if ((ev.metaKey || ev.ctrlKey) && ev.key === 'v') {
        const { nodes: cn, edges: ce } = clipboard.current;
        if (!cn.length) return;
        const idMap = new Map<string, string>();
        const pasted = cn.map(n => {
          const nid = uid(); idMap.set(n.id, nid);
          const pos = { x: n.position.x + 40, y: n.position.y + 40 };
          posMap.current.set(nid, pos);
          return { ...n, id: nid, position: pos, selected: true, data: { ...n.data } };
        });
        const pe = ce.filter(e => idMap.has(e.source) && idMap.has(e.target))
          .map(e => ({ ...e, id: uid(), source: idMap.get(e.source)!, target: idMap.get(e.target)! }));
        setNodes(ns => {
          const m = [...ns.map(n => ({ ...n, selected: false })), ...pasted];
          setEdges(es => { const m2 = [...es.map(e => ({ ...e, selected: false })), ...pe]; pushChange(m, m2); return m2; });
          return m;
        });
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [nodes, edges, deleteSelected, pushChange, setEdges, setNodes]);

  // ── Pane click: add node OR close CM ─────────────────────────────────────
  const handlePaneClick = useCallback((ev: React.MouseEvent) => {
    setCm(null);
    if (tool !== 'addNode') return;
    const bounds = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const zoom = rf.getZoom(); const { x: vpX, y: vpY } = rf.getViewport();
    addNodeAt(
      (ev.clientX - bounds.left - vpX) / zoom,
      (ev.clientY - bounds.top  - vpY) / zoom,
    );
  }, [tool, rf, addNodeAt]);

  // ── Context menu handlers ─────────────────────────────────────────────────
  const handleNodeCtx = useCallback((ev: React.MouseEvent, node: Node) => {
    ev.preventDefault(); ev.stopPropagation();
    setCm({ type: 'node', x: ev.clientX, y: ev.clientY, targetId: node.id });
  }, []);

  const handleEdgeCtx = useCallback((ev: React.MouseEvent, edge: Edge) => {
    ev.preventDefault(); ev.stopPropagation();
    setCm({ type: 'edge', x: ev.clientX, y: ev.clientY, targetId: edge.id });
  }, []);

  const handlePaneCtx = useCallback((ev: React.MouseEvent) => {
    ev.preventDefault();
    const bounds = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const zoom = rf.getZoom(); const { x: vpX, y: vpY } = rf.getViewport();
    setCm({
      type: 'pane',
      x: ev.clientX, y: ev.clientY,
      canvasX: (ev.clientX - bounds.left - vpX) / zoom,
      canvasY: (ev.clientY - bounds.top  - vpY) / zoom,
    });
  }, [rf]);

  // ── Build context menu entries ────────────────────────────────────────────
  const cmEntries = useMemo((): MenuEntry[] => {
    if (!cm) return [];

    if (cm.type === 'node') {
      const nodeId = cm.targetId!;
      const node   = nodes.find(n => n.id === nodeId);
      const curClasses = (node?.data.classNames as string[]) ?? [];
      const classDefs  = diagram.classDefs;
      const classColors: Record<string, string> = {
        have: '#16a34a', core: '#a78bfa', sibling: '#0284c7',
        broken: '#dc2626', missing: '#dc2626', groupbox: '#9ca3af',
      };

      return [
        {
          label: 'Edit Label',
          icon: <Pencil size={13} />,
          shortcut: '↵↵',
          onClick: () => {
            // trigger double-click by briefly focusing the node
            const el = document.querySelector(`[data-id="${nodeId}"] div`) as HTMLElement | null;
            el?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
          },
        },
        {
          label: 'Clone (no connections)',
          icon: <Copy size={13} />,
          shortcut: '',
          onClick: () => handleCloneNode(nodeId),
        },
        { kind: 'sep' },
        {
          kind: 'chips',
          label: 'Style',
          options: [
            { id: '', label: 'none', active: curClasses.length === 0 },
            ...classDefs.map(d => ({
              id: d.name,
              label: d.name,
              active: curClasses.includes(d.name),
              dot: classColors[d.name],
            })),
          ],
          onSelect: (id) => applyClass(nodeId, id),
        },
        { kind: 'sep' },
        {
          label: 'Disconnect All',
          icon: <Unlink size={13} />,
          onClick: () => disconnectNode(nodeId),
        },
        {
          label: 'Delete Node',
          icon: <Trash2 size={13} />,
          danger: true,
          shortcut: '⌫',
          onClick: () => deleteNode(nodeId),
        },
      ];
    }

    if (cm.type === 'edge') {
      const edgeId = cm.targetId!;
      const edge   = edges.find(e => e.id === edgeId);
      const isBi   = !!edge?.markerStart;
      const isDash = !!(edge?.style as React.CSSProperties)?.strokeDasharray;
      return [
        {
          label: 'Edit Label',
          icon: <Pencil size={13} />,
          onClick: () => {
            // Find the edge label element and trigger a double-click
            const el = document.querySelector(`[data-testid="rf__edge-${edgeId}"]`) as HTMLElement | null;
            el?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
          },
        },
        {
          label: isBi ? 'Make One-directional' : 'Make Bidirectional',
          icon: <ArrowLeftRight size={13} />,
          onClick: () => toggleBidir(edgeId),
        },
        {
          label: isDash ? 'Make Solid Line' : 'Make Dashed Line',
          icon: <Minus size={13} />,
          onClick: () => toggleDashed(edgeId),
        },
        { kind: 'sep' },
        {
          label: 'Delete Connection',
          icon: <Trash2 size={13} />,
          danger: true,
          shortcut: '⌫',
          onClick: () => deleteEdge(edgeId),
        },
      ];
    }

    // pane
    const cx = cm.canvasX ?? 0, cy = cm.canvasY ?? 0;
    const hasCopied = clipboard.current.nodes.length > 0;
    return [
      {
        label: 'Add Node Here',
        icon: <Plus size={13} />,
        onClick: () => addNodeAt(cx, cy),
      },
      {
        label: 'Add Section Here',
        icon: <LayoutGrid size={13} />,
        onClick: () => addSubgraphAt(cx, cy),
      },
      { kind: 'sep' },
      {
        label: 'Paste',
        icon: <Clipboard size={13} />,
        shortcut: '⌘V',
        disabled: !hasCopied,
        onClick: () => {
          const { nodes: cn, edges: ce } = clipboard.current;
          if (!cn.length) return;
          const idMap = new Map<string, string>();
          const pasted = cn.map(n => {
            const nid = uid(); idMap.set(n.id, nid);
            const pos = { x: cx + (n.position.x - cn[0].position.x), y: cy + (n.position.y - cn[0].position.y) };
            posMap.current.set(nid, pos);
            return { ...n, id: nid, position: pos, selected: true, data: { ...n.data } };
          });
          const pe = ce.filter(e => idMap.has(e.source) && idMap.has(e.target))
            .map(e => ({ ...e, id: uid(), source: idMap.get(e.source)!, target: idMap.get(e.target)! }));
          setNodes(ns => {
            const m = [...ns.map(n => ({ ...n, selected: false })), ...pasted];
            setEdges(es => { const m2 = [...es.map(e2 => ({ ...e2, selected: false })), ...pe]; pushChange(m, m2); return m2; });
            return m;
          });
        },
      },
      { kind: 'sep' },
      {
        label: 'Select All',
        icon: <CheckSquare size={13} />,
        shortcut: '⌘A',
        onClick: () => setNodes(ns => ns.map(n => ({ ...n, selected: true }))),
      },
      {
        label: 'Fit View',
        icon: <Maximize2 size={13} />,
        shortcut: 'F',
        onClick: () => rf.fitView({ duration: 300, padding: 0.12 }),
      },
    ];
  }, [cm, nodes, edges, diagram.classDefs, handleCloneNode, applyClass, disconnectNode, deleteNode, deleteEdge, toggleBidir, toggleDashed, addNodeAt, addSubgraphAt, rf, pushChange, setEdges, setNodes]);

  // ── Node/edge change wrappers ─────────────────────────────────────────────
  const wrappedNodesChange: OnNodesChange<Node> = useCallback((changes: NodeChange<Node>[]) => {
    onNodesChange(changes);
    if (changes.some(c => c.type === 'remove')) {
      setNodes(ns => {
        const ids = new Set(ns.map(n => n.id));
        setEdges(es => { const ke = es.filter(e => ids.has(e.source) && ids.has(e.target)); pushChange(ns, ke); return ke; });
        return ns;
      });
    }
  }, [onNodesChange, pushChange, setEdges, setNodes]);

  const wrappedEdgesChange: OnEdgesChange<Edge> = useCallback((changes) => {
    onEdgesChange(changes);
    if (changes.some(c => c.type === 'remove')) {
      setEdges(es => { pushChange(nodes, es); return es; });
    }
  }, [nodes, onEdgesChange, pushChange, setEdges]);

  // Watch for label edits from EditableEdge
  const prevEdges = useRef<Edge[]>([]);
  useEffect(() => {
    const prev = prevEdges.current;
    if (prev.length === edges.length && edges.some(e => prev.find(p => p.id === e.id && p.label !== e.label))) {
      pushChange(nodes, edges);
    }
    prevEdges.current = edges;
  }, [edges, nodes, pushChange]);

  // ── Context ───────────────────────────────────────────────────────────────
  const ctx = useMemo(() => ({ tool, isDark, onLabelChange: handleLabelChange, onCloneNode: handleCloneNode }), [tool, isDark, handleLabelChange, handleCloneNode]);

  // ── Theme ─────────────────────────────────────────────────────────────────
  const panelBg  = isDark ? 'rgba(17,24,39,.95)'  : '#fff';
  const panelBdr = isDark ? '#374151' : '#e5e7eb';
  const canvasBg = isDark ? '#0d1117' : '#f8fafc';
  const gridCol  = isDark ? '#1a2233' : '#e9ecef';

  const T = (p: { active?: boolean; onClick: () => void; title: string; children: React.ReactNode }) =>
    <ToolBtn {...p} isDark={isDark} />;

  const toolbarStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: 2,
    background: panelBg, border: `1px solid ${panelBdr}`,
    borderRadius: 8, padding: '4px 6px',
    boxShadow: isDark ? '0 4px 12px rgba(0,0,0,.5)' : '0 2px 8px rgba(0,0,0,.08)',
    backdropFilter: 'blur(8px)', userSelect: 'none',
  };

  return (
    <EditorContext.Provider value={ctx}>
      <div className="rf-wrap" style={{ width: '100%', height: '100%' }}>
        <ReactFlow
          nodes={nodes} edges={edges}
          onNodesChange={wrappedNodesChange}
          onEdgesChange={wrappedEdgesChange}
          onConnect={handleConnect}
          onNodeDragStop={handleNodeDragStop}
          onPaneClick={handlePaneClick}
          onNodeContextMenu={handleNodeCtx as never}
          onEdgeContextMenu={handleEdgeCtx as never}
          onPaneContextMenu={handlePaneCtx as never}
          nodeTypes={NODE_TYPES} edgeTypes={EDGE_TYPES}
          defaultEdgeOptions={{ type: 'editableEdge' }}
          connectionMode={'loose' as never}
          fitView fitViewOptions={{ padding: 0.12 }}
          nodesDraggable={tool === 'select'}
          nodesConnectable={tool === 'select'}
          elementsSelectable={tool === 'select'}
          panOnDrag={tool !== 'addNode'}
          deleteKeyCode={null}
          style={{ background: canvasBg }}
          colorMode={isDark ? 'dark' : 'light'}
        >
          <Background color={gridCol} gap={24} size={1} />
          <Controls showInteractive={false} style={{ background: panelBg, border: `1px solid ${panelBdr}`, borderRadius: 8 }} />
          <MiniMap zoomable pannable nodeStrokeWidth={2}
            style={{ background: isDark ? '#1a2233' : '#f9fafb', border: `1px solid ${panelBdr}`, borderRadius: 8 }} />

          <Panel position="top-left">
            <div style={toolbarStyle}>
              <T active={tool === 'select'}  onClick={() => setTool('select')}  title="Select / Move (default)"><MousePointer2 size={15} /></T>
              <T active={tool === 'addNode'} onClick={() => setTool('addNode')} title="Add node — click canvas to place"><Plus size={15} /></T>
              <T active={tool === 'clone'}   onClick={() => setTool('clone')}   title="Clone — hover node & click to copy"><Copy size={15} /></T>
              {Sep(isDark)}
              <T onClick={() => rf.zoomIn({ duration: 200 })}             title="Zoom in (+)"><ZoomIn size={15} /></T>
              <T onClick={() => rf.zoomOut({ duration: 200 })}            title="Zoom out (-)"><ZoomOut size={15} /></T>
              <T onClick={() => rf.fitView({ duration: 300, padding: 0.12 })} title="Fit view (F)"><Maximize2 size={15} /></T>
              {Sep(isDark)}
              <T onClick={deleteSelected} title="Delete selected (Del)"><Trash2 size={15} /></T>
            </div>
            {tool === 'addNode' && (
              <div style={{ marginTop: 8, padding: '5px 10px', background: '#6366f1', color: '#fff', borderRadius: 6, fontSize: 11, fontWeight: 500, boxShadow: '0 2px 6px rgba(99,102,241,.4)' }}>
                Click canvas to place · Right-click canvas for more options
              </div>
            )}
            {tool === 'clone' && (
              <div style={{ marginTop: 8, padding: '5px 10px', background: '#d97706', color: '#fff', borderRadius: 6, fontSize: 11, fontWeight: 500, boxShadow: '0 2px 6px rgba(217,119,6,.4)' }}>
                Hover any node, then click to clone (no connections)
              </div>
            )}
          </Panel>

          <Panel position="bottom-left">
            <div style={{ fontSize: 10, color: isDark ? '#6b7280' : '#9ca3af', display: 'flex', alignItems: 'center', gap: 5, padding: '3px 8px', background: isDark ? 'rgba(17,24,39,.7)' : 'rgba(255,255,255,.75)', border: `1px solid ${panelBdr}`, borderRadius: 6, backdropFilter: 'blur(4px)' }}>
              <GitBranch size={10} />
              Right-click anything for options · Drag handle to connect · ⌘C/⌘V · Drop node into section to nest
            </div>
          </Panel>
        </ReactFlow>
      </div>

      {/* Context menu */}
      {cm && (
        <ContextMenu
          x={cm.x} y={cm.y}
          entries={cmEntries}
          onClose={() => setCm(null)}
          isDark={isDark}
        />
      )}
    </EditorContext.Provider>
  );
}

// ─── Public export ────────────────────────────────────────────────────────────

export interface VisualEditorProps {
  diagram: ParsedDiagram;
  isDark: boolean;
  onChange: (d: ParsedDiagram) => void;
}

export function VisualEditor({ diagram, isDark, onChange }: VisualEditorProps) {
  return (
    <ReactFlowProvider>
      <VisualEditorInner diagram={diagram} isDark={isDark} onChange={onChange} />
    </ReactFlowProvider>
  );
}
