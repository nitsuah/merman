import { useLayoutEffect, useMemo } from 'react';
import type { Node, Edge } from '@xyflow/react';

import { NODE_H } from '../../utils/diagramToFlow';
import type { Rect, RouteMode } from '../../utils/routeEdge';
import { measuredSizes } from '../../utils/retargetLayout';
import type { EdgeData } from './edges';
import { getAbsPos, sizeOf } from './geometry';

/** The edges as rendered (auto handles) and the node boxes edges route around. */
export function useEdgeRouting(nodes: Node[], edges: Edge[], routeMode: RouteMode) {
  // Remember measured node sizes for the next re-layout from source text.
  // A layout effect, so the sizes are current before any click can read them.
  useLayoutEffect(() => {
    for (const n of nodes) if (n.measured?.width) measuredSizes.set(n.id, { w: n.measured.width, h: n.measured.height ?? NODE_H });
  }, [nodes]);

  // ── Auto handles: pick the facing sides for edges without manual handles ──
  const renderEdges = useMemo(() => {
    const byId = new Map(nodes.map(n => [n.id, n]));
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

  return { renderEdges, routeCtx };
}
