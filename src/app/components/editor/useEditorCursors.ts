import { useEffect } from 'react';
import type { Tool } from '../EditorContext';

export function useEditorCursors(tool: Tool) {
  // ── Cursor CSS ────────────────────────────────────────────────────────────
  useEffect(() => {
    const el = document.createElement('style');
    el.id = 'rf-cursors';
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
  useEffect(() => {
    const el = document.getElementById('rf-cursors') as HTMLStyleElement | null;
    if (!el) return;
    const common = `.rf-wrap .react-flow__handle.connectingto,.rf-wrap .react-flow__handle.valid{background:#22c55e!important;opacity:1!important;transform:translate(-50%,-50%) scale(1.6)!important}
.rf-wrap .react-flow__handle-top.connectingto,.rf-wrap .react-flow__handle-top.valid{transform:translate(-50%,-50%) scale(1.6)!important}
.rf-wrap .react-flow__edgeupdater{cursor:move;}
.rf-wrap .react-flow__edge.selected .react-flow__edgeupdater{fill:#6366f1;fill-opacity:.35;stroke:#6366f1;}
.rf-wrap .react-flow__connection-path{stroke:#6366f1;stroke-width:2;stroke-dasharray:5 4}`;
    if (tool === 'addNode') {
      el.textContent = common + `.rf-wrap .react-flow__pane{cursor:crosshair!important}.rf-wrap .react-flow__node{cursor:default!important}`;
    } else if (tool === 'clone') {
      el.textContent = common + `.rf-wrap .react-flow__pane{cursor:default!important}.rf-wrap .react-flow__node{cursor:copy!important}`;
    } else {
      el.textContent = common + `.rf-wrap .react-flow__node{cursor:grab}.rf-wrap .react-flow__node.dragging{cursor:grabbing}.rf-wrap .react-flow__handle{cursor:crosshair!important}`;
    }
  }, [tool]);
}
