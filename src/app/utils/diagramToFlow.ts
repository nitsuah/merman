import type { CSSProperties } from 'react';
import { MarkerType } from '@xyflow/react';
import type { Node, Edge } from '@xyflow/react';
import Dagre from '@dagrejs/dagre';
import type { ParsedDiagram } from './parseMermaid';
import { getStylesForClasses } from './parseMermaid';

const NODE_W = 200;
const NODE_H = 56;
const GROUP_PADDING = 48;
const GROUP_HEADER = 36;

// Run dagre on a flat set of nodes, returning id→{x,y}
function dagreLayout(
  items: { id: string; w: number; h: number }[],
  edgePairs: { src: string; tgt: string }[],
  rankdir: string,
): Map<string, { x: number; y: number }> {
  const g = new Dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir, ranksep: 60, nodesep: 40, marginx: 20, marginy: 20 });
  for (const item of items) g.setNode(item.id, { width: item.w, height: item.h });
  for (const { src, tgt } of edgePairs) {
    if (g.hasNode(src) && g.hasNode(tgt)) g.setEdge(src, tgt);
  }
  Dagre.layout(g);
  const result = new Map<string, { x: number; y: number }>();
  for (const item of items) {
    const n = g.node(item.id);
    if (n) result.set(item.id, { x: n.x - item.w / 2, y: n.y - item.h / 2 });
  }
  return result;
}

export function diagramToFlow(
  diagram: ParsedDiagram,
  existingPositions: Map<string, { x: number; y: number }> = new Map(),
  existingGroupSizes: Map<string, { width: number; height: number }> = new Map(),
): { nodes: Node[]; edges: Edge[] } {
  const rfNodes: Node[] = [];
  const rfEdges: Edge[] = [];

  // ------ Subgraphs as group nodes ------
  // Process from innermost outward so we know child sizes before parent layout.
  // Build subgraph depth map
  const depthOf = (id: string, depth = 0): number => {
    const sub = diagram.subgraphs.find(s => s.id === id);
    return sub?.parentId ? depthOf(sub.parentId, depth + 1) : depth;
  };
  const sortedSubs = [...diagram.subgraphs].sort((a, b) => depthOf(b.id) - depthOf(a.id));

  const groupSizes = new Map<string, { width: number; height: number }>();

  for (const sub of sortedSubs) {
    // children = nodes + subgraphs whose parentId === sub.id
    const childNodes = diagram.nodes.filter(n => n.parentId === sub.id);
    const childSubs = diagram.subgraphs.filter(s => s.parentId === sub.id);

    const items: { id: string; w: number; h: number }[] = [
      ...childNodes.map(n => ({ id: n.id, w: NODE_W, h: NODE_H })),
      ...childSubs.map(s => {
        const sz = groupSizes.get(s.id) ?? { width: 200, height: 150 };
        return { id: s.id, w: sz.width, h: sz.height };
      }),
    ];

    const edgePairs = diagram.edges
      .map(e => ({ src: e.source, tgt: e.target }))
      .filter(ep => items.some(i => i.id === ep.src) && items.some(i => i.id === ep.tgt));

    if (items.length === 0) {
      groupSizes.set(sub.id, existingGroupSizes.get(sub.id) ?? { width: 200, height: 120 });
      continue;
    }

    const positions = dagreLayout(items, edgePairs, sub.direction ?? 'TB');
    let maxX = 0, maxY = 0;
    for (const item of items) {
      const pos = positions.get(item.id) ?? { x: 0, y: 0 };
      maxX = Math.max(maxX, pos.x + item.w);
      maxY = Math.max(maxY, pos.y + item.h);
    }

    const groupW = maxX + GROUP_PADDING * 2;
    const groupH = maxY + GROUP_HEADER + GROUP_PADDING * 2;

    // Use existing size if user has resized, otherwise use computed
    const existingSz = existingGroupSizes.get(sub.id);
    const finalW = existingSz ? existingSz.width : groupW;
    const finalH = existingSz ? existingSz.height : groupH;
    groupSizes.set(sub.id, { width: finalW, height: finalH });

    // Store child relative positions for later node creation
    for (const item of items) {
      const pos = positions.get(item.id) ?? { x: 0, y: 0 };
      if (!existingPositions.has(item.id)) {
        existingPositions.set(item.id, {
          x: pos.x + GROUP_PADDING,
          y: pos.y + GROUP_HEADER + GROUP_PADDING,
        });
      }
    }
  }

  // Top-level layout
  const topSubs = diagram.subgraphs.filter(s => !s.parentId);
  const topNodes = diagram.nodes.filter(n => !n.parentId);
  const topItems: { id: string; w: number; h: number }[] = [
    ...topSubs.map(s => {
      const sz = groupSizes.get(s.id) ?? { width: 200, height: 150 };
      return { id: s.id, w: sz.width, h: sz.height };
    }),
    ...topNodes.map(n => ({ id: n.id, w: NODE_W, h: NODE_H })),
  ];

  const topEdgePairs = diagram.edges
    .map(e => ({ src: e.source, tgt: e.target }))
    .filter(ep => topItems.some(i => i.id === ep.src) && topItems.some(i => i.id === ep.tgt));

  const topPositions = dagreLayout(topItems, topEdgePairs, diagram.direction);

  for (const item of topItems) {
    if (!existingPositions.has(item.id)) {
      existingPositions.set(item.id, topPositions.get(item.id) ?? { x: 0, y: 0 });
    }
  }

  // ------ Emit React Flow group nodes (subgraphs) ------
  for (const sub of diagram.subgraphs) {
    const styles = getStylesForClasses(sub.classNames, diagram.classDefs);
    const sz = groupSizes.get(sub.id) ?? { width: 200, height: 150 };
    const pos = existingPositions.get(sub.id) ?? { x: 0, y: 0 };

    rfNodes.push({
      id: sub.id,
      type: 'subgraphNode',
      position: pos,
      data: {
        label: sub.label,
        classNames: sub.classNames,
        styles,
        direction: sub.direction,
      },
      parentId: sub.parentId,
      extent: sub.parentId ? 'parent' : undefined,
      style: { width: sz.width, height: sz.height },
      zIndex: -1,
    } as Node);
  }

  // ------ Emit React Flow service nodes ------
  for (const node of diagram.nodes) {
    const styles = getStylesForClasses(node.classNames, diagram.classDefs);
    const pos = existingPositions.get(node.id) ?? { x: 20, y: 20 };

    rfNodes.push({
      id: node.id,
      type: 'serviceNode',
      position: pos,
      data: {
        label: node.label,
        classNames: node.classNames,
        styles,
      },
      parentId: node.parentId,
      extent: node.parentId ? 'parent' : undefined,
    } as Node);
  }

  // ------ Emit React Flow edges ------
  for (const edge of diagram.edges) {
    rfEdges.push({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.label,
      type: 'smoothstep',
      style: {
        strokeDasharray: edge.lineStyle === 'dotted' ? '6 4' : undefined,
        stroke: '#6b7280',
        strokeWidth: 1.5,
      },
      markerStart: edge.arrowStart
        ? { type: MarkerType.ArrowClosed, color: '#6b7280', width: 14, height: 14 }
        : undefined,
      markerEnd: edge.arrowEnd
        ? { type: MarkerType.ArrowClosed, color: '#6b7280', width: 14, height: 14 }
        : undefined,
      labelStyle: { fontSize: 11, fill: '#6b7280' },
      labelBgStyle: { fill: '#f9fafb', fillOpacity: 0.8 },
    } as Edge);
  }

  return { nodes: rfNodes, edges: rfEdges };
}

export function flowToDiagram(
  rfNodes: Node[],
  rfEdges: Edge[],
  original: ParsedDiagram,
): ParsedDiagram {
  const nodes = rfNodes
    .filter(n => n.type === 'serviceNode')
    .map(n => ({
      id: n.id,
      label: (n.data.label as string) ?? n.id,
      classNames: (n.data.classNames as string[]) ?? [],
      parentId: n.parentId,
    }));

  const subgraphs = rfNodes
    .filter(n => n.type === 'subgraphNode')
    .map(n => ({
      id: n.id,
      label: (n.data.label as string) ?? n.id,
      classNames: (n.data.classNames as string[]) ?? [],
      direction: n.data.direction as string | undefined,
      parentId: n.parentId,
    }));

  const edges = rfEdges.map(e => ({
    id: e.id,
    source: e.source,
    target: e.target,
    label: typeof e.label === 'string' && e.label ? e.label : undefined,
    lineStyle: ((e.style as CSSProperties)?.strokeDasharray ? 'dotted' : 'solid') as 'solid' | 'dotted',
    arrowStart: !!e.markerStart,
    arrowEnd: !!e.markerEnd,
  }));

  return {
    direction: original.direction,
    nodes,
    subgraphs,
    edges,
    classDefs: original.classDefs,
  };
}
