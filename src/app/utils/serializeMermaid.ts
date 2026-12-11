import type { ParsedDiagram, FlowSubgraph, FlowNode, FlowEdge, PassLine, ClickHandler } from './parseMermaid';
import { shapeDelims, edgeKeys } from './parseMermaid';

const encodeLabel = (s: string) => s.replace(/"/g, '#quot;');

function nodeDecl(n: FlowNode): string {
  if ((!n.shape || n.shape === 'rect') && n.label === n.id) return n.id;
  const [o, c] = shapeDelims(n.shape);
  return `${n.id}${o}"${encodeLabel(n.label)}"${c}`;
}

const HEAD_CH = { arrow: '>', cross: 'x', circle: 'o' } as const;

/** Mermaid link token for an edge: `-->`, `--->`, `-.->`, `==>`, `---`, `<-->`, `--x`, `o--o`, ... */
export function linkToken(e: Pick<FlowEdge, 'lineStyle' | 'arrowStart' | 'arrowEnd' | 'startHead' | 'endHead' | 'length'>): string {
  const n = Math.max(1, e.length ?? 1);
  if (e.lineStyle === 'invisible') return '~'.repeat(n + 2);
  const start = e.arrowStart ? (e.startHead && e.startHead !== 'arrow' ? HEAD_CH[e.startHead] : '<') : '';
  const end = e.arrowEnd ? HEAD_CH[e.endHead ?? 'arrow'] : '';
  let body: string;
  if (e.lineStyle === 'dotted') body = `-${'.'.repeat(n)}-`;
  else if (e.lineStyle === 'thick') body = '='.repeat(end ? n + 1 : n + 2);
  else body = '-'.repeat(end ? n + 1 : n + 2);
  return `${start}${body}${end}`;
}

function edgeLabel(lbl?: string): string {
  if (!lbl) return '';
  const enc = encodeLabel(lbl);
  return /[|]/.test(lbl) ? `|"${enc}"|` : `|${enc}|`;
}

export function serializeMermaid(diagram: ParsedDiagram, opts: { layout?: boolean } = {}): string {
  const lines: string[] = [];
  const keys = edgeKeys(diagram.edges);

  // ── where each kept line goes ──────────────────────────────────────────
  const usedClasses = new Set([...diagram.nodes, ...diagram.subgraphs].flatMap(x => x.classNames));
  const present = new Set<string>(['start', 'header']);
  for (const s of diagram.subgraphs) {
    present.add(`sg:${s.id}`); present.add(`end:${s.id}`);
    if (s.direction) present.add(`dir:${s.id}`);
  }
  for (const n of diagram.nodes) present.add(`node:${n.id}`);
  for (const k of keys) present.add(`edge:${k}`);
  for (const c of usedClasses) present.add(`class:${c}`);
  for (const st of diagram.styles ?? []) present.add(`style:${st.id}`);
  for (const cd of diagram.classDefs) present.add(`classDef:${cd.name}`);

  const subIds = new Set(diagram.subgraphs.map(s => s.id));
  const byAnchor = new Map<string, PassLine[]>();
  const orphansByScope = new Map<string, PassLine[]>();
  // Build map of click handlers by their source anchor for emission at original position
  const clicksByAnchor = new Map<string, ClickHandler[]>();
  for (const ch of diagram.clickHandlers ?? []) {
    if (ch.ownAnchor) present.add(ch.ownAnchor);
    const anchor = ch.sourceAnchor ?? '';
    if (!clicksByAnchor.has(anchor)) clicksByAnchor.set(anchor, []);
    clicksByAnchor.get(anchor)!.push(ch);
  }
  for (const p of diagram.passthrough ?? []) {
    if (present.has(p.after)) {
      if (!byAnchor.has(p.after)) byAnchor.set(p.after, []);
      byAnchor.get(p.after)!.push(p);
    } else {
      const scope = p.scope && subIds.has(p.scope) ? p.scope : '';
      if (!orphansByScope.has(scope)) orphansByScope.set(scope, []);
      orphansByScope.get(scope)!.push(p);
    }
  }
  const emittedClicks = new Set<ClickHandler>();
  const emitClick = (ch: ClickHandler, pad: string) => {
    if (emittedClicks.has(ch)) return;
    emittedClicks.add(ch);
    const tooltip = ch.tooltip ? ` "${encodeLabel(ch.tooltip)}"` : '';
    lines.push(`${pad}click ${ch.targetId} "${encodeLabel(ch.url)}"${tooltip}`);
    // Passthrough lines and further clicks that followed this one
    if (ch.ownAnchor) emit(ch.ownAnchor, pad);
  };
  const emit = (anchor: string, pad: string) => {
    for (const p of byAnchor.get(anchor) ?? []) lines.push(`${pad}${p.text}`);
    for (const ch of clicksByAnchor.get(anchor) ?? []) emitClick(ch, pad);
  };

  // ── front matter, header ───────────────────────────────────────────────
  if (diagram.title) lines.push('---', `title: ${diagram.title}`, '---');
  emit('start', '');
  lines.push(`flowchart ${diagram.direction}`);
  if (diagram.legend && Object.keys(diagram.legend).length) {
    lines.push(`    %% legend: ${Object.entries(diagram.legend).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  }
  emit('header', '    ');

  const renderNode = (node: FlowNode, pad: string) => {
    lines.push(`${pad}${nodeDecl(node)}`);
    emit(`node:${node.id}`, pad);
  };
  const renderSubgraph = (sub: FlowSubgraph, depth: number): void => {
    const pad = '    '.repeat(depth);
    const childPad = '    '.repeat(depth + 1);
    lines.push(`${pad}subgraph ${sub.id}["${encodeLabel(sub.label)}"]`);
    emit(`sg:${sub.id}`, childPad);
    if (sub.direction) { lines.push(`${childPad}direction ${sub.direction}`); emit(`dir:${sub.id}`, childPad); }
    for (const cs of diagram.subgraphs.filter(s => s.parentId === sub.id)) renderSubgraph(cs, depth + 1);
    for (const node of diagram.nodes.filter(n => n.parentId === sub.id)) renderNode(node, childPad);
    for (const p of orphansByScope.get(sub.id) ?? []) lines.push(`${childPad}${p.text}`);
    lines.push(`${pad}end`);
    emit(`end:${sub.id}`, pad);
  };

  for (const sub of diagram.subgraphs.filter(s => !s.parentId)) renderSubgraph(sub, 1);
  for (const node of diagram.nodes.filter(n => !n.parentId)) renderNode(node, '    ');

  if (diagram.edges.length) lines.push('');
  diagram.edges.forEach((e, i) => {
    const lbl = e.lineStyle === 'invisible' ? '' : edgeLabel(e.label);
    // Mermaid has no start-only arrow: write it flipped
    if (e.arrowStart && !e.arrowEnd) {
      lines.push(`    ${e.target} ${linkToken({ ...e, arrowStart: false, arrowEnd: true, endHead: e.startHead, startHead: undefined })}${lbl} ${e.source}`);
    } else {
      lines.push(`    ${e.source} ${linkToken(e)}${lbl} ${e.target}`);
    }
    emit(`edge:${keys[i]}`, '    ');
  });

  // linkStyle: group edges that share a style; indices are positions in the list above
  const linkStyleLines: string[] = [];
  if (diagram.linkStyleDefault) linkStyleLines.push(`    linkStyle default ${diagram.linkStyleDefault}`);
  const byStyle = new Map<string, number[]>();
  diagram.edges.forEach((e, i) => {
    if (!e.linkStyle) return;
    if (!byStyle.has(e.linkStyle)) byStyle.set(e.linkStyle, []);
    byStyle.get(e.linkStyle)!.push(i);
  });
  for (const [raw, idx] of byStyle) linkStyleLines.push(`    linkStyle ${idx.join(',')} ${raw}`);
  if (linkStyleLines.length) lines.push('', ...linkStyleLines);

  const byClass = new Map<string, string[]>();
  for (const item of [...diagram.nodes, ...diagram.subgraphs]) {
    for (const cls of item.classNames) {
      if (!byClass.has(cls)) byClass.set(cls, []);
      byClass.get(cls)!.push(item.id);
    }
  }
  if (byClass.size) lines.push('');
  for (const [cls, ids] of byClass) { lines.push(`    class ${ids.join(',')} ${cls}`); emit(`class:${cls}`, '    '); }

  for (const st of diagram.styles ?? []) { lines.push(`    style ${st.id} ${st.raw}`); emit(`style:${st.id}`, '    '); }

  if (diagram.classDefs.length) lines.push('');
  for (const cd of diagram.classDefs) { lines.push(`    classDef ${cd.name} ${cd.rawStyles}`); emit(`classDef:${cd.name}`, '    '); }

  // A click with no anchor, or whose anchor was edited away, must not be lost
  for (const ch of diagram.clickHandlers ?? []) emitClick(ch, '    ');

  const orphans = orphansByScope.get('') ?? [];
  if (orphans.length) {
    lines.push('');
    for (const p of orphans) lines.push(`    ${p.text}`);
  }

  const L = diagram.layout;
  if (opts.layout !== false && L && (Object.keys(L.n ?? {}).length || Object.keys(L.e ?? {}).length)) {
    lines.push('');
    lines.push(`%% merman:layout ${JSON.stringify(L)}`);
  }
  return lines.join('\n') + '\n';
}
