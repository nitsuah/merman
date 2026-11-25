import type { Node, Edge } from '@xyflow/react';
import type { NodeShape } from './parseMermaid';
import { NODE_W, NODE_H } from './diagramToFlow';

// Compact, standalone SVG of the whole diagram built from the model + measured
// geometry (not a DOM snapshot), so files stay small and render anywhere.

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FONT = 'system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';

function absPos(n: Node, byId: Map<string, Node>, depth = 0): { x: number; y: number } {
  if (!n.parentId || depth > 50) return n.position;
  const p = byId.get(n.parentId);
  if (!p) return n.position;
  const pp = absPos(p, byId, depth + 1);
  return { x: pp.x + n.position.x, y: pp.y + n.position.y };
}
const sizeOf = (n: Node) => ({
  w: Number(n.measured?.width ?? n.width ?? n.style?.width ?? NODE_W),
  h: Number(n.measured?.height ?? n.height ?? n.style?.height ?? NODE_H),
});

let ctx2d: CanvasRenderingContext2D | null = null;
function measure(text: string, font: string): number {
  if (typeof document === 'undefined') return text.length * 6.5;
  ctx2d ??= document.createElement('canvas').getContext('2d');
  if (!ctx2d) return text.length * 6.5;
  ctx2d.font = font;
  return ctx2d.measureText(text).width;
}

function decode(s: string): string {
  if (typeof document === 'undefined') return s.replace(/&amp;/g, '&');
  const t = document.createElement('textarea');
  t.innerHTML = s;
  return t.value;
}

/** Label → lines: split on <br>, strip tags, wrap to maxW. */
function wrapLabel(label: string, maxW: number, font: string): string[] {
  const out: string[] = [];
  for (const seg of label.split(/<br\s*\/?>/i)) {
    const text = decode(seg.replace(/<[^>]+>/g, '')).trim();
    if (!text) { out.push(''); continue; }
    let line = '';
    for (const word of text.split(/\s+/)) {
      const tryLine = line ? `${line} ${word}` : word;
      if (line && measure(tryLine, font) > maxW) { out.push(line); line = word; } else line = tryLine;
    }
    out.push(line);
  }
  return out;
}

const POLY: Partial<Record<NodeShape, number[][]>> = {
  diamond: [[.5, 0], [1, .5], [.5, 1], [0, .5]],
  hexagon: [[.12, 0], [.88, 0], [1, .5], [.88, 1], [.12, 1], [0, .5]],
  parallelogram: [[.12, 0], [1, 0], [.88, 1], [0, 1]],
  parallelogram_alt: [[0, 0], [.88, 0], [1, 1], [.12, 1]],
  trapezoid: [[.12, 0], [.88, 0], [1, 1], [0, 1]],
  trapezoid_alt: [[0, 0], [1, 0], [.88, 1], [.12, 1]],
  asymmetric: [[0, 0], [1, 0], [1, 1], [0, 1], [.12, .5]],
};

export interface ExportOptions { isDark?: boolean; padding?: number; background?: boolean }

export function buildSvg(nodes: Node[], edges: Edge[], root: ParentNode, opts: ExportOptions = {}): string {
  const dark = !!opts.isDark;
  const pad = opts.padding ?? 24;
  const byId = new Map(nodes.map(n => [n.id, n]));
  const C = {
    bg: dark ? '#0d1117' : '#f8fafc',
    nodeBg: dark ? '#1f2937' : '#ffffff', nodeBd: dark ? '#4b5563' : '#d1d5db', text: dark ? '#f3f4f6' : '#111827',
    grpBg: dark ? 'rgba(31,41,55,.5)' : 'rgba(249,250,251,.65)', grpBd: dark ? '#374151' : '#9ca3af', grpText: dark ? '#d1d5db' : '#374151',
    edge: '#6b7280', lblBg: dark ? '#1f2937' : '#f9fafb', lblBd: dark ? '#374151' : '#e5e7eb', lblText: dark ? '#d1d5db' : '#4b5563',
  };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x: number, y: number, w: number, h: number) => {
    minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x + w); maxY = Math.max(maxY, y + h);
  };

  const groupsSvg: string[] = [];
  const nodesSvg: string[] = [];
  const depth = (n: Node): number => (n.parentId && byId.get(n.parentId) ? 1 + depth(byId.get(n.parentId)!) : 0);
  const groups = nodes.filter(n => n.type === 'subgraphNode').sort((a, b) => depth(a) - depth(b));

  for (const g of groups) {
    const { x, y } = absPos(g, byId); const { w, h } = sizeOf(g);
    grow(x, y, w, h);
    const st = (g.data.styles ?? {}) as Record<string, string>;
    const fill = st.backgroundColor ?? C.grpBg, stroke = st.borderColor ?? C.grpBd;
    const dash = st.borderStyle === 'dashed' ? ' stroke-dasharray="5 3"' : '';
    groupsSvg.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${esc(fill)}" stroke="${esc(stroke)}"${dash}/>` +
      `<line x1="${x}" y1="${y + 28}" x2="${x + w}" y2="${y + 28}" stroke="${esc(stroke)}" stroke-opacity=".6"/>` +
      `<text x="${x + 10}" y="${y + 18}" font-size="11" font-weight="700" fill="${esc(st.color ?? C.grpText)}">${esc(decode(String(g.data.label ?? g.id)))}</text>`);
  }

  for (const n of nodes) {
    if (n.type !== 'serviceNode') continue;
    const { x, y } = absPos(n, byId); const { w, h } = sizeOf(n);
    grow(x, y, w, h);
    const st = (n.data.styles ?? {}) as Record<string, string>;
    const fill = esc(st.backgroundColor ?? C.nodeBg), stroke = esc(st.borderColor ?? C.nodeBd);
    const dash = st.borderStyle === 'dashed' ? ' stroke-dasharray="5 3"' : '';
    const shape = (n.data.shape as NodeShape) ?? 'rect';
    const sw = ` stroke-width="2"${dash}`;
    let body = '';
    const poly = POLY[shape];
    if (poly) body = `<polygon points="${poly.map(([px, py]) => `${(x + px * w).toFixed(1)},${(y + py * h).toFixed(1)}`).join(' ')}" fill="${fill}" stroke="${stroke}"${sw}/>`;
    else if (shape === 'circle' || shape === 'doublecircle') {
      const r = Math.min(w, h) / 2;
      body = `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${r}" fill="${fill}" stroke="${stroke}"${sw}/>`;
      if (shape === 'doublecircle') body += `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${r + 5}" fill="none" stroke="${stroke}"${sw}/>`;
    } else if (shape === 'cylinder') {
      const ry = 6;
      body = `<path d="M${x},${y + ry} a${w / 2},${ry} 0 0,0 ${w},0 a${w / 2},${ry} 0 0,0 -${w},0 v${h - 2 * ry} a${w / 2},${ry} 0 0,0 ${w},0 v-${h - 2 * ry}" fill="${fill}" stroke="${stroke}"${sw}/>`;
    } else {
      const rx = shape === 'round' ? 16 : shape === 'stadium' ? h / 2 : 6;
      body = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}"${sw}/>`;
      if (shape === 'subroutine') body += `<path d="M${x + 7},${y} v${h} M${x + w - 7},${y} v${h}" stroke="${stroke}" stroke-width="1.5"/>`;
    }
    const font = `12px ${FONT}`;
    const lines = wrapLabel(String(n.data.label ?? n.id), Math.max(40, w - (poly ? 48 : 24)), font);
    const lh = 17.4, top = y + h / 2 - (lines.length * lh) / 2 + 12.5;
    const text = lines.map((l, i) => `<tspan x="${x + w / 2}" y="${(top + i * lh).toFixed(1)}">${esc(l)}</tspan>`).join('');
    nodesSvg.push(`${body}<text text-anchor="middle" font-size="12" fill="${esc(st.color ?? C.text)}">${text}</text>`);
  }

  const edgesSvg: string[] = [];
  const labelsSvg: string[] = [];
  const usedMarkers = new Map<string, { head: string; color: string }>();
  for (const e of edges) {
    const pathEl = root.querySelector(`.react-flow__edge[data-id="${CSS.escape(e.id)}"] path.react-flow__edge-path`) as SVGPathElement | null;
    const d = pathEl?.getAttribute('d');
    if (!d) continue;
    const data = (e.data ?? {}) as { lineStyle?: string; arrowStart?: boolean; arrowEnd?: boolean; startHead?: string; endHead?: string };
    if (data.lineStyle === 'invisible') continue; // `~~~`: Mermaid draws nothing
    const st = (e.style ?? {}) as { stroke?: string; strokeWidth?: number | string; strokeDasharray?: string };
    const color = st.stroke && st.stroke !== '#6b7280' ? st.stroke : C.edge;
    // markers are per colour so a red link gets a red arrowhead
    const mk = (on?: boolean, head?: string) => {
      if (!on) return '';
      const id = `m-${head ?? 'arrow'}${color === C.edge ? '' : '-' + color.replace(/[^\w]/g, '')}`;
      usedMarkers.set(id, { head: head ?? 'arrow', color });
      return id;
    };
    const ms = mk(data.arrowStart, data.startHead), me = mk(data.arrowEnd, data.endHead);
    const width = st.strokeWidth ?? (data.lineStyle === 'thick' ? 3 : 1.5);
    const dashV = st.strokeDasharray ?? (data.lineStyle === 'dotted' ? '6 4' : undefined);
    const dash = dashV ? ` stroke-dasharray="${esc(String(dashV))}"` : '';
    edgesSvg.push(`<path d="${d}" fill="none" stroke="${esc(color)}" stroke-width="${width}"${dash}${ms ? ` marker-start="url(#${ms})"` : ''}${me ? ` marker-end="url(#${me})"` : ''}/>`);
    try {
      const b = pathEl!.getBBox(); grow(b.x, b.y, b.width, b.height);
    } catch { /* not rendered */ }
    const label = typeof e.label === 'string' ? e.label : '';
    if (label) {
      const lblEl = root.querySelector(`.merman-edge-label[data-edge-id="${CSS.escape(e.id)}"]`) as HTMLElement | null;
      const m = lblEl && /translate\(([-\d.]+)px,\s*([-\d.]+)px\)\s*$/.exec(lblEl.style.transform);
      if (m) {
        const lx = Number(m[1]), ly = Number(m[2]);
        const tw = measure(label, `11px ${FONT}`) + 12;
        grow(lx - tw / 2, ly - 9, tw, 18);
        labelsSvg.push(`<rect x="${(lx - tw / 2).toFixed(1)}" y="${ly - 9}" width="${tw.toFixed(1)}" height="18" rx="4" fill="${C.lblBg}" stroke="${C.lblBd}"/>` +
          `<text x="${lx}" y="${ly + 4}" text-anchor="middle" font-size="11" fill="${C.lblText}">${esc(label)}</text>`);
      }
    }
  }

  if (!isFinite(minX)) { minX = 0; minY = 0; maxX = 100; maxY = 100; }
  const vx = Math.floor(minX - pad), vy = Math.floor(minY - pad);
  const vw = Math.ceil(maxX - minX + pad * 2), vh = Math.ceil(maxY - minY + pad * 2);
  const markerDef = (id: string, head: string, col: string) => {
    const c = esc(col);
    if (head === 'cross') return `<marker id="${id}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M1,1L9,9M9,1L1,9" stroke="${c}" stroke-width="2"/></marker>`;
    if (head === 'circle') return `<marker id="${id}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><circle cx="5" cy="5" r="4" fill="${C.bg}" stroke="${c}" stroke-width="1.5"/></marker>`;
    return `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="${c}"/></marker>`;
  };
  const defs = [...usedMarkers].map(([id, m]) => markerDef(id, m.head, m.color)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}" font-family="${FONT}">` +
    (defs ? `<defs>${defs}</defs>` : '') +
    (opts.background !== false ? `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${C.bg}"/>` : '') +
    groupsSvg.join('') + edgesSvg.join('') + nodesSvg.join('') + labelsSvg.join('') + '</svg>';
}

export async function svgToPng(svg: string, scale = 2): Promise<string> {
  const m = /width="(\d+)" height="(\d+)"/.exec(svg);
  const w = Number(m?.[1] ?? 800), h = Number(m?.[2] ?? 600);
  const img = new Image();
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('SVG image failed to load')); img.src = url; });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  c.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/png');
}
