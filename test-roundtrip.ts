// Run: npx tsx test-roundtrip.ts [file.mmd ...]
import { readFileSync } from 'fs';
import { parseMermaid, type ParsedDiagram } from './src/app/utils/parseMermaid';
import { serializeMermaid } from './src/app/utils/serializeMermaid';

let failures = 0;
const check = (cond: boolean, msg: string) => { if (!cond) { failures++; console.log('  FAIL', msg); } };

const summarize = (d: ParsedDiagram) => ({
  nodes: d.nodes.map(n => `${n.id}|${n.label}|${n.parentId ?? ''}|${n.shape ?? 'rect'}|${n.classNames.join('+')}`).sort(),
  subs: d.subgraphs.map(s => `${s.id}|${s.label}|${s.parentId ?? ''}|${s.direction ?? ''}`).sort(),
  edges: d.edges.map(e => `${e.source}>${e.target}|${e.label ?? ''}|${e.lineStyle}|${e.arrowStart}|${e.arrowEnd}`),
});

function roundTrip(name: string, src: string, expect?: { nodes?: number; edges?: number; subs?: number }) {
  const a = parseMermaid(src);
  const out1 = serializeMermaid(a);
  const b = parseMermaid(out1);
  const out2 = serializeMermaid(b);
  const sa = summarize(a), sb = summarize(b);
  console.log(`${name}: nodes=${a.nodes.length} edges=${a.edges.length} subgraphs=${a.subgraphs.length} unknown=${a.unknown?.length}`);
  check(JSON.stringify(sa) === JSON.stringify(sb), `${name}: model changed after round trip`);
  check(out1 === out2, `${name}: serializer not idempotent`);
  if (expect?.nodes !== undefined) check(a.nodes.length === expect.nodes, `${name}: expected ${expect.nodes} nodes, got ${a.nodes.length}`);
  if (expect?.edges !== undefined) check(a.edges.length === expect.edges, `${name}: expected ${expect.edges} edges, got ${a.edges.length}`);
  if (expect?.subs !== undefined) check(a.subgraphs.length === expect.subs, `${name}: expected ${expect.subs} subgraphs`);
  return a;
}

// 1. App map: every node, edge, label and membership must survive
const appMap = readFileSync(new URL('./fixtures/app-map.mmd', import.meta.url), 'utf8');
const am = roundTrip('app-map', appMap, { nodes: 17, edges: 6, subs: 6 });
const node = (id: string) => am.nodes.find(n => n.id === id);
const memb: Record<string, string[]> = {
  Netlify: ['nitsuah_io', 'vigil', 'fire', 'games', 'skyview', 'darkmoon', 'kryptos'],
  Render: ['darkmoon_api', 'kryptos_api'], Vercel: ['farm3j'],
  GitHub_Pages: ['motor_pool', 'ats_fill', 'stash'], Home: ['vhs'], Private: ['agent_board', 'router9'],
};
for (const [sg, ids] of Object.entries(memb)) for (const id of ids) check(node(id)?.parentId === sg, `app-map: ${id} should be in ${sg} (got ${node(id)?.parentId})`);
check(node('bb_mcp')?.parentId === undefined, 'app-map: bb_mcp top-level');
check(node('games')?.label === 'games/arcade', 'app-map: games label');
check(node('vhs')?.label === 'vhs (home)', 'app-map: vhs label');
check(am.subgraphs.find(s => s.id === 'GitHub_Pages')?.label === 'GitHub Pages', 'app-map: GitHub Pages title');
const llava = am.edges.find(e => e.source === 'vhs');
check(llava?.label === 'vision LLaVA' && llava.lineStyle === 'solid', 'app-map: vhs edge label');
const r9 = am.edges.find(e => e.source === 'router9');
check(r9?.label === 'vision optional' && r9.lineStyle === 'dotted', 'app-map: 9router dotted labelled edge');

// 2. Default tech stack
const ts = readFileSync(new URL('./fixtures/tech-stack.mmd', import.meta.url), 'utf8');
roundTrip('tech-stack', ts, { nodes: 15, edges: 9, subs: 3 });

// 3. Syntax coverage
const cases: [string, string, (d: ParsedDiagram) => boolean][] = [
  ['graph TD', 'graph TD\n A --> B', d => d.direction === 'TD' && d.edges.length === 1],
  ['-.-> unlabeled', 'flowchart LR\n A -.-> B', d => d.edges[0]?.lineStyle === 'dotted'],
  ['-->|x|', 'flowchart LR\n A -->|x| B', d => d.edges[0]?.label === 'x'],
  ['-- x -->', 'flowchart LR\n A -- x --> B', d => d.edges[0]?.label === 'x'],
  ['-. x .->', 'flowchart LR\n A -. x .-> B', d => d.edges[0]?.label === 'x' && d.edges[0].lineStyle === 'dotted'],
  ['no spaces', 'flowchart LR\n A-->B', d => d.edges.length === 1 && d.nodes.length === 2],
  ['chain', 'flowchart LR\n A --> B --> C', d => d.edges.length === 2],
  ['&', 'flowchart LR\n A & B --> C & D', d => d.edges.length === 4],
  ['==>', 'flowchart LR\n A ==> B', d => d.edges[0]?.lineStyle === 'thick'],
  ['---', 'flowchart LR\n A --- B', d => d.edges[0]?.arrowEnd === false],
  ['<-->', 'flowchart LR\n A <--> B', d => d.edges[0]?.arrowStart && d.edges[0].arrowEnd],
  ['unquoted label', 'flowchart LR\n A[x y]', d => d.nodes[0]?.label === 'x y'],
  ['round', 'flowchart LR\n A(x)', d => d.nodes[0]?.shape === 'round'],
  ['diamond', 'flowchart LR\n A{x}', d => d.nodes[0]?.shape === 'diamond'],
  ['cylinder', 'flowchart LR\n A[(db)]', d => d.nodes[0]?.shape === 'cylinder'],
  ['circle', 'flowchart LR\n A((x))', d => d.nodes[0]?.shape === 'circle'],
  ['stadium', 'flowchart LR\n A([x])', d => d.nodes[0]?.shape === 'stadium'],
  ['inline defs in edge', 'flowchart LR\n A["a"] --> B{"b"}', d => d.nodes[1]?.shape === 'diamond' && d.edges.length === 1],
  [':::cls in edge', 'flowchart LR\n A:::c --> B\n classDef c fill:#f00', d => d.nodes[0]?.classNames[0] === 'c'],
  ['class A,B c', 'flowchart LR\n A\n B\n class A,B c', d => d.nodes.every(n => n.classNames[0] === 'c')],
  ['semicolons', 'flowchart LR\n A; B; A-->B', d => d.nodes.length === 2 && d.edges.length === 1],
  ['hyphen id', 'flowchart LR\n my-node --> B', d => d.nodes[0]?.id === 'my-node'],
  ['style', 'flowchart LR\n A\n style A fill:#f00', d => d.styles?.[0]?.id === 'A'],
  ['unknown passthrough', 'flowchart LR\n A --x B\n click A "http://x"', d => d.unknown?.length === 1 && d.passthrough?.length === 2],
  ['front matter title', '---\ntitle: Hello\n---\nflowchart LR\n A', d => d.title === 'Hello'],
  ['%% title', 'flowchart LR\n %% title: Hi\n A', d => d.title === 'Hi'],
  ['subgraph "Title"', 'flowchart LR\n subgraph "My Group"\n X\n end', d => d.subgraphs[0]?.label === 'My Group' && d.nodes[0]?.parentId === d.subgraphs[0].id],
  ['layout comment', 'flowchart LR\n A\n%% merman:layout {"n":{"A":[1,2]}}', d => d.layout?.n?.A?.[0] === 1],
];
for (const [name, src, ok] of cases) {
  const d = roundTrip(`  case ${name}`, src);
  check(!!ok(d), `case ${name}: assertion`);
  check(!!ok(parseMermaid(serializeMermaid(d))), `case ${name}: assertion after round trip`);
}

for (const f of process.argv.slice(2)) roundTrip(f, readFileSync(f, 'utf8'));

console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
