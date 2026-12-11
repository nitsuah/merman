import { useCallback } from 'react';
import type { Connection, Edge, OnConnect } from '@xyflow/react';

import { setLinkStyleProp } from '../../utils/diagramToFlow';
import type { ParsedDiagram } from '../../utils/parseMermaid';
import { EDGE_KINDS, kindMatches, styledEdge, type EdgeData } from './edges';
import type { Flow, Commit, MapEdges } from './types';

/** Connecting, reconnecting and restyling edges. */
export function useEdgeActions({ rf, uid, commit, mapEdges, diagramRef }: {
  rf: Flow; uid: (prefix?: string) => string; commit: Commit; mapEdges: MapEdges;
  diagramRef: React.MutableRefObject<ParsedDiagram>;
}) {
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

  return { handleConnect, handleReconnect, reverseEdges, setEdgeKind, setEdgeColor, autoRoute };
}
