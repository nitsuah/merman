import { createContext } from 'react';
import { ROUTE_MODES, type Pt, type Rect, type RouteMode } from '../../utils/routeEdge';

// ─── Routing context: node boxes + mode, shared by every edge ────────────────

/** `existing` maps an edge id to the orthogonal routes of the edges drawn before it. */
export interface RouteCtx { rects: Rect[]; mode: RouteMode; existing: Map<string, Pt[][]> }
export const RouteContext = createContext<RouteCtx>({ rects: [], mode: 'smart', existing: new Map() });
export const ROUTE_KEY = 'merman-route';
export const loadRouteMode = (): RouteMode => {
  try {
    const fromHash = /[#&]route=(\w+)/.exec(location.hash)?.[1];
    const v = (fromHash ?? localStorage.getItem(ROUTE_KEY)) as RouteMode | null;
    return v && ROUTE_MODES.includes(v) ? v : 'smart';
  } catch { return 'smart'; }
};
export const ROUTE_LABEL: Record<RouteMode, string> = {
  smart: 'Edges: curved, routed around nodes when blocked',
  orthogonal: 'Edges: orthogonal routes around nodes',
  curved: 'Edges: plain curves (no routing)',
};
