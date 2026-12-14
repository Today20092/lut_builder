# UI quality checks

The user tests layout and looks on their own devices. Give them the Tailscale URL
of a running dev server, as AGENTS.md describes. Do not take or review screenshots
unless the user asks. For one specific doubt (a click, focus, a console error), use
the `browse` MCP server instead of writing a Playwright script.

## Verification commands

From `frontend/`, install locked dependencies with `pnpm install --frozen-lockfile`
and Chromium with `pnpm exec playwright install chromium` before the first run.

- `pnpm verify:fast` checks formatting and lint for changed files, types and unit
  tests, then samples three Playwright behaviours at 390 light and 1280 dark. To
  replace that sample, pass test titles: `pnpm verify:fast "palette|disclosures"`.
- `pnpm verify:full` runs `scripts/check.sh --full`, UI types, Pages browser
  acceptance and the whole Playwright matrix. It is optional: CI runs the same
  checks, with Playwright at two sizes.

Run one verification command per checkout at a time. Vite allows one dev server per
checkout, so Playwright cannot start while the user's dev server runs.

`pnpm ui:shots` still captures every screen into `frontend/test-results/shots/`.
Run it only when the user asks for screenshots.

## Browser acceptance

`pnpm check:browser` builds in Pages mode to a temporary folder, serves it on a free port and runs `tests/browser-only.mjs` in Chromium. CI runs the same script in Chromium, Firefox and WebKit, so run it before pushing any markup, control or accessible-name change. Set `BROWSERS="chromium firefox"` for more engines.

## Deeper behaviour tests

The Playwright suite in `frontend/tests/ui/` covers geometry, enlarged text, focus,
recovery and accessibility in more states. It cleans only its own
`test-results/playwright/` directory.

```sh
pnpm typecheck:ui
pnpm test:ui:checks --project=390-light --project=1280-dark --grep 'disclosures'
```

It starts its own Vite server on port 4187; set `UI_PORT` when another checkout holds that port. CI runs the command above without `--grep`, at 390 light and 1280 dark. Each test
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
