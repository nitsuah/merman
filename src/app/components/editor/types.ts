import type { Node, Edge, useReactFlow } from '@xyflow/react';
import type { ParsedDiagram } from '../../utils/parseMermaid';

export type Flow = ReturnType<typeof useReactFlow>;
export type SetNodes = React.Dispatch<React.SetStateAction<Node[]>>;
export type SetEdges = React.Dispatch<React.SetStateAction<Edge[]>>;
export type Commit = (ns: Node[], es: Edge[]) => void;
export type MapEdges = (fn: (e: Edge) => Edge) => void;
export type Clipboard = React.MutableRefObject<{ nodes: Node[]; edges: Edge[] }>;

export interface EditorApi {
  exportSvg: (opts?: { isDark?: boolean }) => string;
  exportPng: (scale?: number, opts?: { isDark?: boolean }) => Promise<string>;
  isReady: () => boolean;
}

// ─── Context menu state ──────────────────────────────────────────────────────

export interface CMState { type: 'node' | 'edge' | 'pane'; x: number; y: number; canvasX?: number; canvasY?: number; targetId?: string }

export interface Props { diagram: ParsedDiagram; isDark: boolean; onChange: (d: ParsedDiagram) => void; apiRef?: React.MutableRefObject<EditorApi | null> }
