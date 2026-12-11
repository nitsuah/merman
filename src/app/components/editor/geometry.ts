import type { Node } from '@xyflow/react';
import { NODE_W, NODE_H } from '../../utils/diagramToFlow';

// ─── Geometry helpers ────────────────────────────────────────────────────────

export function getAbsPos(node: Node, all: Node[], depth = 0): { x: number; y: number } {
  if (!node.parentId || depth > 50) return node.position;
  const parent = all.find(n => n.id === node.parentId);
  if (!parent) return node.position;
  const p = getAbsPos(parent, all, depth + 1);
  return { x: p.x + node.position.x, y: p.y + node.position.y };
}
export const sizeOf = (n: Node) => ({
  w: Number(n.measured?.width ?? n.width ?? n.style?.width ?? NODE_W),
  h: Number(n.measured?.height ?? n.height ?? n.style?.height ?? NODE_H),
});
