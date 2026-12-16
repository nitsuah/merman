// Mermaid flowchart parser for merman — shared types.
// Goal: never silently drop content. Anything we don't model is kept as a
// passthrough line (and reported in `unknown` if it isn't a plain comment).

export interface ClassDef {
  name: string;
  rawStyles: string;
}

export type NodeShape =
  | 'rect' | 'round' | 'stadium' | 'subroutine' | 'cylinder' | 'circle'
  | 'doublecircle' | 'diamond' | 'hexagon' | 'asymmetric'
  | 'parallelogram' | 'parallelogram_alt' | 'trapezoid' | 'trapezoid_alt';

export interface FlowNode {
  id: string;
  label: string;
  classNames: string[];
  parentId?: string;
  shape?: NodeShape;
}

export interface FlowSubgraph {
  id: string;
  label: string;
  direction?: string;
  classNames: string[];
  parentId?: string;
}

/** `invisible` is Mermaid's `~~~`: laid out like a link but not drawn. */
export type LineStyle = 'solid' | 'dotted' | 'thick' | 'invisible';

/** Arrowhead drawn when arrowStart/arrowEnd is set: arrow (default), cross (x) or circle (o). */
export type HeadKind = 'arrow' | 'cross' | 'circle';

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  lineStyle: LineStyle;
  arrowStart: boolean;
  arrowEnd: boolean;
  startHead?: HeadKind;
  endHead?: HeadKind;
  /** extra link length: 1 = normal (`-->`), 2 = `--->`, ... */
  length?: number;
  sourceHandle?: string;
  targetHandle?: string;
  /** raw CSS from `linkStyle <index> ...` (e.g. `stroke:#f00,stroke-width:2px`) */
  linkStyle?: string;
}

/** Stable key per edge: `source>target#n` (n = occurrence among same-direction pairs). */
export function edgeKeys(edges: Pick<FlowEdge, 'source' | 'target'>[]): string[] {
  const seen = new Map<string, number>();
  return edges.map(e => {
    const base = `${e.source}>${e.target}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return `${base}#${n}`;
  });
}

/**
 * A line kept verbatim (comment, linkStyle, click, unparsed statement).
 * `after` anchors it to the element it followed in the source so the
 * serializer can put it back in the same place.
 */
export interface PassLine {
  text: string;
  /** anchor key: start | header | sg:ID | dir:ID | end:ID | node:ID | edge:KEY | classDef:NAME | class:CLS | style:ID */
  after: string;
  /** enclosing subgraph id at the time it was read */
  scope?: string;
  unknown?: boolean;
}

export interface DiagramLayout {
  /** node/subgraph id -> [x, y] (relative to parent subgraph, React Flow coords) */
  n?: Record<string, [number, number]>;
  /** subgraph id -> [width, height] */
  s?: Record<string, [number, number]>;
  /** edge key (`source>target#n`, or a legacy numeric index) -> [sourceHandle, targetHandle] */
  e?: Record<string, [string, string]>;
}

export interface UnknownLine {
  line: number;
  text: string;
}

export interface ClickHandler {
  targetId: string;
  url: string;
  tooltip?: string;
  /** anchor where this click statement appeared in the source (for re-emission at same position) */
  sourceAnchor?: string;
  /** anchor assigned to this click statement itself (for passthrough lines that follow it) */
  ownAnchor?: string;
}

export interface ParsedDiagram {
  direction: string;
  nodes: FlowNode[];
  subgraphs: FlowSubgraph[];
  edges: FlowEdge[];
  classDefs: ClassDef[];
  /** `style id css` statements */
  styles?: { id: string; raw: string }[];
  /** raw CSS from `linkStyle default ...` */
  linkStyleDefault?: string;
  title?: string;
  /** className -> legend label (from `%% legend:` comment) */
  legend?: Record<string, string>;
  layout?: DiagramLayout;
  /** lines kept verbatim (comments, linkStyle, click, unparsed statements) */
  passthrough?: PassLine[];
  /** statements we could not parse (subset of passthrough) */
  unknown?: UnknownLine[];
  /** parsed click handlers */
  clickHandlers?: ClickHandler[];
}