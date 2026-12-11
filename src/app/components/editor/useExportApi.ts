import { useEffect, useRef } from 'react';
import { useNodesInitialized, type Node, type Edge } from '@xyflow/react';

import { buildSvg, svgToPng } from '../../utils/exportSvg';
import type { Flow, EditorApi } from './types';

export function useExportApi({ apiRef, rf, isDark, nodes, edges }: {
  apiRef?: React.MutableRefObject<EditorApi | null>; rf: Flow; isDark: boolean; nodes: Node[]; edges: Edge[];
}) {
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
}
