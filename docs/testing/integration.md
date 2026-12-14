# Local workspace checks

How to start the local workspace and check it end to end. The first acceptance
report, with its story-by-story evidence, is
[archived](archive/integration-2026-09-07.md).

## Start the workspace

From the repository root:

```sh
uv sync --locked
uv run lut-builder workspace
```

This opens `http://127.0.0.1:8765/`. Enter or Ctrl+C stops it. If the port is taken,
the command exits with a message instead of choosing another port: named palettes
live in the browser's storage for that exact address, so a different port would hide
them. Applied colors are also kept in exported setup JSON.

## Connected browser check

```sh
node frontend/tests/workbench-browser.mjs
```

It needs Chromium (`pnpm exec playwright install chromium` in `frontend/`) and tests
the committed static build, so run `pnpm build` first after frontend changes. CI does
not run it.

It starts the real Python server on a free port, edits a band, generates and downloads
LUTs through Python, and stops the server. When FFmpeg is installed it also verifies a
16-bit PNG still and compares the checked cube with its recorded SHA-256.

## Not covered

No automated check drives connected video selection or a keyboard-only pass through the
whole workflow. Check those by hand when a change touches them. Supported formats and
limits are in [still verification](../still-verification.md),
[video frames](video-frames.md), [video verification](video-verification.md) and
[palettes](custom-palettes.md).
