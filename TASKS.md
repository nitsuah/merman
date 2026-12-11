# Tasks

## Todo

- [x] Tidy the Figma Make leftovers: fill in or delete `guidelines/Guidelines.md`, drop the `figma:asset` resolver and the Make comment from `vite.config.ts`, and remove the stale `pnpm.overrides` Vite 6.4.6 pin from `package.json` (the project builds on Vite 8.3.8).
  - Priority: P3
- [ ] Make `npm run smoke` portable (it writes `dist-single/smoke.svg` and needs Chrome) and run it in the journeys image.
  - Priority: P3
- [ ] First-class editing for `click` lines (kept verbatim today). `linkStyle` and `~~~` are done (v4).
  - Priority: P3
- [ ] Run `npm run test:e2e` in CI (a job in the Playwright image, like journeys.yml). Needs a token with the `workflow` scope to push.
  - Priority: P3
- [ ] Publish a hosted build (`netlify.toml` is ready; no site is created yet).
  - Priority: P3
- [x] Stop routed edges from sharing the same corridor when they would overlap (#79, #80).
  - Priority: P3
- [ ] Make reconnect grips on very short edges large enough to grab easily (they no longer overlap, but they are still small).
  - Priority: P3
- [ ] Let the editor set the colour of `--x` / `--o` arrowheads (not only the stroke).
  - Priority: P3
- [ ] Add a CLI flag to `npm run render` to pick the edge routing mode (around nodes / always right-angled / curves).
  - Priority: P3

## Done

- [x] v4: edge routing around nodes, short-edge reconnect grips, `~~~` and `linkStyle` editing, `npm run test:e2e`, README usage section.

- [x] Consolidate the Vite 8, TypeScript 7 and plugin-react 6 major upgrades (#12). Validated in `node:22` Docker: `npm ci`, `npm run typecheck`, `npm run build`, `npm run build:single`, `npm test`. `npm run smoke` needs Chrome, which the image lacks, so it was not run.
- [x] Standards: ROADMAP.md, FEATURES.md, `promo/spots.json`, nightly journeys workflow and a CI workflow (typecheck, build, test).
  - Done 2026-11-25.
