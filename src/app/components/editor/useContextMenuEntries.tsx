import { useMemo } from 'react';
import type { Node, Edge } from '@xyflow/react';
import { Plus, Copy, Maximize2, Trash2, Pencil, Unlink, ArrowLeftRight, LayoutGrid, CheckSquare, Clipboard, Route } from 'lucide-react';

import type { MenuEntry } from '../ContextMenu';
import { parseLinkStyle } from '../../utils/diagramToFlow';
import type { ParsedDiagram } from '../../utils/parseMermaid';
import { EDGE_KINDS, EDGE_COLORS, SHAPE_OPTS, kindMatches, type EdgeData } from './edges';
import type { Flow, SetNodes, Commit, Clipboard as ClipboardRef, CMState } from './types';

interface EntryDeps {
  cm: CMState | null; nodes: Node[]; edges: Edge[]; diagram: ParsedDiagram; rf: Flow;
  clipboard: ClipboardRef; setNodes: SetNodes; commit: Commit;
  handleCloneNode: (id: string) => void;
  applyClass: (nodeId: string, className: string) => void;
  applyShape: (nodeId: string, shape: string) => void;
  disconnectNode: (id: string) => void;
  removeNodes: (ids: Set<string>) => void;
  reverseEdges: (ids: string[]) => void;
  setEdgeKind: (ids: string[], kindId: string) => void;
  setEdgeColor: (ids: string[], color: string | undefined) => void;
  autoRoute: (ids: string[]) => void;
  addNodeAt: (cx: number, cy: number) => void;
  addSubgraphAt: (cx: number, cy: number) => void;
  paste: (at?: { x: number; y: number }) => void;
}

/** Entries for the node, edge or pane context menu that is open. */
// "Edit Label" opens a label's inline editor by sending it a double-click, found
// through React Flow's class names and the node markup. Check these selectors
// when upgrading @xyflow/react or changing the node components.
export function useContextMenuEntries({
  cm, nodes, edges, diagram, rf, clipboard, setNodes, commit, handleCloneNode, applyClass, applyShape,
  disconnectNode, removeNodes, reverseEdges, setEdgeKind, setEdgeColor, autoRoute, addNodeAt, addSubgraphAt, paste,
}: EntryDeps) {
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

  return cmEntries;
}
