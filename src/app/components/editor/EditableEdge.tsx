import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps } from '@xyflow/react';

import { EditorContext } from '../EditorContext';
import { routeEdge, reconnectAnchors, type Side } from '../../utils/routeEdge';
import type { EdgeData } from './edges';
import { RouteContext } from './routing';

// ─── Editable edge ───────────────────────────────────────────────────────────

export const RECONNECT_RADIUS = 14;

export function EditableEdge({
  id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition,
  label, style, markerStart, markerEnd, selected, data,
}: EdgeProps) {
  const { onEdgeLabelChange, isDark } = useContext(EditorContext);
  const { rects, mode, existing } = useContext(RouteContext);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const probeRef = useRef<SVGGElement>(null);
  const invisible = (data as EdgeData | undefined)?.lineStyle === 'invisible';
  const [bezier, bx, by] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  const sp = sourcePosition as Side, tp = targetPosition as Side;
  const route = useMemo(
    () => routeEdge({ x: sourceX, y: sourceY }, sp, { x: targetX, y: targetY }, tp, rects, [source, target], invisible ? 'curved' : mode, existing.get(id)),
    [sourceX, sourceY, targetX, targetY, sp, tp, rects, source, target, mode, invisible, existing, id],
  );
  const path = route.path ?? bezier;
  const anchors = useMemo(
    () => reconnectAnchors({ x: sourceX, y: sourceY }, sp, { x: targetX, y: targetY }, tp, route.points, RECONNECT_RADIUS),
    [sourceX, sourceY, targetX, targetY, sp, tp, route],
  );
  // On short edges the label would sit on top of both reconnect anchors: lift it off the line.
  const horizontalish = Math.abs(targetX - sourceX) >= Math.abs(targetY - sourceY);
  const lift = anchors.adjusted && label ? 20 : 0;
  const lx = (route.label?.x ?? bx) + (horizontalish ? 0 : lift), ly = (route.label?.y ?? by) - (horizontalish ? lift : 0);

  // Short edges: React Flow's two reconnect circles overlap; move them onto the path.
  useLayoutEffect(() => {
    const g = probeRef.current?.closest('.react-flow__edge');
    if (!g) return;
    const a = anchors;
    for (const [cls, p] of [['source', a.source], ['target', a.target]] as const) {
      const c = g.querySelector(`.react-flow__edgeupdater-${cls}`);
      if (!c) continue;
      c.setAttribute('cx', String(p.x)); c.setAttribute('cy', String(p.y)); c.setAttribute('r', String(a.r));
    }
    g.toggleAttribute('data-short', a.adjusted);
  });
  const commit = () => { setEditing(false); if (draft !== (label ?? '')) onEdgeLabelChange(id, draft.trim()); };
  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);
  const st = style as React.CSSProperties;

  return (
    <>
      <g ref={probeRef} data-route={route.kind} />
      <BaseEdge
        id={id} path={path} interactionWidth={18}
        style={{ ...st, stroke: selected ? '#6366f1' : st?.stroke, strokeWidth: Number(st?.strokeWidth ?? 1.5) + (selected ? 1 : 0) }}
        markerStart={markerStart as string} markerEnd={markerEnd as string}
      />
      <EdgeLabelRenderer>
        <div
          style={{ position: 'absolute', transform: `translate(-50%,-50%) translate(${lx}px,${ly}px)`, pointerEvents: anchors.adjusted && !label && !editing ? 'none' : 'all', zIndex: 10 }}
          className="nodrag nopan merman-edge-label"
          data-edge-id={id}
          onDoubleClick={e => { e.stopPropagation(); setDraft(String(label ?? '')); setEditing(true); }}
        >
          {editing ? (
            <input
              ref={inputRef} value={draft}
              onChange={e => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); e.stopPropagation(); }}
              style={{ border: '1px solid #6366f1', borderRadius: 4, padding: '2px 6px', fontSize: 11, background: '#fff', color: '#111', outline: 'none', minWidth: 90 }}
            />
          ) : invisible ? null : label ? (
            <div title="Double-click to edit" style={{ background: isDark ? 'rgba(31,41,55,.95)' : 'rgba(249,250,251,.95)', border: `1px solid ${selected ? '#6366f1' : isDark ? '#374151' : '#e5e7eb'}`, borderRadius: 4, padding: '1px 6px', fontSize: 11, color: isDark ? '#d1d5db' : '#4b5563', cursor: 'text', whiteSpace: 'nowrap' }}>
              {label as string}
            </div>
          ) : (
            // on short edges the empty hit-area would cover the reconnect anchors; use the menu's Edit Label there
            <div title="Double-click to add a label" style={{ width: 26, height: 16, cursor: 'text', borderRadius: 4, border: selected && !anchors.adjusted ? '1px dashed #6366f1' : 'none', pointerEvents: anchors.adjusted ? 'none' : undefined }} />
          )}
        </div>
      </EdgeLabelRenderer>
    </>
  );
}
