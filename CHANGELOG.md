# Changelog

## [Unreleased]

### Added

- `FEATURES.md` and `ROADMAP.md`, written from the code; `promo/spots.json` (showcase standard) with screenshots in `docs/screenshots/`.
- `.github/workflows/ci.yml` (typecheck, build, single-file build, `npm test` on every PR) and `.github/workflows/journeys.yml` with `tests/journeys/` (edit source and undo, direction and theme, export and unknown-line handling), soaked 15/15 in the pinned Playwright image. Failures file `bot:journey` issues. Adds `@playwright/test` 1.65.1 and `npm run test:journeys`.

### Changed

- Upgraded the build toolchain together: Vite 6.4.6 → 8.3.8, TypeScript 5.6 → 7.0.2 and @vitejs/plugin-react 4.7.0 → 6.3.0 (supersedes Dependabot #9, #10, #11; closes #12). Node `^20.19 || >=22.12` is now required.
- Removed the `baseUrl` compiler option (dropped in TypeScript 7; the `@/*` path alias still resolves) and added `src/vite-env.d.ts` for the CSS side-effect imports TypeScript 7 now checks.
- Removed the Figma Make leftovers: the `figma:asset` resolver, the stale `pnpm.overrides` Vite pin and the unfilled `guidelines/Guidelines.md`.
