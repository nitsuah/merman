// Run: npx tsx test-roundtrip.ts [file.mmd ...]
import { readFileSync } from 'fs';
import { parseMermaid, edgeKeys, type ParsedDiagram } from './src/app/utils/parseMermaid';
import { serializeMermaid } from './src/app/utils/serializeMermaid';
import { diagramToFlow } from './src/app/utils/diagramToFlow';
import { retargetLayout } from './src/app/utils/retargetLayout';
import { flowToDiagram, setLinkStyleProp } from './src/app/utils/diagramToFlow';
import { routeEdge, routeOrthogonal, polylineHits, reconnectAnchors, sampleBezier, type Rect } from './src/app/utils/routeEdge';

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
  ['unknown passthrough', 'flowchart LR\n A --z B\n click A "http://x"', d => d.unknown?.length === 1 && d.passthrough?.length === 1 && d.clickHandlers?.[0]?.url === 'http://x'],
  ['--x', 'flowchart LR\n A --x B', d => d.edges[0]?.endHead === 'cross' && d.edges[0].arrowEnd],
  ['--o', 'flowchart LR\n A --o B', d => d.edges[0]?.endHead === 'circle'],
  ['o--o', 'flowchart LR\n A o--o B', d => d.edges[0]?.startHead === 'circle' && d.edges[0].endHead === 'circle'],
  ['x--x', 'flowchart LR\n A x--x B', d => d.edges[0]?.startHead === 'cross' && d.edges[0].endHead === 'cross'],
  ['-.-x', 'flowchart LR\n A -.-x B', d => d.edges[0]?.lineStyle === 'dotted' && d.edges[0].endHead === 'cross'],
  ['---> long', 'flowchart LR\n A ---> B', d => d.edges[0]?.length === 2 && d.edges[0].arrowEnd],
  ['----> long', 'flowchart LR\n A ----> B', d => d.edges[0]?.length === 3],
  ['---- long open', 'flowchart LR\n A ---- B', d => d.edges[0]?.length === 2 && !d.edges[0].arrowEnd],
  ['-..-> long dotted', 'flowchart LR\n A -..-> B', d => d.edges[0]?.length === 2 && d.edges[0].lineStyle === 'dotted'],
  ['===> long thick', 'flowchart LR\n A ===> B', d => d.edges[0]?.length === 2 && d.edges[0].lineStyle === 'thick'],
  ['-- text ---> long', 'flowchart LR\n A -- hi ---> B', d => d.edges[0]?.length === 2 && d.edges[0].label === 'hi'],
  ['-- text --x', 'flowchart LR\n A -- hi --x B', d => d.edges[0]?.endHead === 'cross' && d.edges[0].label === 'hi'],
  ['quoted pipe label', 'flowchart LR\n A -->|"a | b"| B', d => d.edges[0]?.label === 'a | b'],
  ['id ending in x/o', 'flowchart LR\n box --> foo\n foo --- xo', d => d.edges.length === 2 && d.nodes.map(n => n.id).join() === 'box,foo,xo'],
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

// 4. Serialized tokens
const tok = (src: string) => serializeMermaid(parseMermaid(src)).split('\n').find(l => l.includes(' A ') || /^\s+A /.test(l))?.trim();
const tokens: [string, string][] = [
  ['A --x B', 'A --x B'], ['A o--o B', 'A o--o B'], ['A ---> B', 'A ---> B'], ['A ---- B', 'A ---- B'],
  ['A -..-> B', 'A -..-> B'], ['A ===> B', 'A ===> B'], ['A <--> B', 'A <--> B'], ['A -->|"a | b"| B', 'A -->|"a | b"| B'],
];
for (const [src, want] of tokens) {
  const got = serializeMermaid(parseMermaid(`flowchart LR\n ${src}`)).split('\n').map(l => l.trim()).find(l => l.startsWith('A '));
  check(got === want, `token ${src}: got ${got}`);
}
void tok;

// 5. Comments and unknown lines stay where they were
const withComments = `%% file header
flowchart LR
  %% after header
  subgraph G[Group]
    %% top of group
    a
    %% after a
    b
  end
  %% after group end
  a --> b
  %% after edge a-b
  b --> c
  click a "https://example.com"
  weird ~~~ thing ~~~
  classDef hot fill:#f00
  %% after classDef
`;
const cOut = serializeMermaid(parseMermaid(withComments)).split('\n').map(l => l.trim());
const after = (anchor: string, comment: string) => {
  const i = cOut.findIndex(l => l === anchor);
  return i >= 0 && cOut[i + 1] === comment;
};
check(cOut.indexOf('%% file header') < cOut.indexOf('flowchart LR'), 'comment before header stays before header');
check(after('flowchart LR', '%% after header'), 'comment after header');
check(after('subgraph G["Group"]', '%% top of group'), 'comment at top of group');
check(after('a', '%% after a'), 'comment after node a');
check(after('end', '%% after group end'), 'comment after end');
check(after('a --> b', '%% after edge a-b'), 'comment after edge');
check(after('b --> c', 'click a "https://example.com"'), 'click stays after its edge');
check(after('click a "https://example.com"', 'weird ~~~ thing ~~~'), 'unknown line keeps its place');
check(after('classDef hot fill:#f00', '%% after classDef'), 'comment after classDef');
const cTwice = serializeMermaid(parseMermaid(serializeMermaid(parseMermaid(withComments))));
check(cTwice === serializeMermaid(parseMermaid(withComments)), 'comments: stable over two round trips');

// 6. Stable edge keys for manual handles
const hSrc = 'flowchart LR\n A --> B\n B --> C\n%% merman:layout {"n":{},"e":{"B>C#0":["b","t"]}}';
const hd = parseMermaid(hSrc);
const flowA = diagramToFlow(hd).edges.find(e => e.source === 'B');
check(flowA?.sourceHandle === 'b' && flowA?.targetHandle === 't', 'handles found by edge key');
const reordered = parseMermaid('flowchart LR\n X --> Y\n B --> C\n A --> B\n%% merman:layout {"n":{},"e":{"B>C#0":["b","t"]}}');
const flowB = diagramToFlow(reordered).edges.find(e => e.source === 'B');
check(flowB?.sourceHandle === 'b', 'handles survive edge reordering');
check(edgeKeys([{ source: 'a', target: 'b' }, { source: 'a', target: 'b' }]).join() === 'a>b#0,a>b#1', 'edgeKeys numbering');

// 7. Isolated nodes in a group are packed in a grid, not one tall column
const grid = diagramToFlow(parseMermaid('flowchart LR\n subgraph G\n a; b; c; d; e; f; g; h; i\n end'));
const kids = grid.nodes.filter(n => n.parentId === 'G');
const xs = new Set(kids.map(n => n.position.x)), ys = new Set(kids.map(n => n.position.y));
check(xs.size >= 2 && ys.size >= 2 && ys.size < 9, `grid layout for isolated nodes (cols=${xs.size}, rows=${ys.size})`);
const overl = kids.some((a, i) => kids.some((b, j) => i < j && Math.abs(a.position.x - b.position.x) < 110 && Math.abs(a.position.y - b.position.y) < 33));
check(!overl, 'grid layout: no overlaps');

// 8. Direction toggle rotates manual positions instead of discarding them
const lr = parseMermaid('flowchart LR\n A --> B\n%% merman:layout {"n":{"A":[0,0],"B":[400,0]},"e":{"A>B#0":["r","l"]}}');
const tb = retargetLayout(lr, 'TB')!;
check(!!tb && tb.n!.A[1] < tb.n!.B[1] && Math.abs(tb.n!.A[0] - tb.n!.B[0]) < 2, `LR→TB: B below A (${JSON.stringify(tb?.n)})`);
check(tb.e?.['A>B#0']?.join() === 'b,t', `LR→TB rotates handles (${tb.e?.['A>B#0']})`);
const rl = retargetLayout(lr, 'RL')!;
check(rl.n!.A[0] > rl.n!.B[0], 'LR→RL mirrors');
check(retargetLayout(parseMermaid('flowchart LR\n A --> B'), 'TB') === undefined, 'no layout → auto layout');

// 9. Invisible links (~~~) are real edges that round-trip
const inv = roundTrip('invisible links', 'flowchart LR\n A ~~~ B\n B ~~~~ C\n C --> D', { edges: 3 });
check(inv.edges[0].lineStyle === 'invisible' && !inv.edges[0].arrowEnd, '~~~ parsed as invisible edge');
check(inv.edges[1].length === 2, '~~~~ keeps its length');
const invOut = serializeMermaid(inv);
check(invOut.includes('A ~~~ B') && invOut.includes('B ~~~~ C'), `~~~ serialized (${invOut.split('\n').filter(l => l.includes('~')).join(' | ')})`);
check(inv.unknown?.length === 0, '~~~ is not reported as unknown');
check(parseMermaid('flowchart LR\n weird ~~~ thing ~~~').unknown?.length === 1, 'malformed ~~~ line is still unknown');

// 10. linkStyle lines attach to edges, follow them through edits, and round-trip
const ls = roundTrip('linkStyle', 'flowchart LR\n A --> B\n B --> C\n C --> D\n linkStyle 0,2 stroke:#f00,stroke-width:2px\n linkStyle default stroke:#999', { edges: 3 });
check(ls.edges[0].linkStyle === 'stroke:#f00,stroke-width:2px' && ls.edges[2].linkStyle === ls.edges[0].linkStyle && !ls.edges[1].linkStyle, 'linkStyle applied by index');
check(ls.linkStyleDefault === 'stroke:#999', 'linkStyle default kept');
check(!(ls.passthrough ?? []).some(p => p.text.startsWith('linkStyle')), 'linkStyle is modelled, not passthrough');
const lsOut = serializeMermaid(ls);
check(lsOut.includes('linkStyle 0,2 stroke:#f00,stroke-width:2px') && lsOut.includes('linkStyle default stroke:#999'), 'linkStyle serialized');
// delete the first edge through the canvas model: the style moves with its edge (index 2 -> 1)
const lsFlow = diagramToFlow(ls);
const lsAfter = serializeMermaid(flowToDiagram(lsFlow.nodes, lsFlow.edges.slice(1), ls));
check(lsAfter.includes('linkStyle 1 stroke:#f00,stroke-width:2px'), `linkStyle re-indexed after delete (${lsAfter.split('\n').filter(l => l.includes('linkStyle')).join(' | ')})`);
check(lsFlow.edges[0].style?.stroke === '#f00', 'linkStyle colours the canvas edge');
const lsOOR = parseMermaid('flowchart LR\n A --> B\n linkStyle 5 stroke:red');
check(lsOOR.passthrough?.some(p => p.text === 'linkStyle 5 stroke:red') === true, 'out-of-range linkStyle kept verbatim');
check(setLinkStyleProp('stroke:#f00,stroke-width:2px', 'stroke', '#00f') === 'stroke:#00f,stroke-width:2px', 'setLinkStyleProp replaces');
check(setLinkStyleProp('stroke:#f00', 'stroke', undefined) === undefined, 'setLinkStyleProp clears');
// invisible + linkStyle survive flow round trip
const mixed = parseMermaid('flowchart LR\n A ~~~ B\n A --> C\n linkStyle 1 stroke:#0f0');
const mf = diagramToFlow(mixed);
const mOut = serializeMermaid(flowToDiagram(mf.nodes, mf.edges, mixed));
check(mOut.includes('A ~~~ B') && mOut.includes('linkStyle 1 stroke:#0f0'), 'invisible + linkStyle through the canvas model');

// 11. Edge routing
const bezierStart = { x: 100, y: 20 }, bezierEnd = { x: 400, y: 60 };
const bezier = sampleBezier(bezierStart, 'right', bezierEnd, 'left');
check(bezier.length === 33, `Bezier default sample count (${bezier.length})`);
check(bezier[0].x === bezierStart.x && bezier[0].y === bezierStart.y, 'Bezier starts at source');
check(bezier.at(-1)?.x === bezierEnd.x && bezier.at(-1)?.y === bezierEnd.y, 'Bezier ends at target');
check(JSON.stringify(bezier) === JSON.stringify(sampleBezier(bezierStart, 'right', bezierEnd, 'left')), 'Bezier sampling is deterministic');
const boundaryRect: Rect = { id: 'boundary', x: 10, y: 10, w: 20, h: 20 };
check(!polylineHits([{ x: 10, y: 10 }, { x: 10, y: 30 }], [boundaryRect], 0), 'rectangle edge is not inside (strict boundary)');
check(!polylineHits([{ x: 10, y: 10 }, { x: 30, y: 10 }], [boundaryRect], 0), 'rectangle top edge is not inside (strict boundary)');
check(polylineHits([{ x: 9, y: 20 }, { x: 31, y: 20 }], [boundaryRect], 0), 'segment crossing rectangle interior is detected');
const padOnly = [{ x: 9, y: 9 }, { x: 31, y: 9 }]; // 1px above the rect, inside a 2px pad
check(!polylineHits(padOnly, [boundaryRect], 0), 'segment just outside the rectangle misses without padding');
check(polylineHits(padOnly, [boundaryRect], 2), 'padding inflates rectangle for collision checks');
const boxes: Rect[] = [{ id: 'A', x: 0, y: 0, w: 100, h: 40 }, { id: 'B', x: 400, y: 0, w: 100, h: 40 }, { id: 'M', x: 200, y: -20, w: 100, h: 80 }];
const blocked = routeEdge({ x: 100, y: 20 }, 'right', { x: 400, y: 20 }, 'left', boxes, ['A', 'B'], 'smart');
check(blocked.kind === 'orthogonal', 'smart routing detours when a node is in the way');
check(!polylineHits(blocked.points, [boxes[2]], 0), 'routed path avoids the blocking node');
check(blocked.points.slice(1).every((p, i) => p.x === blocked.points[i].x || p.y === blocked.points[i].y), 'routed path is orthogonal');
const clear = routeEdge({ x: 100, y: 20 }, 'right', { x: 400, y: 20 }, 'left', boxes.slice(0, 2), ['A', 'B'], 'smart');
check(clear.kind === 'bezier', 'smart routing keeps the curve when nothing is in the way');
check(routeEdge({ x: 100, y: 20 }, 'right', { x: 400, y: 20 }, 'left', boxes, ['A', 'B'], 'curved').kind === 'bezier', 'curved mode never routes');
check(routeEdge({ x: 100, y: 20 }, 'right', { x: 400, y: 20 }, 'left', boxes.slice(0, 2), ['A', 'B'], 'orthogonal').kind === 'orthogonal', 'orthogonal mode always routes');
const around = routeOrthogonal({ x: 50, y: 40 }, 'bottom', { x: 450, y: 0 }, 'top', boxes);
check(!!around && !polylineHits(around.slice(1, -1), boxes, 0), 'route between bottom and top handles goes around every box');
// short edge: anchors are moved apart so both stay grabbable
const near = reconnectAnchors({ x: 100, y: 20 }, 'right', { x: 120, y: 20 }, 'left', [{ x: 100, y: 20 }, { x: 120, y: 20 }], 14);
check(near.adjusted && Math.hypot(near.source.x - near.target.x, near.source.y - near.target.y) >= 2 * near.r, `short edge anchors do not overlap (${JSON.stringify(near)})`);
const far = reconnectAnchors({ x: 100, y: 20 }, 'right', { x: 300, y: 20 }, 'left', [{ x: 100, y: 20 }, { x: 300, y: 20 }], 14);
check(!far.adjusted && far.source.x === 114 && far.target.x === 286, 'long edge anchors keep React Flow defaults');

for (const f of process.argv.slice(2)) roundTrip(f, readFileSync(f, 'utf8'));

// Passthrough anchoring: unknown statements and comments keep their text, anchor and scope
const kept = [
  'flowchart LR',
  '    %% before nodes',
  '    A["a"]',
  '    %% after node',
  '    click A "http://x" "tip"',
  '    subgraph S["Group"]',
  '        %% inside, before node',
  '        B',
  '        accTitle: inside after node',
  '        C',
  '        B --> C',
  '        %% inside, after edge',
  '    end',
  '    %% before edge',
  '    A --> B',
  '    %% after edge',
  '    unknownStatement foo:::bar ~> baz',
].join('\n');
const anchors = (d: ParsedDiagram) => (d.passthrough ?? []).map(p => `${p.text}|${p.after}|${p.scope ?? ''}`).sort();
const k1 = parseMermaid(kept);
const kOut = serializeMermaid(k1);
const k2 = parseMermaid(kOut);
const expected = [
  '%% before nodes|header|',
  '%% after node|node:A|',
  '%% inside, before node|sg:S|S',
  'accTitle: inside after node|node:B|S',
  '%% inside, after edge|edge:B>C#0|S',
  '%% before edge|end:S|',
  '%% after edge|edge:A>B#0|',
  'unknownStatement foo:::bar ~> baz|edge:A>B#0|',
].sort();
check(JSON.stringify(anchors(k1)) === JSON.stringify(expected), `passthrough: anchors on first parse ${JSON.stringify(anchors(k1))}`);
// Known limit: the serializer writes all edges in one top-level block, so a line anchored to an edge
// declared inside a subgraph follows that edge out: it keeps its anchor but loses its scope.
const afterTrip = expected.map(e => e === '%% inside, after edge|edge:B>C#0|S' ? '%% inside, after edge|edge:B>C#0|' : e).sort();
check(JSON.stringify(anchors(k2)) === JSON.stringify(afterTrip), `passthrough: anchors after round trip ${JSON.stringify(anchors(k2))}`);
check(JSON.stringify(anchors(parseMermaid(serializeMermaid(k2)))) === JSON.stringify(afterTrip), 'passthrough: anchors stay put on a second round trip');
for (const line of expected.map(e => e.split('|')[0])) check(kOut.split('\n').filter(l => l.trim() === line).length === 1, `passthrough: emitted verbatim exactly once: ${line}`);
check(k2.clickHandlers?.length === 1 && k2.clickHandlers[0].tooltip === 'tip', 'click: parsed and kept over a round trip');
check(kOut.split('\n').filter(l => l.trim() === 'click A "http://x" "tip"').length === 1, 'click: emitted exactly once');
const two = parseMermaid('flowchart LR\n A --> B\n click A "http://a"\n click B "http://b"\n');
check(parseMermaid(serializeMermaid(two)).clickHandlers?.length === 2, 'click: consecutive clicks both survive');
check(serializeMermaid({ ...two, edges: [] }).includes('click B "http://b"'), 'click: survives deleting the edge it followed');
const inSub = kOut.slice(kOut.indexOf('subgraph S'), kOut.indexOf('\n    end'));
check(['%% inside, before node', 'accTitle: inside after node'].every(t => inSub.includes(t)), 'passthrough: node and header lines stay inside the subgraph');
check(/B --> C\r?\n {4}%% inside, after edge\r?\n/.test(kOut),'passthrough: an edge-anchored line stays right after its edge');
check(serializeMermaid(k2) === kOut, 'passthrough: serializer is idempotent');

console.log(failures ? `\n${failures} FAILURE(S)` : '\nALL PASSED');
process.exit(failures ? 1 : 0);
