# Changelog

## [Unreleased]

### Changed

- Upgraded the build toolchain together: Vite 6.4.6 → 8.3.8, TypeScript 5.6 → 7.0.2 and @vitejs/plugin-react 4.7.0 → 6.3.0 (supersedes Dependabot #9, #10, #11; closes #12). Node `^20.19 || >=22.12` is now required.
- Removed the `baseUrl` compiler option (dropped in TypeScript 7; the `@/*` path alias still resolves) and added `src/vite-env.d.ts` for the CSS side-effect imports TypeScript 7 now checks.
