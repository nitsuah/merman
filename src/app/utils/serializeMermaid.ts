import type { ParsedDiagram, FlowSubgraph } from './parseMermaid';

export function serializeMermaid(diagram: ParsedDiagram): string {
  const lines: string[] = [`flowchart ${diagram.direction}`];

  const renderSubgraph = (sub: FlowSubgraph, depth: number): void => {
    const pad = '    '.repeat(depth);
    const childPad = '    '.repeat(depth + 1);

    lines.push(`${pad}subgraph ${sub.id}["${sub.label}"]`);
    if (sub.direction) lines.push(`${childPad}direction ${sub.direction}`);

    // nested subgraphs
    const childSubs = diagram.subgraphs.filter(s => s.parentId === sub.id);
    for (const cs of childSubs) renderSubgraph(cs, depth + 1);

    // child nodes
    const childNodes = diagram.nodes.filter(n => n.parentId === sub.id);
    for (const node of childNodes) {
      lines.push(`${childPad}${node.id}["${node.label}"]`);
    }

    lines.push(`${pad}end`);
  };

  // top-level subgraphs
  const topSubs = diagram.subgraphs.filter(s => !s.parentId);
  for (const sub of topSubs) renderSubgraph(sub, 1);

  // top-level nodes
  const topNodes = diagram.nodes.filter(n => !n.parentId);
  for (const node of topNodes) {
    lines.push(`    ${node.id}["${node.label}"]`);
  }

  lines.push('');

  // edges
  for (const edge of diagram.edges) {
    const { source: src, target: tgt, label: lbl, lineStyle, arrowStart, arrowEnd } = edge;
    if (lineStyle === 'dotted') {
      lines.push(lbl ? `    ${src} -. ${lbl} .-> ${tgt}` : `    ${src} -.-> ${tgt}`);
    } else if (arrowStart && arrowEnd) {
      lines.push(lbl ? `    ${src} <-- ${lbl} --> ${tgt}` : `    ${src} <--> ${tgt}`);
    } else {
      lines.push(lbl ? `    ${src} -- ${lbl} --> ${tgt}` : `    ${src} --> ${tgt}`);
    }
  }

  lines.push('');

  // class assignments
  for (const item of [...diagram.nodes, ...diagram.subgraphs]) {
    for (const cls of item.classNames) {
      lines.push(`     ${item.id}:::${cls}`);
    }
  }

  lines.push('');

  // classDefs
  for (const cd of diagram.classDefs) {
    lines.push(`    classDef ${cd.name} ${cd.rawStyles}`);
  }

  return lines.join('\n');
}
