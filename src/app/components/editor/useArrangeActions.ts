import { useCallback } from 'react';

import { getAbsPos, sizeOf } from './geometry';
import type { Flow, Commit, Clipboard } from './types';

export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom' | 'hdist' | 'vdist';

/** Align / distribute the selection, and paste from the editor clipboard. */
export function useArrangeActions({ rf, commit, clipboard }: { rf: Flow; commit: Commit; clipboard: Clipboard }) {
  const align = useCallback((mode: 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom' | 'hdist' | 'vdist') => {
    const all = rf.getNodes();
    const sel = all.filter(n => n.selected);
    if (sel.length < 2) return;
    const info = sel.map(n => ({ n, abs: getAbsPos(n, all), ...sizeOf(n) }));
    const minX = Math.min(...info.map(i => i.abs.x)), maxX = Math.max(...info.map(i => i.abs.x + i.w));
    const minY = Math.min(...info.map(i => i.abs.y)), maxY = Math.max(...info.map(i => i.abs.y + i.h));
    const target = new Map<string, { x: number; y: number }>();
    if (mode === 'hdist' || mode === 'vdist') {
      const horiz = mode === 'hdist';
      const sorted = [...info].sort((a, b) => horiz ? a.abs.x - b.abs.x : a.abs.y - b.abs.y);
      const total = sorted.reduce((s, i) => s + (horiz ? i.w : i.h), 0);
      const gap = ((horiz ? maxX - minX : maxY - minY) - total) / (sorted.length - 1);
      let cur = horiz ? minX : minY;
      for (const i of sorted) {
        target.set(i.n.id, horiz ? { x: cur, y: i.abs.y } : { x: i.abs.x, y: cur });
        cur += (horiz ? i.w : i.h) + gap;
      }
    } else {
      for (const i of info) {
        let { x, y } = i.abs;
        if (mode === 'left') x = minX;
        if (mode === 'right') x = maxX - i.w;
        if (mode === 'hcenter') x = (minX + maxX) / 2 - i.w / 2;
        if (mode === 'top') y = minY;
        if (mode === 'bottom') y = maxY - i.h;
        if (mode === 'vcenter') y = (minY + maxY) / 2 - i.h / 2;
        target.set(i.n.id, { x, y });
      }
    }
    commit(all.map(n => {
      const t = target.get(n.id);
      if (!t) return n;
      const parent = n.parentId ? all.find(p => p.id === n.parentId) : undefined;
      const pp = parent ? getAbsPos(parent, all) : { x: 0, y: 0 };
      return { ...n, position: { x: Math.round(t.x - pp.x), y: Math.round(t.y - pp.y) } };
    }), rf.getEdges());
  }, [rf, commit]);

  // ── Paste ─────────────────────────────────────────────────────────────────
  const paste = useCallback((at?: { x: number; y: number }) => {
    const { nodes: cn, edges: ce } = clipboard.current;
    if (!cn.length) return;
    const ns = rf.getNodes();
    const used = new Set(ns.map(n => n.id).concat(rf.getEdges().map(e => e.id)));
    const fresh = (p: string) => { let k = 1; while (used.has(`${p}${k}`)) k++; used.add(`${p}${k}`); return `${p}${k}`; };
    const idMap = new Map<string, string>();
    const pasted = cn.map(n => {
      const nid = fresh(n.type === 'subgraphNode' ? 'group' : 'node'); idMap.set(n.id, nid);
      const pos = at ? { x: at.x + (n.position.x - cn[0].position.x), y: at.y + (n.position.y - cn[0].position.y) } : { x: n.position.x + 40, y: n.position.y + 40 };
      const keepParent = n.parentId && idMap.has(n.parentId) ? idMap.get(n.parentId) : at ? undefined : n.parentId;
      return { ...n, id: nid, position: pos, parentId: keepParent, selected: true, data: { ...n.data } };
    });
    const pe = ce.filter(e => idMap.has(e.source) && idMap.has(e.target))
      .map(e => ({ ...e, id: fresh('e'), source: idMap.get(e.source)!, target: idMap.get(e.target)!, selected: false }));
    const merged = [...ns.map(n => ({ ...n, selected: false })), ...pasted];
    commit([...merged.filter(n => n.type === 'subgraphNode'), ...merged.filter(n => n.type !== 'subgraphNode')],
      [...rf.getEdges().map(e => ({ ...e, selected: false })), ...pe]);
  }, [rf, commit]);

  return { align, paste };
}
