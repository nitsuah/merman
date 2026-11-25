# Roadmap

> 🧭 [merman](./README.md) · [Features](./FEATURES.md) · **Roadmap** · [Tasks](./TASKS.md) · [Changelog](./CHANGELOG.md) <!-- nav -->

Where merman goes next. Items link to [TASKS.md](./TASKS.md) when they are tracked work; this file does not repeat what [FEATURES.md](./FEATURES.md) already says is done.

## Now: keep it trustworthy

- **CI on every PR.** Typecheck, build and `npm test` run in `.github/workflows/ci.yml`; until now only the secret scan and the nightly journeys ran in CI.
- **Tidy the Figma Make leftovers.** `guidelines/Guidelines.md` is the unfilled Make template, `vite.config.ts` still carries the `figma:asset` resolver and a Make-specific comment, and `package.json` keeps a `pnpm.overrides` pin for Vite 6.4.6 while the project builds on Vite 8.3.8 (the lockfile is npm's).
- **Portable smoke test.** `npm run smoke` writes to `/tmp` and needs Chrome, so it is not run anywhere; make it write under the repo and run it in the journeys image.

## Next: more of Mermaid

- Flowchart syntax merman keeps but cannot draw (`linkStyle`, `click`, `accTitle`/`accDescr`) gets first-class editing, starting with `linkStyle` colours and `click` links.
- Richer node and edge labels than plain text (Mermaid markdown strings).
- A public hosted build so share links work without a local server. `netlify.toml` already builds `dist/`; no site is created yet.

## Later: beyond flowcharts

- Other Mermaid diagram types (sequence, state, class). Today anything that is not a `flowchart`/`graph` is not edited.
- Keyboard-only editing of the canvas (move, connect, reorder) for accessibility.
