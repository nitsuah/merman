# Journeys

Nightly "AI user" journeys for the editor. Contract: [nitsuah/.github journeys/STANDARD.md](https://github.com/nitsuah/.github/blob/main/journeys/STANDARD.md). Failures become deduplicated `bot:journey` issues; no model is involved.

- `editor.spec.ts`: edit the source and undo; flip direction and switch theme; export SVG and PNG and see an unknown line flagged.
- `merman.ts` opens each diagram from a `#mmd=` share link and blocks outside requests; `journey.ts` is the shared `step()` helper.
- The canvas is asserted by behaviour (nodes appear, source text, downloads), so there are no visual baselines.
- Docs screenshots: with `DOCS_SCREENSHOTS=<dir>` set, steps that name a feature save `<dir>/<feature>.png`.

Run what CI runs, in the pinned image (keep `@playwright/test` in step with the tag):

```sh
docker run --rm -v "$PWD:/w" -w /w -e CI=true mcr.microsoft.com/playwright:v1.65.1-jammy \
  sh -c "npm ci && npm run test:journeys"
```
