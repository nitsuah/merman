export interface ClassDef {
  name: string;
  rawStyles: string;
}

export interface FlowNode {
  id: string;
  label: string;
  classNames: string[];
  parentId?: string;
}

export interface FlowSubgraph {
  id: string;
  label: string;
  direction?: string;
  classNames: string[];
  parentId?: string;
}

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  lineStyle: 'solid' | 'dotted';
  arrowStart: boolean;
  arrowEnd: boolean;
}

export interface ParsedDiagram {
  direction: string;
  nodes: FlowNode[];
  subgraphs: FlowSubgraph[];
  edges: FlowEdge[];
  classDefs: ClassDef[];
}

export function parseMermaid(text: string): ParsedDiagram {
  const lines = text.split('\n');
  const result: ParsedDiagram = {
    direction: 'LR',
    nodes: [],
    subgraphs: [],
    edges: [],
    classDefs: [],
  };

  const subgraphStack: string[] = [];
  const nodeIds = new Set<string>();
  const subgraphIds = new Set<string>();
  let ei = 0;

  const ensureNode = (id: string, label?: string) => {
    if (subgraphIds.has(id) || nodeIds.has(id)) return;
    nodeIds.add(id);
    result.nodes.push({
      id,
      label: label ?? id,
      classNames: [],
      parentId: subgraphStack.at(-1),
    });
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('%%')) continue;

    let m: RegExpMatchArray | null;

    // flowchart DIRECTION
    if ((m = line.match(/^flowchart\s+(\w+)/))) {
      result.direction = m[1];
      continue;
    }

    // direction inside subgraph
    if ((m = line.match(/^direction\s+(\w+)/))) {
      const sub = result.subgraphs.find(s => s.id === subgraphStack.at(-1));
      if (sub) sub.direction = m[1];
      continue;
    }

    // subgraph ID["Label"] or subgraph ID[Label] or subgraph ID
    if ((m = line.match(/^subgraph\s+(\w+)(?:\["?(.*?)"?\])?/))) {
      const id = m[1];
      const label = m[2] !== undefined ? m[2] : id;
      subgraphIds.add(id);
      nodeIds.add(id);
      result.subgraphs.push({
        id,
        label,
        classNames: [],
        parentId: subgraphStack.at(-1),
      });
      subgraphStack.push(id);
      continue;
    }

    // end
    if (line === 'end') {
      subgraphStack.pop();
      continue;
    }

    // classDef name styles
    if ((m = line.match(/^classDef\s+(\w+)\s+(.+)/))) {
      result.classDefs.push({ name: m[1], rawStyles: m[2] });
      continue;
    }

    // class assignment: ID:::class
    if ((m = line.match(/^(\w+):::(\w+)$/))) {
      const [, id, cls] = m;
      const node = result.nodes.find(n => n.id === id);
      const sub = result.subgraphs.find(s => s.id === id);
      if (node && !node.classNames.includes(cls)) node.classNames.push(cls);
      if (sub && !sub.classNames.includes(cls)) sub.classNames.push(cls);
      continue;
    }

    // --- Edges (most-specific first) ---

    // bidirectional with label: A <-- label --> B
    if ((m = line.match(/^(\w+)\s+<--\s*(.*?)\s*-->\s*(\w+)/))) {
      ensureNode(m[1]);
      ensureNode(m[3]);
      result.edges.push({
        id: `e${ei++}`,
        source: m[1],
        target: m[3],
        label: m[2] || undefined,
        lineStyle: 'solid',
        arrowStart: true,
        arrowEnd: true,
      });
      continue;
    }

    // dotted with label: A -. label .-> B
    if ((m = line.match(/^(\w+)\s+-\.\s*(.*?)\s*\.->\s*(\w+)/))) {
      ensureNode(m[1]);
      ensureNode(m[3]);
      result.edges.push({
        id: `e${ei++}`,
        source: m[1],
        target: m[3],
        label: m[2] || undefined,
        lineStyle: 'dotted',
        arrowStart: false,
        arrowEnd: true,
      });
      continue;
    }

    // solid with label: A -- label --> B
    if ((m = line.match(/^(\w+)\s+--\s+(.+?)\s+-->\s+(\w+)/))) {
      ensureNode(m[1]);
      ensureNode(m[3]);
      result.edges.push({
        id: `e${ei++}`,
        source: m[1],
        target: m[3],
        label: m[2] || undefined,
        lineStyle: 'solid',
        arrowStart: false,
        arrowEnd: true,
      });
      continue;
    }

    // simple solid: A --> B
    if ((m = line.match(/^(\w+)\s+-->\s+(\w+)/))) {
      ensureNode(m[1]);
      ensureNode(m[2]);
      result.edges.push({
        id: `e${ei++}`,
        source: m[1],
        target: m[2],
        lineStyle: 'solid',
        arrowStart: false,
        arrowEnd: true,
      });
      continue;
    }

    // Bare subgraph reference inside parent (re-parent the child subgraph)
    if ((m = line.match(/^(\w+)$/)) && subgraphIds.has(m[1]) && subgraphStack.length > 0) {
      const sub = result.subgraphs.find(s => s.id === m![1]);
      if (sub && !sub.parentId) sub.parentId = subgraphStack.at(-1);
      continue;
    }

    // Node definition: ID["label"]
    if ((m = line.match(/^(\w+)\["(.*?)"\]/))) {
      if (!subgraphIds.has(m[1])) ensureNode(m[1], m[2]);
      continue;
    }
  }

  return result;
}

export function parseClassDefStyles(rawStyles: string): Record<string, string> {
  const css: Record<string, string> = {};
  // split on commas that are not inside parens (handles rgb() etc)
  const parts = rawStyles.split(/,(?![^(]*\))/);
  let isDashed = false;
  for (const part of parts) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;
    const key = part.slice(0, colonIdx).trim();
    const val = part.slice(colonIdx + 1).trim();
    switch (key) {
      case 'fill': css.backgroundColor = val; break;
      case 'stroke': css.borderColor = val; break;
      case 'stroke-width': css.borderWidth = val; break;
      case 'color': css.color = val; break;
      case 'stroke-dasharray': isDashed = true; break;
    }
  }
  if (isDashed) css.borderStyle = 'dashed';
  return css;
}

export function getStylesForClasses(classNames: string[], classDefs: ClassDef[]): Record<string, string> {
  let combined: Record<string, string> = {};
  for (const name of classNames) {
    const def = classDefs.find(d => d.name === name);
    if (def) combined = { ...combined, ...parseClassDefStyles(def.rawStyles) };
  }
  return combined;
}
