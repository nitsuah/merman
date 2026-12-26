# Changelog

## [Unreleased]

- Tests: `npm test` now fails when a `describe` block throws while loading (Node 22 reported it but exited 0), and also runs the test files directly under `tests/`.
- Removed an unused helper for opening `click` line URLs, and its test. Nothing called it; `click` lines are parsed and saved as before.

- Refactor: the Mermaid line scanner (shape table, node, group and link readers) now lives in `mermaidScanner.ts`; `parseMermaid.ts` is down to about 335 lines (#83, #85).

- Refactor: split `parseMermaid.ts` into `mermaidTypes.ts` (types) and `mermaidScanner.ts` (line scanner); no behaviour change (#83, #84, #85).

- Editor: orthogonal edges that would share a corridor with an earlier edge are drawn as a bowed curve on their own track, so parallel edges between the same nodes stay distinguishable (#79, #80).

- Refactor: split `VisualEditor.tsx` into components and hooks under `src/app/components/editor/`; no behaviour change.
- `click` lines with a URL are parsed into structured click handlers and keep their place in the file (#73).
- Deps: `@xyflow/react` 13. The visual editor uses the v13 node changeset API and `forceColorMode` (#64, #66).
- CI: centralize PR and weekly full-history Semgrep/Gitleaks scans through the pinned shared security workflow.

- CI: nightly journeys pin moved to nitsuah/.github#472: if the report upload fails, no issues are filed or closed.

- CI: nightly journeys use the shared kit revision that runs tests and issue filing in separate jobs (nitsuah/.github#466).

### Added

- CI: pull requests now run the shared risk guard check (`.github/workflows/risk-guard.yml`) (#46).
- Unit tests for `buildSvg` XML escaping and nested subgraph positions (#38).
- Unit tests for `buildSvg` standalone export bounds and empty-diagram fallback (#38).
- Regression tests for passthrough-line anchoring and serializer idempotence (#35).
- Round-trip checks for `sampleBezier` endpoints and determinism, and `polylineHits` boundary and padding behaviour (#34).
- Unit tests for `retargetLayout` direction changes (#29).
- Unit tests for `diagramToFlow` edge-style parsing, visual defaults, node sizing, and direction helpers (#22).
- Edge routing (`src/app/utils/routeEdge.ts`): curves that would cross another node are routed around node boxes (visibility grid + Dijkstra with a bend penalty, rounded corners); toolbar button / `E` cycles smart, orthogonal and curved, remembered per browser or forced with `#route=`. Exports use the routed paths.
- `~~~` invisible links and `linkStyle` (indexed and `default`) are modelled instead of passed through: drawn, editable (edge menu colours, arrow type), re-indexed on edits, and exported (invisible links are not drawn).
- Unit tests for routeEdge geometry (`tests/unit/route-geometry.test.ts`): `polylineLength`, `simplify`, `pointAt`, `roundedPath`, `sampleBezier`.
- `npm run test:e2e`: the browser checks that used to live outside the repo, plus routing, short-edge, `~~~`/`linkStyle` and real-Mermaid validity checks. Adds `mermaid` as a dev dependency for the validity check.
- README: editor features, shortcuts and render CLI options.

### Fixed

- On very short edges the two reconnect grips overlapped (the target one covered the source one) and the empty label hit-area sat on top of both; the grips now move apart along the line and the label gets out of the way.

- `FEATURES.md` and `ROADMAP.md`, written from the code; `promo/spots.json` (showcase standard) with screenshots in `docs/screenshots/`.
- `.github/workflows/ci.yml` (typecheck, build, single-file build, `npm test` on every PR) and `.github/workflows/journeys.yml` with `tests/journeys/` (edit source and undo, direction and theme, export and unknown-line handling), soaked 15/15 in the pinned Playwright image. Failures file `bot:journey` issues. Adds `@playwright/test` 1.65.1 and `npm run test:journeys`.

### Changed

- `npm run smoke` writes `dist-single/smoke.svg` instead of `/tmp`.
- Upgraded the build toolchain together: Vite 6.4.6 → 8.3.8, TypeScript 5.6 → 7.0.2 and @vitejs/plugin-react 4.7.0 → 6.3.0 (supersedes Dependabot #9, #10, #11; closes #12). Node `^20.19 || >=22.12` is now required.
- Removed the `baseUrl` compiler option (dropped in TypeScript 7; the `@/*` path alias still resolves) and added `src/vite-env.d.ts` for the CSS side-effect imports TypeScript 7 now checks.
- Removed the Figma Make leftovers: the `figma:asset` resolver, the stale `pnpm.overrides` Vite pin and the unfilled `guidelines/Guidelines.md`.
