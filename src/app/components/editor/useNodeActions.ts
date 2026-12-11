import { useCallback } from 'react';
import type { Node } from '@xyflow/react';

import type { ParsedDiagram } from '../../utils/parseMermaid';
import type { Flow, Commit } from './types';

/** Deleting, disconnecting, styling and adding nodes. */
export function useNodeActions({ rf, uid, commit, diagramRef }: {
  rf: Flow; uid: (prefix?: string) => string; commit: Commit;
  diagramRef: React.MutableRefObject<ParsedDiagram>;
}) {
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

  return { removeNodes, deleteSelected, disconnectNode, applyClass, applyShape, addNodeAt, addSubgraphAt };
}
