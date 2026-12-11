import { useCallback } from 'react';
import type { Node } from '@xyflow/react';

import { getAbsPos, sizeOf } from './geometry';
import type { Flow, Commit, MapEdges } from './types';

/** Dragging (with re-parenting), label edits and cloning. */
export function useNodeEditing({ rf, uid, commit, mapEdges }: {
  rf: Flow; uid: (prefix?: string) => string; commit: Commit; mapEdges: MapEdges;
}) {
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

  return { handleNodeDragStop, handleLabelChange, handleEdgeLabelChange, handleCloneNode };
}
