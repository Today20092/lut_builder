<h1 align="center">
  <a href="https://today20092.github.io/lut_builder/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="brand/svg/lockup-reverse.svg">
      <img alt="LUT Builder" src="brand/svg/lockup-color.svg" width="380">
    </picture>
  </a>
</h1>

<p align="center">Create diagnostic false-color exposure LUTs in your browser.</p>

<p align="center">
  <a href="https://today20092.github.io/lut_builder/"><img alt="Open the browser app" src="https://img.shields.io/badge/Open-LUT%20Builder-A9BDFF?style=for-the-badge&amp;labelColor=2F55D4"></a>
  <a href="docs/browser-support.md"><img alt="LUT calculations run on your device" src="https://img.shields.io/badge/Calculations-On%20your%20device-8FE3C2?style=for-the-badge&amp;labelColor=0F6E4F"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-FFCB80?style=for-the-badge&amp;labelColor=9A5200"></a>
</p>

<p align="center">
  <a href="https://today20092.github.io/lut_builder/"><b>Open LUT Builder</b></a> ·
  <a href="https://today20092.github.io/lut_builder/docs/">Manual</a> ·
  <a href="#supported-cameras">Supported cameras</a> ·
  <a href="#feedback-and-support">Feedback and support</a> ·
  <a href="#run-locally-or-contribute">Run locally</a>
</p>

<p align="center">
  <a href="https://today20092.github.io/lut_builder/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/images/editor-dark.webp">
      <img alt="LUT Builder with nine color zones on an exposure scale, beside a sample portrait before and after the false-color LUT" src="docs/images/editor-light.webp" width="880">
    </picture>
  </a>
</p>

LUT Builder makes a `.cube` file that colors your camera's log image by exposure. Load it into a monitor, camera or editing app to see which parts of the shot sit above or below 18% gray. It is free and open source, and it needs no account or installation.

- **Your exposure ranges.** Mark separate bands in stops or IRE, or use Fill to color the whole exposure range.
- **Your colors.** Start from a preset, then change any band or recolor them all with a palette.
- **Your look.** [Import a 3D `.cube` viewing LUT](https://today20092.github.io/lut_builder/docs/save-and-apply/#compose-an-imported-look) and add exposure colors to it.
- **Your footage.** [Check the exact exported LUT](https://today20092.github.io/lut_builder/docs/verification/) on a camera still or video frame. The file stays on your device.

## Agent Quick Start

From a checkout with [uv](https://docs.astral.sh/uv/), run these commands in order. The [LUT Builder skill](.agents/skills/lut-builder/SKILL.md) is also bundled in the wheel.

```sh
uv sync --locked
uv run lut-builder capabilities --json
uv run lut-builder profiles --json
uv run lut-builder presets --json
uv run lut-builder generate --profile sony-slog3 --preset contrast-checker --size 33 --output Contrast.cube
uv run lut-builder validate Contrast.cube --profile sony-slog3 --preset contrast-checker --size 33 --json
```

### Hybrid monitoring

Keep the imported look outside the painted bands. Choose `highlight-only` (red), `shadow-only` (purple), `dual`, `skin-guide` (exposure bands, no face detection) or `progressive-highlights` (yellow, orange, red). Encoded limits depend on the profile. They cannot prove sensor clipping. A 33³ grid blends across boundaries and resampling can change a look between nodes.

For a **locally supplied** Kodak 2383 look documented to accept full-range Sony S-Log3/S-Gamut3.Cine and output full-range Rec.709 gamma 2.4, inspect it first. A cube alone cannot confirm this interpretation.

```sh
uv run lut-builder inspect Kodak2383.cube --json
uv run lut-builder generate --profile sony-slog3 --preset highlight-only --size 33 \
  --base-lut Kodak2383.cube --output-gamut rec709 --output-transfer gamma2.4 \
  --output-range full --high-color '#ff0000' --output KodakWarning.cube --json
```

### Batch and camera export

Save this as `jobs.json` beside your base cube. Paths to base cubes are relative to the recipe. Choose unused destinations.

```json
[
  {"name":"KodakWarning","profile":"sony-slog3","preset":"highlight-only","base_lut":"Kodak2383.cube","output_gamut":"rec709","output_transfer":"gamma2.4","output_range":"full"},
  {"name":"Contrast","profile":"sony-slog3","preset":"contrast-checker"},
  {"name":"FalseColor","profile":"sony-slog3","preset":"detailed-fill"}
]
```

```sh
uv run lut-builder batch jobs.json --output monitors --json
uv run lut-builder batch jobs.json --camera a7s3 --media sd --output Sony.zip --json
```

The manifest lists file paths, settings, byte counts and SHA-256 hashes. Names use 1–58 ASCII letters or digits before `.cube`. [Sony A7S III firmware 4.00 or later](https://helpguide.sony.net/ilc/2410/v1/en/contents/211h_manage_lut.html) accepts 17³ or 33³ (default) in 16 user slots. Extract the ZIP and copy the cubes to `PRIVATE/SONY/PRO/LUT` on SD or use `--media cfexpress` for `SONY/PRO/LUT` on CFexpress Type A. Follow the included import instructions and check a chart on the camera.

For optional local MCP access, launch `uv run --extra mcp lut-builder-mcp` over stdio from a dedicated working directory. The server lists presets and creates new cubes within that directory. Keep private looks and derived files out of public uploads.

## Make your first LUT

1. [Open LUT Builder](https://today20092.github.io/lut_builder/) and choose the log profile you record in and your display color space.
2. Choose an exposure preset, then **Start editing**.
3. Adjust the bands and colors in **Edit**. See them on a sample photo in **Preview**.
4. Open **Export**, pick a cube size your camera or monitor accepts, then choose **Download LUT**.
5. Load the file where the camera's log signal arrives, and check it against a gray reference before you rely on it.

The manual has a [full walkthrough](https://today20092.github.io/lut_builder/docs/first-lut/) and [loading steps for the Lumix S5IIX](https://today20092.github.io/lut_builder/docs/save-and-apply/#choose-a-download-format).

> [!IMPORTANT]
> Saved setups and palettes stay in the browser where you made them. They do not sync, and clearing browser storage can remove them. Use **Setups and help → Export setup file** to keep a backup.

## Use it on your phone

The same editor works at phone width. Save the `.cube` to your phone, then import it through a camera app that supports custom LUTs, such as LUMIX Lab or Sony Creators' App on compatible cameras. The [phone transfer guide](docs/guide.md#transfer-from-your-phone) lists the steps and limits.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/phone-dark.webp">
    <img alt="Three phone screens: choosing a camera profile, editing exposure zones, and downloading the LUT" src="docs/images/phone-light.webp" width="800">
  </picture>
</p>

Testing on physical phones is incomplete. The [browser support report](docs/browser-support.md) records what has been checked.

## Supported cameras

Match both the log curve and the gamut to your recording settings.

| Log profile | Gamut |
| --- | --- |
| Sony S-Log3 | S-Gamut3.Cine |
| Panasonic V-Log | V-Gamut |
| Canon Log 3 | Cinema Gamut |
| ARRI LogC3 | ARRI Wide Gamut 3 |
| RED Log3G10 | REDWideGamutRGB |
| Blackmagic Film Gen 5 | Blackmagic Wide Gamut |

The [profile guide](docs/guide.md#supported-camera-profiles) lists common cameras for each one. LUTs are written for Rec.709 or Rec.2020 displays at 17³, 33³ or 65³.

## Know the limits

- These LUTs are for checking exposure. They are not finished viewing LUTs or creative grades, and they add no tone mapping or highlight roll-off.
- Warning colors mark the limits of the recorded signal. They [do not prove sensor clipping](docs/research/sensor-clipping-monitoring-lut.md).
- Smaller cubes and the way a device interpolates them can soften narrow bands.
- The sample photos only illustrate the colors. They do not measure your camera's exposure.
- Full or Legal depends on the device that applies the LUT, not on your camera model. See the [range guide](docs/output-range-guide.md).
- Older IRE setups keep their original meaning. New ones [measure the camera's log signal](docs/camera-log-ire.md).

## Run locally or contribute

An optional Python command line and local workspace can regenerate saved setups and verify camera media.

- [User and development guide](docs/guide.md) covers installation, commands, exposure math and development.
- [Contributing](Contributing.md) covers camera profiles and code changes.
- [Brand guide](brand/README.md) has the logo files, colors and rules for using them.
- [Documentation map](docs/README.md) lists every guide, the research behind the color math, and test reports.

## Feedback and support

Thank you to the videographers and everyone using LUT Builder. Your requests have already shaped the editor, and feedback from real shoots is the most useful contribution. The next priorities are testing on physical phones, cameras and monitors, and adding camera profiles backed by source evidence.

[Open a GitHub issue](https://github.com/Today20092/lut_builder/issues) for confusing controls, wrong LUT results, missing features or camera profiles. Include your camera's log and gamut, the device applying the LUT, and the steps to reproduce the problem. Remove private information from screenshots and setup files first.

If the tool helps your work, you can support it through [GitHub Sponsors](https://github.com/sponsors/Today20092) or [Ko-fi](https://ko-fi.com/ayoubab1).

## License

[MIT](LICENSE) for LUT Builder's code. The optional browser decoder has its own [third-party license and source notices](THIRD_PARTY.md).
