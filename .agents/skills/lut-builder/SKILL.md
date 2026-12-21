---
name: lut-builder
description: Generate exposure cubes, inspect imported looks, validate warning transitions, or package Sony A7S III monitoring LUTs with LUT Builder.
---

Run `uv sync --locked` in the checkout. Prefix the commands below with `uv run` there, or use the installed executable.

1. Run `lut-builder capabilities --json`, `lut-builder profiles --json` and `lut-builder presets --json`. Match the recording profile, range and supported grid to the request. Resolve unknown camera settings before exporting.
2. For an imported look, run `lut-builder inspect Look.cube --json`. Confirm the input matches the recording and obtain output gamut, transfer and range from its author. Neutral samples cannot identify these. Keep private cubes local.
3. Run `lut-builder generate --profile sony-slog3 --preset contrast-checker --size 33 --output Contrast.cube --json` with the selected settings and a fresh filename. For a hybrid, choose highlight-only, shadow-only, dual, skin-guide or progressive-highlights. Supply --base-lut and the three output flags shown in the README when preserving a look.
4. Run `lut-builder validate Contrast.cube --profile sony-slog3 --preset contrast-checker --size 33 --json` with matching generation settings. On nonzero exit, resolve the reported error before delivery. Report measured results separately from assumed signal limits. Interpolation softens transitions. Confirm on a chart before shooting.
5. For multiple cubes use the README batch recipe. Check each manifest path, size and hash against the files. Only offer the camera archive for supported Sony firmware and media. Return the output paths and verification results.
