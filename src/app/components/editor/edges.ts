import type { Edge } from '@xyflow/react';
import { edgeVisual, edgeMarkers } from '../../utils/diagramToFlow';
import type { LineStyle, NodeShape, HeadKind } from '../../utils/parseMermaid';

// ─── Edge kinds ──────────────────────────────────────────────────────────────

export const EDGE_KINDS: { id: string; label: string; lineStyle: LineStyle; arrowStart: boolean; arrowEnd: boolean; endHead?: HeadKind }[] = [
  { id: 'arrow',  label: '-->',  lineStyle: 'solid',  arrowStart: false, arrowEnd: true },
  { id: 'dotted', label: '-.->', lineStyle: 'dotted', arrowStart: false, arrowEnd: true },
  { id: 'thick',  label: '==>',  lineStyle: 'thick',  arrowStart: false, arrowEnd: true },
  { id: 'open',   label: '---',  lineStyle: 'solid',  arrowStart: false, arrowEnd: false },
  { id: 'bidir',  label: '<-->', lineStyle: 'solid',  arrowStart: true,  arrowEnd: true },
  { id: 'cross',  label: '--x',  lineStyle: 'solid',  arrowStart: false, arrowEnd: true, endHead: 'cross' },
  { id: 'circle', label: '--o',  lineStyle: 'solid',  arrowStart: false, arrowEnd: true, endHead: 'circle' },
  { id: 'invisible', label: '~~~', lineStyle: 'invisible', arrowStart: false, arrowEnd: false },
];

/** linkStyle colours offered in the edge menu (written as `linkStyle N stroke:...`). */
export const EDGE_COLORS: { id: string; label: string; color?: string }[] = [
  { id: '', label: 'default' },
  { id: 'red', label: 'red', color: '#ef4444' },
  { id: 'orange', label: 'orange', color: '#f97316' },
  { id: 'green', label: 'green', color: '#22c55e' },
  { id: 'blue', label: 'blue', color: '#3b82f6' },
  { id: 'purple', label: 'purple', color: '#a855f7' },
];
export const kindMatches = (k: typeof EDGE_KINDS[number], d: EdgeData) =>
  k.lineStyle === d.lineStyle && k.arrowStart === d.arrowStart && k.arrowEnd === d.arrowEnd
  && (k.endHead ?? 'arrow') === (d.endHead ?? 'arrow') && (d.startHead ?? 'arrow') === 'arrow';

export const SHAPE_OPTS: { id: NodeShape; label: string }[] = [
  { id: 'rect', label: '[ ]' }, { id: 'round', label: '( )' }, { id: 'stadium', label: '([ ])' },
  { id: 'diamond', label: '{ }' }, { id: 'cylinder', label: '[( )]' }, { id: 'circle', label: '(( ))' },
  { id: 'hexagon', label: '{{ }}' }, { id: 'subroutine', label: '[[ ]]' },
];

export type EdgeData = {
  lineStyle: LineStyle; arrowStart: boolean; arrowEnd: boolean; label?: string; manualHandles?: boolean;
  startHead?: HeadKind; endHead?: HeadKind; length?: number; linkStyle?: string;
};

export function styledEdge(e: Edge, d: EdgeData, defaultStyle?: string): Edge {
  const data = { ...(e.data as EdgeData), ...d };
  if (data.lineStyle === 'invisible') { data.label = undefined; }
  return {
    ...e, data, label: data.lineStyle === 'invisible' ? undefined : e.label,
    style: edgeVisual(data.lineStyle, data.linkStyle, defaultStyle),
    ...edgeMarkers(data, defaultStyle),
  };
}
