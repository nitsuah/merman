import type { ParsedDiagram, FlowSubgraph, FlowNode, FlowEdge } from './parseMermaid';
import { shapeDelims } from './parseMermaid';

const encodeLabel = (s: string) => s.replace(/"/g, '#quot;');

function nodeDecl(n: FlowNode): string {
  if ((!n.shape || n.shape === 'rect') && n.label === n.id) return n.id;
  const [o, c] = shapeDelims(n.shape);
  return `${n.id}${o}"${encodeLabel(n.label)}"${c}`;
}

export function linkToken(e: Pick<FlowEdge, 'lineStyle' | 'arrowStart' | 'arrowEnd'>): string {
  const start = e.arrowStart ? '<' : '';
  let body: string;
  if (e.lineStyle === 'dotted') body = '-.-';
  else if (e.lineStyle === 'thick') body = e.arrowEnd ? '==' : '===';
  else body = e.arrowEnd ? '--' : '---';
  return `${start}${body}${e.arrowEnd ? '>' : ''}`;
}

export function serializeMermaid(diagram: ParsedDiagram, opts: { layout?: boolean } = {}): string {
  const lines: string[] = [];
  if (diagram.title) lines.push('---', `title: ${diagram.title}`, '---');
  lines.push(`flowchart ${diagram.direction}`);
  if (diagram.legend && Object.keys(diagram.legend).length) {
    lines.push(`    %% legend: ${Object.entries(diagram.legend).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  }

  const renderSubgraph = (sub: FlowSubgraph, depth: number): void => {
    const pad = '    '.repeat(depth);
    const childPad = '    '.repeat(depth + 1);
    lines.push(`${pad}subgraph ${sub.id}["${encodeLabel(sub.label)}"]`);
    if (sub.direction) lines.push(`${childPad}direction ${sub.direction}`);
    for (const cs of diagram.subgraphs.filter(s => s.parentId === sub.id)) renderSubgraph(cs, depth + 1);
    for (const node of diagram.nodes.filter(n => n.parentId === sub.id)) lines.push(`${childPad}${nodeDecl(node)}`);
    lines.push(`${pad}end`);
  };

  for (const sub of diagram.subgraphs.filter(s => !s.parentId)) renderSubgraph(sub, 1);
  for (const node of diagram.nodes.filter(n => !n.parentId)) lines.push(`    ${nodeDecl(node)}`);

  if (diagram.edges.length) lines.push('');
  for (const e of diagram.edges) {
    const lbl = e.label ? `|${encodeLabel(e.label).replace(/\|/g, '/')}|` : '';
    // Mermaid has no "<--" (start-only arrow): write it flipped
    if (e.arrowStart && !e.arrowEnd) lines.push(`    ${e.target} ${linkToken({ ...e, arrowStart: false, arrowEnd: true })}${lbl} ${e.source}`);
    else lines.push(`    ${e.source} ${linkToken(e)}${lbl} ${e.target}`);
  }

  // class assignments, grouped by class
  const byClass = new Map<string, string[]>();
  for (const item of [...diagram.nodes, ...diagram.subgraphs]) {
    for (const cls of item.classNames) {
      if (!byClass.has(cls)) byClass.set(cls, []);
      byClass.get(cls)!.push(item.id);
    }
  }
  if (byClass.size) lines.push('');
  for (const [cls, ids] of byClass) lines.push(`    class ${ids.join(',')} ${cls}`);

  for (const st of diagram.styles ?? []) lines.push(`    style ${st.id} ${st.raw}`);

  if (diagram.classDefs.length) lines.push('');
  for (const cd of diagram.classDefs) lines.push(`    classDef ${cd.name} ${cd.rawStyles}`);

  if (diagram.passthrough?.length) {
    lines.push('');
    for (const p of diagram.passthrough) lines.push(`    ${p}`);
  }

  const L = diagram.layout;
  if (opts.layout !== false && L && (Object.keys(L.n ?? {}).length || Object.keys(L.e ?? {}).length)) {
    lines.push('');
    lines.push(`%% merman:layout ${JSON.stringify(L)}`);
  }
  return lines.join('\n') + '\n';
}
