import { useCallback, useEffect, useRef } from 'react';
import type { Node, Edge } from '@xyflow/react';

import { diagramToFlow, flowToDiagram } from '../../utils/diagramToFlow';
import type { ParsedDiagram } from '../../utils/parseMermaid';
import type { Flow, SetNodes, SetEdges } from './types';

const diagramKey = (d: ParsedDiagram) =>
  JSON.stringify({ n: d.nodes, s: d.subgraphs, e: d.edges, l: d.layout, c: d.classDefs, st: d.styles, d: d.direction });

/** Keeps the canvas and the `diagram` prop in step, in both directions. */
export function useDiagramSync({ diagram, onChange, rf, setNodes, setEdges, diagramRef, lastKey }: {
  diagram: ParsedDiagram; onChange: (d: ParsedDiagram) => void; rf: Flow; setNodes: SetNodes; setEdges: SetEdges;
  diagramRef: React.MutableRefObject<ParsedDiagram>; lastKey: React.MutableRefObject<string>;
}) {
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

  return { pushChange, commit, mapEdges };
}
