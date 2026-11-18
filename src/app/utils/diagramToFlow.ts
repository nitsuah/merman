import { MarkerType } from '@xyflow/react';
import type { Node, Edge } from '@xyflow/react';
import Dagre from '@dagrejs/dagre';
import type { ParsedDiagram, DiagramLayout, FlowEdge, LineStyle, NodeShape } from './parseMermaid';
import { getStylesForClasses } from './parseMermaid';

export const NODE_W = 200;
export const NODE_H = 56;
const GROUP_PADDING = 40;
const GROUP_HEADER = 32;

export const rankdir = (d?: string) => (d === 'TD' ? 'TB' : d ?? 'TB');

function dagreLayout(
  items: { id: string; w: number; h: number }[],
  edgePairs: { src: string; tgt: string }[],
  dir: string,
): Map<string, { x: number; y: number }> {
  const g = new Dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: rankdir(dir), ranksep: 70, nodesep: 40, marginx: 20, marginy: 20 });
  for (const item of items) g.setNode(item.id, { width: item.w, height: item.h });
  for (const { src, tgt } of edgePairs) if (g.hasNode(src) && g.hasNode(tgt) && src !== tgt) g.setEdge(src, tgt);
  Dagre.layout(g);
  const result = new Map<string, { x: number; y: number }>();
  for (const item of items) {
    const n = g.node(item.id);
    if (n) result.set(item.id, { x: n.x - item.w / 2, y: n.y - item.h / 2 });
  }
  return result;
}

export const markerFor = (on: boolean, color = '#6b7280') =>
  on ? { type: MarkerType.ArrowClosed, color, width: 14, height: 14 } : undefined;

export function edgeVisual(lineStyle: LineStyle) {
  return {
    stroke: '#6b7280',
    strokeWidth: lineStyle === 'thick' ? 3 : 1.5,
    strokeDasharray: lineStyle === 'dotted' ? '6 4' : undefined,
  };
}

export function toRfEdge(e: FlowEdge): Edge {
  return {
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? null,
    targetHandle: e.targetHandle ?? null,
    label: e.label,
    type: 'editableEdge',
    reconnectable: true,
    data: { lineStyle: e.lineStyle, arrowStart: e.arrowStart, arrowEnd: e.arrowEnd, label: e.label, manualHandles: !!e.sourceHandle },
    style: edgeVisual(e.lineStyle),
    markerStart: markerFor(e.arrowStart),
    markerEnd: markerFor(e.arrowEnd),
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
      ...childNodes.map(n => ({ id: n.id, w: NODE_W, h: NODE_H })),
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
      const edgePairs = diagram.edges
        .map(e => ({ src: e.source, tgt: e.target }))
        .filter(ep => items.some(i => i.id === ep.src) && items.some(i => i.id === ep.tgt));
      const laid = dagreLayout(items, edgePairs, sub.direction ?? diagram.direction);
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
    ...topNodes.map(n => ({ id: n.id, w: NODE_W, h: NODE_H })),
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
    const pairs = diagram.edges.map(e => ({ src: topOf(e.source), tgt: topOf(e.target) }));
    const laid = dagreLayout(topItems, pairs, diagram.direction);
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
  const rfEdges = diagram.edges.map((e, i) => {
    const h = handles[String(i)];
    return toRfEdge(h ? { ...e, sourceHandle: h[0], targetHandle: h[1] } : e);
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

  const edges: FlowEdge[] = rfEdges.map((e, i) => {
    const d = (e.data ?? {}) as { lineStyle?: LineStyle; arrowStart?: boolean; arrowEnd?: boolean; manualHandles?: boolean };
    if (d.manualHandles && e.sourceHandle && e.targetHandle) layout.e![String(i)] = [e.sourceHandle, e.targetHandle];
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      label: typeof e.label === 'string' && e.label ? e.label : undefined,
      lineStyle: d.lineStyle ?? 'solid',
      arrowStart: d.arrowStart ?? false,
      arrowEnd: d.arrowEnd ?? true,
    };
  });
  if (!Object.keys(layout.e!).length) delete layout.e;

  return { ...original, nodes, subgraphs, edges, layout };
}
