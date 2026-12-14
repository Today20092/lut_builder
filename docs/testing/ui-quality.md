# UI quality checks

Use this workflow when changing layout, styling or controls. The regular frontend
checks in AGENTS.md still apply. Rendered screens are the evidence: unit tests and
a clean source-code critique do not establish visual quality. No CI job runs these
checks, so a UI change is only reviewed if someone runs them.

While building, use the `browse` MCP server, when available, for one-off questions:
hover, drag, focus, a single state or console errors. Use it instead of writing a
throwaway Playwright script. `pnpm ui:shots` remains the completion check, and its
full-page captures are intended.

## Verification commands

From `frontend/`, install locked dependencies with `pnpm install --frozen-lockfile`
and Chromium with `pnpm exec playwright install chromium` before the first run.

- During edits, run `pnpm verify:fast`. It formats in check mode and lints changed
  files against HEAD (including untracked files), falling back to full checks
  when there are no matching files. It runs incremental TypeScript, strict and
  UI types, changed unit test files (all if none changed), and screenshots with
  axe and overflow checks for Presets and Edit at 390 light and 1280 dark.
  Playwright samples the inspector, settings and reference photos on those two
  projects. To replace that sample with affected test titles, use
  `pnpm verify:fast "palette|disclosures"`. A filter matching nothing fails.
- Before handing off UI changes, run `pnpm verify:full`. This runs
  `scripts/check.sh --full` (including Python checks, frontend formatting,
  lint, types, unit tests and the normal bundled build), UI types, Pages browser acceptance,
  all screenshots and the entire Playwright matrix. Review the changed screens
  in `test-results/shots/`. Fast captures live in `test-results/quick-shots/`.
  The two build modes have different base paths and must stay separate.

Fast mode runs up to three stages concurrently. Full mode runs two, with at most
three screenshot contexts and three Playwright workers. Failures leave the command red while independent
checks finish. Each stage reports elapsed seconds and remaining work.
`test-results/verify-fast.json` and `test-results/verify-full.json` record progress
and the last summary. Run one verification command per checkout at a time.
Use `UI_PORT` for a different Playwright server port if 4187 is busy.

## Standalone screenshot review

From `frontend/`, the screenshot command starts and closes its own server:

```sh
pnpm ui:shots
```

It screenshots every screen at 320, 390, 768 and
1280px in both themes into `frontend/test-results/shots/`, runs axe and an overflow
check on each, and exercises radio selection and the enlarged-preview dialog. Set
`UI_URL` for another server and `UI_WIDTHS` for other widths.

Done: the command reports no problems, and you have looked at the screenshots for
every changed component. Check alignment, balanced spacing, wrapping, contrast,
overflow, and whether the selected control is obvious. Full-page captures show
fixed navigation mid-page; that is a capture artifact.

## Browser acceptance

`pnpm check:browser` builds in Pages mode to a temporary folder, serves it on a free port and runs `tests/browser-only.mjs` in Chromium. CI runs the same script in Chromium, Firefox and WebKit, so run it before pushing any markup, control or accessible-name change. Set `BROWSERS="chromium firefox"` for more engines.

## Deeper behaviour tests

The Playwright suite in `frontend/tests/ui/` covers geometry, enlarged text, focus,
recovery and accessibility in more states. It cleans only its own
`test-results/playwright/` directory, so screenshot review can run alongside it.

```sh
pnpm typecheck:ui
pnpm test:ui:checks --project=390-light --project=1280-light --grep 'disclosures'
```

It starts its own Vite server on port 4187; set `UI_PORT` when another checkout holds that port. CI does not run it, so run it after changing markup the specs query by role or name: they went stale unnoticed once before. Each test
gets a fresh browser context. The matrix lives in
[playwright.config.ts](../../frontend/playwright.config.ts). Open
`pnpm test:ui:report` after failures. When changing the UI, extend the relevant test
when the expectation is measurable, and fix violations rather than disabling rules.

Emulation supplements real-phone scrolling, keyboard and screen-reader checks;
report those separately when not performed. Cross-browser and media checks are in
[integration.md](integration.md).

## Assessed accessibility exception

The scan includes WCAG 2.2 AA. Dense exposure-graph handles can overlap because
their positions encode exposure. Their `target-size` findings use the
[WCAG 2.5.8 Equivalent exception](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html):
the same page provides numeric position and total-width controls of at least
24×24 CSS pixels. The gradient's add-on-bar target uses the same exception while its
full-size **Add color** button is available. Fill separators closer than 24 pixels
rely on the equivalent numeric boundary fields and color-picker buttons. All other
findings remain failures. Reassess this exception if graph operations or their
equivalent controls change.
