// What merman writes must still be valid Mermaid: parse + render each sample
// with the real mermaid library in the browser (no server needed).
import { test, expect, fixture } from './fixtures';
import { fileURLToPath } from 'node:url';
import { parseMermaid } from '../../src/app/utils/parseMermaid';
import { serializeMermaid } from '../../src/app/utils/serializeMermaid';

const samples: Record<string, string> = {
  'tech-stack': fixture('tech-stack.mmd'),
  'app-map': fixture('app-map.mmd'),
  'shapes+links': '---\ntitle: T\n---\ngraph TD\n A(round) --> B{dec} & C[(db)]\n C -.-> D((circle)) ==> E([stadium])\n E --- F{{hex}}\n F <--> G[[sub]]\n G -- text --> H>asym]\n A:::c\n class B,C c\n classDef c fill:#f00\n style A stroke:#00f\n linkStyle 0 stroke:red\n%% merman:layout {"n":{"A":[1,2]}}',
  'links': 'flowchart LR\n  %% c1\n  A --x B\n  B --o C\n  C ---> D\n  D x--x E\n  E o--o F\n  F -->|"a | b"| G\n  G -. txt .-> H\n  H == big ==> I\n  I ----> J\n  subgraph S[Grp]\n    %% inside\n    K\n    L\n  end\n  J ~~~ K\n',
  'invisible+linkStyle': 'flowchart TB\n  A ~~~ B\n  B ~~~~ C\n  A --> C\n  C -.-> D\n  linkStyle 2,3 stroke:#3b82f6,stroke-width:2px\n  linkStyle default stroke:#999\n',
};

test('serialized output parses and renders with mermaid', async ({ page }) => {
  await page.setContent('<html><body></body></html>');
  await page.addScriptTag({ path: fileURLToPath(new URL('../../node_modules/mermaid/dist/mermaid.min.js', import.meta.url)) });
  for (const [name, src] of Object.entries(samples)) {
    const d = parseMermaid(src);
    const out = serializeMermaid({ ...d, layout: d.layout ?? { n: { X: [1, 2] } } });
    const res = await page.evaluate(async (txt) => {
      const m = (window as unknown as { mermaid: { initialize: (o: object) => void; parse: (t: string) => Promise<unknown>; render: (id: string, t: string) => Promise<{ svg: string }> } }).mermaid;
      try {
        m.initialize({ startOnLoad: false });
        await m.parse(txt);
        const { svg } = await m.render('m' + Math.random().toString(36).slice(2), txt);
        return svg.length > 500 ? 'ok' : 'tiny svg';
      } catch (e) { return 'ERR ' + String((e as Error).message ?? e).slice(0, 300); }
    }, out);
    expect(res, `${name}\n${out}`).toBe('ok');
  }
});
