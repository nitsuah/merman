import { useCallback } from 'react';
import type { Node, Edge, OnNodesChange, OnEdgesChange, NodeChangeset } from '@xyflow/react';

import type { Flow, Commit } from './types';

export function useChangeHandlers({ rf, onNodesChange, onEdgesChange, pushChange }: {
  rf: Flow; onNodesChange: OnNodesChange<Node>; onEdgesChange: OnEdgesChange<Edge>; pushChange: Commit;
}) {
  // ── Change wrappers ───────────────────────────────────────────────────────
  const wrappedNodesChange: OnNodesChange<Node> = useCallback((changes: NodeChangeset<Node>) => {
    const resizeEnd = changes.toArray().some(c => c.type === 'dimensions' && 'resizing' in c && c.resizing === false);
    onNodesChange(changes);
    if (resizeEnd) setTimeout(() => pushChange(rf.getNodes(), rf.getEdges()), 0);
  }, [onNodesChange, pushChange, rf]);

  const wrappedEdgesChange: OnEdgesChange<Edge> = useCallback((changes) => {
    onEdgesChange(changes);
  }, [onEdgesChange]);

  return { wrappedNodesChange, wrappedEdgesChange };
}
