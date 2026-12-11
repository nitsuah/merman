import { useCallback } from 'react';
import type { Node, Edge } from '@xyflow/react';

import type { Tool } from '../EditorContext';
import { NODE_W } from '../../utils/diagramToFlow';
import type { Flow, CMState } from './types';

/** Pane click (add node / close menu) and the three right-click handlers. */
export function useContextMenuHandlers({ rf, tool, setCm, addNodeAt }: {
  rf: Flow; tool: Tool; setCm: (cm: CMState | null) => void; addNodeAt: (cx: number, cy: number) => void;
}) {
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

  return { handlePaneClick, handleNodeCtx, handleEdgeCtx, handlePaneCtx };
}
