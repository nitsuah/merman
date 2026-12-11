import { useEffect } from 'react';

import type { Tool } from '../EditorContext';
import type { Flow, SetNodes, Clipboard, CMState } from './types';

interface ShortcutDeps {
  rf: Flow; clipboard: Clipboard; setNodes: SetNodes;
  setCm: (cm: CMState | null) => void; setTool: (t: Tool) => void;
  setHelp: React.Dispatch<React.SetStateAction<boolean>>; setSnap: React.Dispatch<React.SetStateAction<boolean>>;
  deleteSelected: () => void; paste: () => void; reverseEdges: (ids: string[]) => void;
  setEdgeKind: (ids: string[], kindId: string) => void; cycleRoute: () => void;
}

export function useKeyboardShortcuts({
  rf, clipboard, setNodes, setCm, setTool, setHelp, setSnap,
  deleteSelected, paste, reverseEdges, setEdgeKind, cycleRoute,
}: ShortcutDeps) {
  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  useEffect(() => {
    const h = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement;
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable) return;
      const mod = ev.metaKey || ev.ctrlKey;
      const selEdges = rf.getEdges().filter(e => e.selected).map(e => e.id);
      if (ev.key === 'Escape') { setCm(null); setTool('select'); setHelp(false); }
      else if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); deleteSelected(); }
      else if (mod && ev.key.toLowerCase() === 'c') {
        const ns = rf.getNodes();
        clipboard.current = { nodes: ns.filter(n => n.selected), edges: rf.getEdges().filter(e => {
          const sel = new Set(ns.filter(n => n.selected).map(n => n.id));
          return sel.has(e.source) && sel.has(e.target);
        }) };
      }
      else if (mod && ev.key.toLowerCase() === 'v') { ev.preventDefault(); paste(); }
      else if (mod && ev.key.toLowerCase() === 'a') {
        ev.preventDefault();
        setNodes(ns => ns.map(n => ({ ...n, selected: true })));
      }
      else if (mod) return; // leave Ctrl+Z etc. to App
      else if (ev.key === 'r' || ev.key === 'R') reverseEdges(selEdges);
      else if (ev.key === 't' || ev.key === 'T') { if (selEdges.length) setEdgeKind(selEdges, 'cycle'); }
      else if (ev.key === 'g' || ev.key === 'G') setSnap(s => !s);
      else if (ev.key === 'e' || ev.key === 'E') cycleRoute();
      else if (ev.key === 'f' || ev.key === 'F') rf.fitView({ duration: 300, padding: 0.12 });
      else if (ev.key === '?') setHelp(h => !h);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [rf, deleteSelected, paste, reverseEdges, setEdgeKind, setNodes, cycleRoute]);
}
