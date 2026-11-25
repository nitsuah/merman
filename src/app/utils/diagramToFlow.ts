import { MarkerType } from '@xyflow/react';
import type { Node, Edge } from '@xyflow/react';
import Dagre from '@dagrejs/dagre';
import type { ParsedDiagram, DiagramLayout, FlowEdge, LineStyle, NodeShape, HeadKind } from './parseMermaid';
import { getStylesForClasses, edgeKeys } from './parseMermaid';

export const NODE_W = 200;
export const NODE_H = 56;
const GROUP_PADDING = 40;
const GROUP_HEADER = 32;

/** Rough rendered size of a node from its label (layout runs before the DOM measures it). */
export function estimateNodeSize(label: string, shape?: string): { w: number; h: number } {
  const lines = label.split(/<br\s*\/?>/i).map(l => l.replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ' '));
  const longest = Math.max(1, ...lines.map(l => l.length));
  const textW = Math.min(216, longest * 6.6);
  const wrapped = lines.reduce((n, l) => n + Math.max(1, Math.ceil((l.length * 6.6) / 216)), 0);
  let w = Math.max(110, textW + 28), h = wrapped * 17.4 + 16;
  if (shape === 'diamond') { w += 40; h += 30; }
  if (shape === 'circle' || shape === 'doublecircle') { w = h = Math.max(w, h); }
  return { w: Math.round(w), h: Math.round(h) };
}

export const rankdir = (d?: string) => (d === 'TD' ? 'TB' : d ?? 'TB');

type Item = { id: string; w: number; h: number };
type Pair = { src: string; tgt: string; minlen?: number };

function dagreLayout(items: Item[], edgePairs: Pair[], dir: string): Map<string, { x: number; y: number }> {
  const g = new Dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: rankdir(dir), ranksep: 70, nodesep: 40, marginx: 0, marginy: 0 });
  for (const item of items) g.setNode(item.id, { width: item.w, height: item.h });
  for (const { src, tgt, minlen } of edgePairs) {
    if (g.hasNode(src) && g.hasNode(tgt) && src !== tgt) g.setEdge(src, tgt, { minlen: minlen ?? 1 });
  }
  Dagre.layout(g);
  const result = new Map<string, { x: number; y: number }>();
  for (const item of items) {
    const n = g.node(item.id);
    if (n) result.set(item.id, { x: n.x - item.w / 2, y: n.y - item.h / 2 });
  }
  return result;
}

/** Row-pack items into lines no wider than maxW. */
function gridPack(items: Item[], maxW: number, gap = 24): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  let x = 0, y = 0, rowH = 0;
  for (const it of items) {
    if (x > 0 && x + it.w > maxW) { x = 0; y += rowH + gap; rowH = 0; }
    out.set(it.id, { x, y });
    x += it.w + gap;
    rowH = Math.max(rowH, it.h);
  }
  return out;
}

/**
 * Lay out items: those connected by edges go through dagre; items with no
 * edges in this scope are packed into a grid next to them instead of a tall column.
 * Returned positions start at (0,0).
 */
export function layoutItems(items: Item[], pairs: Pair[], dir: string): Map<string, { x: number; y: number }> {
  const ids = new Set(items.map(i => i.id));
  const inScope = pairs.filter(p => ids.has(p.src) && ids.has(p.tgt) && p.src !== p.tgt);
  const linked = new Set(inScope.flatMap(p => [p.src, p.tgt]));
  const connected = items.filter(i => linked.has(i.id));
  const isolated = items.filter(i => !linked.has(i.id));
  const out = new Map<string, { x: number; y: number }>();
  const vertical = rankdir(dir) === 'TB' || rankdir(dir) === 'BT';

  let bw = 0, bh = 0;
  if (connected.length) {
    const laid = dagreLayout(connected, inScope, dir);
    for (const it of connected) {
      const p = laid.get(it.id) ?? { x: 0, y: 0 };
      out.set(it.id, p);
      bw = Math.max(bw, p.x + it.w); bh = Math.max(bh, p.y + it.h);
    }
  }
  if (isolated.length) {
    // pack across the flow: below the dagre block for LR/RL, beside it for TB/BT
    const tr = (i: Item): Item => vertical ? { id: i.id, w: i.h, h: i.w } : i;
    const area = isolated.reduce((a, i) => a + (i.w + 24) * (i.h + 24), 0);
    const along = vertical ? bh : bw;
    const maxAlong = Math.max(along, Math.sqrt(area * 1.6), Math.max(...isolated.map(i => tr(i).w)));
    const packed = gridPack(isolated.map(tr), maxAlong);
    const offset = connected.length ? (vertical ? bw : bh) + 40 : 0;
    for (const it of isolated) {
      const p = packed.get(it.id)!;
      out.set(it.id, vertical ? { x: offset + p.y, y: p.x } : { x: p.x, y: offset + p.y });
    }
  }
  return out;
}

/** Arrow uses React Flow's marker; x / o use custom <marker> defs rendered by the editor. */
export const markerFor = (on: boolean, head: HeadKind = 'arrow', color = '#6b7280') =>
  !on ? undefined
  : head === 'cross' ? 'merman-cross'
  : head === 'circle' ? 'merman-circle'
  : { type: MarkerType.ArrowClosed, color, width: 14, height: 14 };

/** The parts of a Mermaid `linkStyle` CSS string merman draws. */
export function parseLinkStyle(raw?: string): { stroke?: string; strokeWidth?: number; strokeDasharray?: string } {
  const out: { stroke?: string; strokeWidth?: number; strokeDasharray?: string } = {};
  for (const part of (raw ?? '').split(/,(?![^(]*\))/)) {
    const i = part.indexOf(':'); if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim().replace(/;$/, '');
    if (k === 'stroke') out.stroke = v;
    else if (k === 'stroke-width') { const n = parseFloat(v); if (n > 0) out.strokeWidth = n; }
    else if (k === 'stroke-dasharray') out.strokeDasharray = v.replace(/,/g, ' ');
  }
  return out;
}

/** Set (or with value undefined, remove) one property in a linkStyle CSS string. */
export function setLinkStyleProp(raw: string | undefined, key: string, value: string | undefined): string | undefined {
  const parts = (raw ?? '').split(/,(?![^(]*\))/).map(p => p.trim()).filter(Boolean)
    .filter(p => p.slice(0, p.indexOf(':')).trim() !== key);
  if (value) parts.unshift(`${key}:${value}`);
  return parts.length ? parts.join(',') : undefined;
}

export const DEFAULT_EDGE_COLOR = '#6b7280';

export function edgeVisual(lineStyle: LineStyle, linkStyle?: string, defaultStyle?: string) {
  const css = { ...parseLinkStyle(defaultStyle), ...parseLinkStyle(linkStyle) };
  if (lineStyle === 'invisible') {
    // Mermaid draws nothing; the editor shows a faint guide so it can be selected and edited
    return { stroke: '#9ca3af', strokeWidth: 1, strokeDasharray: '2 5', opacity: 0.55 };
  }
  return {
    stroke: css.stroke ?? DEFAULT_EDGE_COLOR,
    strokeWidth: css.strokeWidth ?? (lineStyle === 'thick' ? 3 : 1.5),
    strokeDasharray: css.strokeDasharray ?? (lineStyle === 'dotted' ? '6 4' : undefined),
  };
}

export function edgeMarkers(d: { lineStyle: LineStyle; arrowStart: boolean; arrowEnd: boolean; startHead?: HeadKind; endHead?: HeadKind; linkStyle?: string }, defaultStyle?: string) {
  const invisible = d.lineStyle === 'invisible';
  const color = edgeVisual(d.lineStyle, d.linkStyle, defaultStyle).stroke;
  return {
    markerStart: markerFor(!invisible && d.arrowStart, d.startHead, color),
    markerEnd: markerFor(!invisible && d.arrowEnd, d.endHead, color),
  };
}

export function toRfEdge(e: FlowEdge, defaultStyle?: string): Edge {
  return {
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? null,
    targetHandle: e.targetHandle ?? null,
    label: e.label,
    type: 'editableEdge',
    reconnectable: true,
    data: {
      lineStyle: e.lineStyle, arrowStart: e.arrowStart, arrowEnd: e.arrowEnd,
      startHead: e.startHead, endHead: e.endHead, length: e.length,
      label: e.label, manualHandles: !!e.sourceHandle, linkStyle: e.linkStyle,
    },
    style: edgeVisual(e.lineStyle, e.linkStyle, defaultStyle),
    ...edgeMarkers(e, defaultStyle),
  } as Edge;
}

/**
 * Convert the parsed model to React Flow nodes/edges.
 * Positions come from diagram.layout when present, else dagre.
 */
export function diagramToFlow(diagram: ParsedDiagram): { nodes: Node[]; edges: Edge[] } {
  const L: DiagramLayout = diagram.layout ?? {};
  const pos = new Map<string, { x: number; y: number }>();
  for (const [id, [x, y]] of Object.entries(L.n ?? {})) pos.set(id, { x, y });
  const groupSizes = new Map<string, { width: number; height: number }>();

  const depthOf = (id: string, depth = 0): number => {
    const sub = diagram.subgraphs.find(s => s.id === id);
    return sub?.parentId && depth < 50 ? depthOf(sub.parentId, depth + 1) : depth;
  };
  const sortedSubs = [...diagram.subgraphs].sort((a, b) => depthOf(b.id) - depthOf(a.id));

  for (const sub of sortedSubs) {
    const childNodes = diagram.nodes.filter(n => n.parentId === sub.id);
    const childSubs = diagram.subgraphs.filter(s => s.parentId === sub.id);
    const items = [
      ...childNodes.map(n => ({ id: n.id, ...estimateNodeSize(n.label, n.shape) })),
      ...childSubs.map(s => {
        const sz = groupSizes.get(s.id) ?? { width: 200, height: 150 };
        return { id: s.id, w: sz.width, h: sz.height };
      }),
    ];
    const saved = L.s?.[sub.id];
    if (items.length === 0) {
      groupSizes.set(sub.id, saved ? { width: saved[0], height: saved[1] } : { width: 200, height: 120 });
      continue;
    }
    const missing = items.filter(i => !pos.has(i.id));
    if (missing.length) {
      const edgePairs = diagram.edges.map(e => ({ src: e.source, tgt: e.target, minlen: e.length }));
      const laid = layoutItems(items, edgePairs, sub.direction ?? diagram.direction);
      // If everything is missing use dagre as-is; otherwise place new items below existing ones.
      if (missing.length === items.length) {
        for (const it of items) {
          const p = laid.get(it.id) ?? { x: 0, y: 0 };
          pos.set(it.id, { x: p.x + GROUP_PADDING, y: p.y + GROUP_HEADER + GROUP_PADDING });
        }
      } else {
        let maxY = 0;
        for (const it of items) if (pos.has(it.id)) maxY = Math.max(maxY, pos.get(it.id)!.y + it.h);
        missing.forEach((it, k) => pos.set(it.id, { x: GROUP_PADDING + k * (NODE_W + 20), y: maxY + 20 }));
      }
    }
    let maxX = 0, maxY = 0;
    for (const it of items) {
      const p = pos.get(it.id)!;
      maxX = Math.max(maxX, p.x + it.w);
      maxY = Math.max(maxY, p.y + it.h);
    }
    const computed = { width: maxX + GROUP_PADDING, height: maxY + GROUP_PADDING };
    groupSizes.set(sub.id, saved
      ? { width: Math.max(saved[0], computed.width), height: Math.max(saved[1], computed.height) }
      : computed);
  }

  // Top level
  const topSubs = diagram.subgraphs.filter(s => !s.parentId);
  const topNodes = diagram.nodes.filter(n => !n.parentId);
  const topItems = [
    ...topSubs.map(s => ({ id: s.id, w: groupSizes.get(s.id)!.width, h: groupSizes.get(s.id)!.height })),
    ...topNodes.map(n => ({ id: n.id, ...estimateNodeSize(n.label, n.shape) })),
  ];
  const topMissing = topItems.filter(i => !pos.has(i.id));
  if (topMissing.length) {
    // Lift edges to their top-level ancestors so cross-group edges shape the layout.
    const topOf = (id: string): string => {
      const n = diagram.nodes.find(x => x.id === id);
      const s = diagram.subgraphs.find(x => x.id === id);
      const parent = n?.parentId ?? s?.parentId;
      return parent ? topOf(parent) : id;
    };
    const pairs = diagram.edges.map(e => ({ src: topOf(e.source), tgt: topOf(e.target), minlen: e.length }));
    const laid = layoutItems(topItems, pairs, diagram.direction);
    if (topMissing.length === topItems.length) {
      for (const it of topItems) pos.set(it.id, laid.get(it.id) ?? { x: 0, y: 0 });
    } else {
      let maxY = 0;
      for (const it of topItems) if (pos.has(it.id)) maxY = Math.max(maxY, pos.get(it.id)!.y + it.h);
      topMissing.forEach((it, k) => pos.set(it.id, { x: k * (NODE_W + 30), y: maxY + 40 }));
    }
  }

  const rfNodes: Node[] = [];
  // parents must precede children
  const subsOrdered = [...diagram.subgraphs].sort((a, b) => depthOf(a.id) - depthOf(b.id));
  for (const sub of subsOrdered) {
    const sz = groupSizes.get(sub.id)!;
    rfNodes.push({
      id: sub.id,
      type: 'subgraphNode',
      position: pos.get(sub.id) ?? { x: 0, y: 0 },
      data: {
        label: sub.label,
        classNames: sub.classNames,
        styles: getStylesForClasses(sub.classNames, diagram.classDefs, diagram.styles?.find(s => s.id === sub.id)?.raw),
        direction: sub.direction,
      },
      parentId: sub.parentId,
      extent: sub.parentId ? 'parent' : undefined,
      style: { width: sz.width, height: sz.height },
      width: sz.width,
      height: sz.height,
      zIndex: -1,
    } as Node);
  }
  for (const node of diagram.nodes) {
    rfNodes.push({
      id: node.id,
      type: 'serviceNode',
      position: pos.get(node.id) ?? { x: 20, y: 20 },
      data: {
        label: node.label,
        shape: node.shape ?? 'rect',
        classNames: node.classNames,
        styles: getStylesForClasses(node.classNames, diagram.classDefs, diagram.styles?.find(s => s.id === node.id)?.raw),
      },
      parentId: node.parentId,
    } as Node);
  }

  const handles = L.e ?? {};
  const keys = edgeKeys(diagram.edges);
  const rfEdges = diagram.edges.map((e, i) => {
    const h = handles[keys[i]] ?? handles[String(i)]; // numeric = legacy v2 layout
    return toRfEdge(h ? { ...e, sourceHandle: h[0], targetHandle: h[1] } : e, diagram.linkStyleDefault);
  });
  return { nodes: rfNodes, edges: rfEdges };
}

/** Convert React Flow state back to the model (keeps everything the canvas doesn't own). */
export function flowToDiagram(rfNodes: Node[], rfEdges: Edge[], original: ParsedDiagram): ParsedDiagram {
  const nodes = rfNodes
    .filter(n => n.type === 'serviceNode')
    .map(n => {
      const shape = (n.data.shape as NodeShape | undefined) ?? 'rect';
      return {
        id: n.id,
        label: (n.data.label as string) ?? n.id,
        classNames: (n.data.classNames as string[]) ?? [],
        parentId: n.parentId,
        ...(shape !== 'rect' ? { shape } : {}),
      };
    });
  const subgraphs = rfNodes
    .filter(n => n.type === 'subgraphNode')
    .map(n => ({
      id: n.id,
      label: (n.data.label as string) ?? n.id,
      classNames: (n.data.classNames as string[]) ?? [],
      direction: n.data.direction as string | undefined,
      parentId: n.parentId,
    }));

  const layout: DiagramLayout = { n: {}, s: {}, e: {} };
  for (const n of rfNodes) {
    layout.n![n.id] = [Math.round(n.position.x), Math.round(n.position.y)];
    if (n.type === 'subgraphNode') {
      const w = Number(n.width ?? n.measured?.width ?? n.style?.width ?? 200);
      const h = Number(n.height ?? n.measured?.height ?? n.style?.height ?? 150);
      layout.s![n.id] = [Math.round(w), Math.round(h)];
    }
  }

  const keys = edgeKeys(rfEdges);
  const edges: FlowEdge[] = rfEdges.map((e, i) => {
    const d = (e.data ?? {}) as {
      lineStyle?: LineStyle; arrowStart?: boolean; arrowEnd?: boolean; manualHandles?: boolean;
      startHead?: HeadKind; endHead?: HeadKind; length?: number; linkStyle?: string;
    };
    if (d.manualHandles && e.sourceHandle && e.targetHandle) layout.e![keys[i]] = [e.sourceHandle, e.targetHandle];
    const fe: FlowEdge = {
      id: e.id,
      source: e.source,
      target: e.target,
      label: typeof e.label === 'string' && e.label ? e.label : undefined,
      lineStyle: d.lineStyle ?? 'solid',
      arrowStart: d.arrowStart ?? false,
      arrowEnd: d.arrowEnd ?? true,
    };
    if (d.startHead && d.startHead !== 'arrow') fe.startHead = d.startHead;
    if (d.endHead && d.endHead !== 'arrow') fe.endHead = d.endHead;
    if (d.length && d.length > 1) fe.length = d.length;
    if (d.linkStyle) fe.linkStyle = d.linkStyle;
    if (fe.lineStyle === 'invisible') { fe.arrowStart = false; fe.arrowEnd = false; delete fe.label; }
    return fe;
  });
  if (!Object.keys(layout.e!).length) delete layout.e;

  return { ...original, nodes, subgraphs, edges, layout };
}
