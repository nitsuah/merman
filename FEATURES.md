# Features

> 🧭 [merman](./README.md) · **Features** · [Roadmap](./ROADMAP.md) · [Tasks](./TASKS.md) · [Changelog](./CHANGELOG.md) <!-- nav -->

What merman does today. Every line below is in the code (`src/app/`, `scripts/`) and, where noted, exercised by a test or a nightly journey.

## Visual editor

- **Edit a Mermaid flowchart on a canvas** (React Flow). Drag from a node edge to connect, drag an edge end to reconnect, double-click a node or edge label to edit it, shift-drag to box-select, copy/paste, align bar, snap to grid, minimap, fit view. `?` opens the shortcut list (`VisualEditor.tsx`).
- **Right-click menus** for nodes, edges and the pane: edit label, clone, disconnect, delete, node shape, node style, reverse an edge, arrow type, edge colour, auto-route handles, add node or section, paste, select all, fit view.
- **Sections (subgraphs)** that nest, can carry their own direction, and take their children with them when moved or deleted.
- **14 node shapes**: rectangle, rounded, stadium, subroutine, cylinder, circle, double circle, diamond, hexagon, asymmetric, two parallelograms and two trapezoids.
- **8 arrow types**: `-->`, `-.->`, `==>`, `---`, `<-->`, `--x`, `--o` and `~~~` (invisible link) (R reverses, T cycles).
- **Edge routing**: curves that would cross a node are routed around node boxes with rounded right angles; `E` / the route button cycles smart, orthogonal and curved (`routeEdge.ts`). Manual handles and saved positions are untouched.
- **Edge colours** from the edge menu, stored as `linkStyle`; `linkStyle` (and `linkStyle default`) from the source are drawn and re-indexed as edges change.
- **Short edges** keep both reconnect grips usable (they move apart along the line, and the label lifts off it).
- **Styles from the source**: `classDef`/`class`/`style` are read and drawn, and a `%% legend:` comment names the styles in the header and the style picker.
- **Undo and redo** (200 steps; typing in the source panel collapses into one step) with the usual shortcuts.
- **Direction** switch (LR, TB, RL, BT) that re-lays out and rotates saved positions; **Auto layout** discards manual positions (dagre).
- **Light and dark themes**, remembered in the browser.

## Source stays in sync

- **Edit Source** opens the Mermaid text next to the canvas; it applies after a pause or with Apply now, and Reset to default restores the sample.
- **Nothing is silently dropped.** Comments, `click` and statements merman can't model are kept verbatim in their original place; the header shows "N lines not understood" and lists them. Parse, serialize and parse again is stable (`npm test`).
- **Positions live in the source** as a `%% merman:layout` comment, so the `.mmd` file is the whole document.
- The diagram is saved in the browser (`localStorage`) between visits.

## Share and export

- **Share link**: `index.html#mmd=<base64url of the source>` opens that diagram; viewing a link does not overwrite the saved diagram.
- **Download** the source as `.mmd`, or export the whole diagram as **SVG** or **PNG** (2x).
- **Offline build**: `npm run build:single` makes one self-contained `dist-single/index.html`.
- **Headless render**: `npm run render -- in.mmd out.svg|png [--dark] [--scale N]` uses the same look through headless Chrome (`playwright-core`; set `MERMAN_CHROME` to choose the browser).

## Quality

- `npm test` (`test-roundtrip.ts`): parser, serializer, layout and comment-placement checks on the two fixtures in `fixtures/` and inline cases.
- `npm run test:e2e` (`tests/e2e/`, `playwright.e2e.config.ts`): editing, layout persistence, reconnect, routing, short edges, `~~~`/`linkStyle`, exports, no outside requests or console errors, and that serialized output parses and renders with the real `mermaid` library.
- Nightly journeys (`tests/journeys/`, `.github/workflows/journeys.yml`): edit-and-undo, direction and theme, and export with unknown-line handling. Failures file `bot:journey` issues.
- A gitleaks scan runs on every push and pull request.
