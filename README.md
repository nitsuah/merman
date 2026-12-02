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
npm run test:e2e        # full browser checks (tests/e2e): editing, routing, exports, valid Mermaid
npm run test:journeys   # nightly user journeys (needs the Playwright image; see tests/journeys)
```

`test:e2e` builds the app, serves it with `vite preview` and drives it in Chrome. It uses `MERMAN_CHROME`/`CHROME_PATH` or a system Chrome when one is found, else Playwright's Chromium (`npx playwright install chromium`).

## Using the editor

- **Two views, one document.** The canvas and the Mermaid source (Edit Source) stay in sync; positions are saved in the source as a `%% merman:layout` comment.
- **Connect** by dragging from a node's edge (it snaps to the nearest of four handles); **reconnect** by dragging either end of a selected edge. On very short edges the two end grips are moved apart along the line so both can still be grabbed.
- **Edge routing.** Edges are curves; when a curve would cross another node it is routed around the boxes with right angles instead. The toolbar route button (or `E`) cycles *smart* → *orthogonal* (always routed) → *curved* (never routed); the choice is remembered per browser and can be forced with `#route=orthogonal` in the URL. Routing never changes the source or saved handles.
- **Arrow types**: `-->`, `-.->`, `==>`, `---`, `<-->`, `--x`, `--o` and `~~~` (invisible link: laid out like a link, drawn faintly in the editor, not exported). Right-click an edge to pick one or a **colour**, written back as `linkStyle N stroke:...`. `linkStyle` lines (including `linkStyle default`) are read, drawn and re-numbered when edges are added or deleted.
- **Unknown lines** (anything merman can't model, e.g. `click`) are kept verbatim in place and listed under "N lines not understood".

| Shortcut | Action |
| --- | --- |
| Drag from a node edge | Connect (snaps to the nearest handle) |
| Drag an edge end | Reconnect |
| Double-click a node / edge label | Edit the label (`\n` = line break) |
| `R` / `T` | Reverse / cycle arrow type of the selected edge(s) |
| `E` | Cycle edge routing (smart, orthogonal, curved) |
| `G` / `F` | Snap to grid / fit view |
| `Del`, `Backspace` | Delete the selection |
| Shift + drag, Ctrl/⌘ + click, Ctrl/⌘ + A | Box-select, add to selection, select all |
| Ctrl/⌘ + C / V | Copy / paste |
| Ctrl/⌘ + Z, Ctrl/⌘ + Shift + Z or Ctrl + Y | Undo, redo |
| `?` | Shortcut help |
| Right-click | Context menu (shape, style, arrow type, colour, auto-route handles) |

## Render from the command line

Uses merman's own look via headless Chrome (`playwright-core`, no browser download):

```sh
npm run render -- in.mmd out.svg
npm run render -- in.mmd out.png -- --scale 2 --dark
cat in.mmd | npm run render -- - out.svg
npm run render -- in.mmd out.svg --route orthogonal
```

Chrome is found at common paths, or set `MERMAN_CHROME=/path/to/chrome`. Options: `--dark`, `--scale N` (PNG), `--chrome PATH`, `--html FILE` (defaults to `dist-single/index.html`, built on demand), `--timeout MS`. Unknown lines are reported on stderr and kept out of the drawing; edges are routed the same way as in the editor (smart mode).

## Share / embed

Any diagram opens from a URL: `index.html#mmd=<base64url of the source>`. Manual positions are stored in the source as a `%% merman:layout` comment, so the `.mmd` file is the whole document.
