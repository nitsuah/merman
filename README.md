# merman

Mermaid flowchart ⇄ visual editor (React Flow). Edit the diagram or the source; both stay in sync. Originally from Figma Make: https://www.figma.com/design/OtKGbwZArYjEJ2ZUlXr1kQ/MERMAN

See [FEATURES](./FEATURES.md) for what it does and the [ROADMAP](./ROADMAP.md) for what is next.

```sh
npm i
npm run dev            # dev server
npm run build          # dist/ (Netlify: see netlify.toml)
npm run build:single   # dist-single/index.html, one offline file
npm test               # parser/serializer/layout round-trip tests
npm run typecheck
npm run test:journeys   # nightly user journeys (needs the Playwright image; see tests/journeys)
```

## Render from the command line

Uses merman's own look via headless Chrome (`playwright-core`, no browser download):

```sh
npm run render -- in.mmd out.svg
npm run render -- in.mmd out.png -- --scale 2 --dark
cat in.mmd | npm run render -- - out.svg
```

Chrome is found at common paths, or set `MERMAN_CHROME=/path/to/chrome`.

## Share / embed

Any diagram opens from a URL: `index.html#mmd=<base64url of the source>`. Manual positions are stored in the source as a `%% merman:layout` comment, so the `.mmd` file is the whole document.
