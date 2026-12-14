# src/lut_builder/engine.py

import io
from dataclasses import replace
from datetime import datetime
from pathlib import Path

import colour
import numpy as np

from .data import (
    MIDDLE_GREY,
    PROFILE_CATALOG,
    hex_to_rgb,
)
from .imported_lut import overlay_in_output, parse_cube
from .setup import EDGE_TOLERANCE, LutSetup


def _format_cube(
    title: str, comments: list[str], cube_size: int, table: np.ndarray
) -> bytes:
    """Serialize a float32 (R, G, B, 3) LUT table to Iridas .cube bytes (red fastest)."""
    header_lines = [
        f'TITLE "{title}"',
        *(f"# {line}" for line in comments),
        f"LUT_3D_SIZE {cube_size}",
    ]
    buffer = io.BytesIO()
    buffer.write(("\n".join(header_lines) + "\n").encode("utf-8"))
    # Iridas .cube orders rows with red varying fastest, green middle, blue slowest.
    rows = np.ascontiguousarray(table.transpose(2, 1, 0, 3).reshape(-1, 3))
    np.savetxt(buffer, rows, fmt="%.7f", delimiter=" ", newline="\n")
    return buffer.getvalue()


def _overlay_indices(
    values: np.ndarray,
    setup: LutSetup,
    *,
    low_signal_mask: np.ndarray | None,
    high_signal_mask: np.ndarray | None,
) -> tuple[np.ndarray, list[str]]:
    """Map each node's exposure value and warnings to a compact palette index (-1 = none)."""
    palette: list[str] = []
    color_to_index: dict[str, int] = {}

    def index_of(hex_color: str) -> int:
        idx = color_to_index.get(hex_color)
        if idx is None:
            idx = len(palette)
            color_to_index[hex_color] = idx
            palette.append(hex_color)
        return idx

    indices = np.full(values.shape, -1, dtype=np.int16)

    if setup.fill_mode and setup.bands:
        bands = sorted(setup.bands, key=lambda band: band["stop"])
        boundaries = np.array([band["stop"] for band in bands[:-1]])
        band_indices = np.array(
            [index_of(band["color"]) for band in bands], dtype=np.int16
        )
        zones = np.searchsorted(boundaries - EDGE_TOLERANCE, values, side="right")
        indices[:] = band_indices[zones]
    else:
        for band in setup.bands:
            width = band["width"] + EDGE_TOLERANCE
            mask = (values >= band["stop"] - width) & (values <= band["stop"] + width)
            indices[mask] = index_of(band["color"])

    if setup.low_signal_warning and low_signal_mask is not None:
        indices[low_signal_mask] = index_of(setup.low_signal_hex)
    if setup.high_signal_warning and high_signal_mask is not None:
        indices[high_signal_mask] = index_of(setup.high_signal_hex)

    return indices, palette


def serialize_lut(setup: LutSetup, *, diagnostics: bool = True) -> bytes:
    """Return the ordinary export, including its header and sampled table."""
    if not diagnostics:
        setup = replace(
            setup,
            bands=[],
            fill_mode=False,
            low_signal_warning=False,
            high_signal_warning=False,
        )
    return _build_lut_bytes(setup)


def _srgb_overlay_to_target(hex_code: str, target, target_space) -> np.ndarray:
    """Convert an sRGB hex color to the target gamut and transfer function."""
    srgb_values = np.asarray(hex_to_rgb(hex_code))
    if target.gamut == "ITU-R BT.709":
        return srgb_values
    srgb = colour.RGB_COLOURSPACES["sRGB"]
    linear_srgb = colour.cctf_decoding(srgb_values, function="sRGB")
    target_linear = colour.RGB_to_RGB(linear_srgb, srgb, target_space)
    if target.encoding == "oetf":
        return colour.models.oetf(target_linear, function=target.transfer)
    return colour.models.log_encoding(target_linear, function=target.transfer)


def generate_lut(setup: LutSetup) -> Path:
    output_path = Path(setup.output_filename)
    output_path.write_bytes(_build_lut_bytes(setup))
    return output_path


def _build_lut_bytes(setup: LutSetup) -> bytes:
    profile_name = setup.profile_name
    target_name = setup.target_name
    cube_size = setup.cube_size
    bands = setup.bands
    band_mode = setup.band_mode
    low_signal_warning = setup.low_signal_warning
    low_signal_hex = setup.low_signal_hex
    high_signal_warning = setup.high_signal_warning
    high_signal_hex = setup.high_signal_hex
    monochrome = setup.monochrome
    legal_range = setup.legal_range
    fill_mode = setup.fill_mode
    profile = PROFILE_CATALOG.source(profile_name)
    target = PROFILE_CATALOG.target(target_name)

    # ------------------------------------------------------------------
    # 1. Initialize 3D lattice axes (R, G, B) in [0, 1]
    # ------------------------------------------------------------------
    title = f"{profile_name} to {target_name} Custom Assist"
    axis = np.linspace(0.0, 1.0, cube_size, dtype=np.float64)
    grid_r, grid_g, grid_b = np.meshgrid(axis, axis, axis, indexing="ij")
    samples = np.stack((grid_r, grid_g, grid_b), axis=-1).reshape(-1, 3)

    # ------------------------------------------------------------------
    # 2. Colour spaces
    # ------------------------------------------------------------------
    src_cs = colour.RGB_COLOURSPACES[profile.gamut]
    tgt_cs = colour.RGB_COLOURSPACES[target.gamut]

    # ------------------------------------------------------------------
    # 3. Log -> scene-linear
    # Decode the 1D lattice axis once (at most 65 values) and broadcast
    # across the 3D grid; mathematically identical to decoding all N^3*3
    # coordinates while avoiding redundant transcendental evaluations.
    # ------------------------------------------------------------------
    linear_axis = np.asarray(
        colour.models.log_decoding(axis, function=profile.log), dtype=np.float64
    )
    lin_r, lin_g, lin_b = np.meshgrid(
        linear_axis, linear_axis, linear_axis, indexing="ij"
    )
    linear_data = np.stack((lin_r, lin_g, lin_b), axis=-1).reshape(-1, 3)

    # ------------------------------------------------------------------
    # 4. Scene luminance -> stops
    #
    # Convert scene-linear RGB to CIE XYZ using the *source* colourspace's
    # own primary matrix, then extract Y (the luminance channel).
    #
    # CIE Y is gamut-independent: the same physical light produces the
    # same Y regardless of which RGB encoding carries it.
    # ------------------------------------------------------------------
    src_y_weights = src_cs.matrix_RGB_to_XYZ[1, :]
    if band_mode != "ire":
        Y = np.dot(linear_data, src_y_weights)
        stops = np.log2(np.maximum(Y, 1e-6) / MIDDLE_GREY)

    # ------------------------------------------------------------------
    # 5-6. Base image transform (gamut -> optional monochrome -> transfer)
    #      Skipped when an imported look supplies the base output, or when
    #      fill_mode covers every node and target-encoded IRE is not needed.
    # ------------------------------------------------------------------
    needs_target_ire = band_mode == "ire" and setup.ire_basis != "camera"
    all_nodes_overlaid = fill_mode and bool(bands) and not needs_target_ire

    if setup.imported_lut is not None:
        final_data = parse_cube(setup.imported_lut["cube"]).apply(
            samples, interpolator=colour.algebra.table_interpolation_tetrahedral
        )
    elif all_nodes_overlaid:
        final_data = np.empty((samples.shape[0], 3), dtype=np.float64)
    else:
        # Gamut transform (wide camera gamut -> target display gamut)
        # Done in linear light before applying any transfer function.
        rgb_linear_tgt = colour.RGB_to_RGB(linear_data, src_cs, tgt_cs)

        # Optional monochrome base image: derive CIE Y from target-gamut linear
        # data and set R = G = B = Y for a neutral grey background.
        if monochrome and not fill_mode:
            Y_tgt = np.dot(rgb_linear_tgt, tgt_cs.matrix_RGB_to_XYZ[1, :])
            rgb_linear_tgt = np.column_stack([Y_tgt, Y_tgt, Y_tgt])

        # Apply display transfer function (OETF for Rec.709/Rec.2020, or log).
        if target.encoding == "oetf":
            final_data = colour.models.oetf(rgb_linear_tgt, function=target.transfer)
        else:
            final_data = colour.models.log_encoding(
                rgb_linear_tgt, function=target.transfer
            )

    # ------------------------------------------------------------------
    # 6b. Compute IRE values (only when band_mode == "ire")
    #
    # Camera IRE measures encoded input luma using the source gamut weights.
    # Older setups retain target-encoded IRE. Neither depends on output packing.
    # ------------------------------------------------------------------
    if band_mode == "ire":
        tgt_luma_weights = tgt_cs.matrix_RGB_to_XYZ[1, :]
        ire = (
            np.dot(samples, src_y_weights)
            if setup.ire_basis == "camera"
            else np.dot(final_data, tgt_luma_weights)
        ) * 100.0

    # ------------------------------------------------------------------
    # 7. Apply false color bands (in order — last wins on overlap)
    # ------------------------------------------------------------------
    band_values = ire if band_mode == "ire" else stops

    # ------------------------------------------------------------------
    # 8. Encoded-signal warnings
    #
    # A host interpolates between lattice nodes, so a value at the threshold
    # renders solidly only if every node of its cell is flagged. Widening each
    # test by one grid step guarantees that; the warning fades in up to one
    # step before the threshold.
    # ------------------------------------------------------------------
    signal_ceiling = profile.encoded_signal_ceiling
    signal_floor = profile.encoded_signal_floor
    warning_tolerance = 1.0 / (cube_size - 1)

    low_mask = None
    if low_signal_warning:
        channel_min = np.min(samples, axis=1)
        low_mask = channel_min <= (signal_floor + warning_tolerance)

    high_mask = None
    if high_signal_warning:
        channel_max = np.max(samples, axis=1)
        high_mask = channel_max >= (signal_ceiling - warning_tolerance)

    overlay_idx, palette = _overlay_indices(
        band_values,
        setup,
        low_signal_mask=low_mask,
        high_signal_mask=high_mask,
    )
    if palette:
        palette_rgb = np.array(
            [
                overlay_in_output(color, setup.imported_lut)
                if setup.imported_lut is not None
                else _srgb_overlay_to_target(color, target, tgt_cs)
                for color in palette
            ],
            dtype=np.float64,
        )
        overlay_mask = overlay_idx >= 0
        final_data[overlay_mask] = palette_rgb[overlay_idx[overlay_mask]]

    # ------------------------------------------------------------------
    # 9. Build comment header
    # colour.LUT3D.comments is a list of strings written as '# ...' lines
    # at the top of the .cube file — readable in any text editor and
    # visible in Resolve's LUT browser tooltip.
    # ------------------------------------------------------------------
    comments = [
        f"Generated   : {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
        "Tool        : lut-builder  https://github.com/Today20092/lut_builder",
        f"Cube size   : {cube_size}x{cube_size}x{cube_size}",
        f"Monochrome  : {'yes' if monochrome else 'no'}",
        f"Output range: {'Legal (64-940)' if legal_range else 'Full (0-1023)'}",
        (
            "IRE         : camera-log encoded luma; 0=code 0, 100=code 1023; independent of output range"
            if setup.ire_basis == "camera"
            else "IRE         : 0=code 64, 100=code 940 (legal-range convention)"
            if legal_range
            else "IRE         : 0=code 0, 100=code 1023 (full-range convention)"
        ),
        "Purpose     : diagnostic scene-exposure transform; not a finished viewing transform",
        "",
        f"Source      : {profile_name}",
        f"  Gamut     : {profile.gamut}",
        f"  Log       : {profile.log}",
        f"  Signal low: {signal_floor:.3f}  (encoded-signal warning threshold)",
        f"  Signal high: {signal_ceiling:.3f}  (encoded-signal warning threshold)",
        "",
        f"Target      : {target_name}",
        f"  Gamut     : {target.gamut}",
        f"  Transfer  : {setup.imported_lut['output_transfer']} (confirmed imported output)"
        if setup.imported_lut
        else f"  Transfer  : {target.transfer} ({target.encoding.upper()})",
        "",
    ]

    sources = profile.sources
    if sources:
        comments.append("References  :")
        for url in sources:
            comments.append(f"  {url}")
        comments.append("")

    mode_label = "IRE" if band_mode == "ire" else "Stops"
    fill_label = " [Fill]" if fill_mode else ""
    if bands:
        comments.append(f"False Color Bands ({mode_label}{fill_label}):")
        for band in sorted(bands, key=lambda b: b["stop"]):
            if fill_mode:
                if band_mode == "ire":
                    comments.append(
                        f"  {band['stop']:.0f} IRE  ->  {band['color']}  (fill zone)"
                    )
                else:
                    sign = "+" if band["stop"] >= 0 else ""
                    comments.append(
                        f"  Stop {sign}{band['stop']:.1f}  ->  {band['color']}  (fill zone)"
                    )
            elif band_mode == "ire":
                comments.append(
                    f"  {band['stop']:.0f} IRE  "
                    f"+/-{band['width']:.0f} IRE  ->  {band['color']}"
                )
            else:
                sign = "+" if band["stop"] >= 0 else ""
                comments.append(
                    f"  Stop {sign}{band['stop']:.1f}  "
                    f"+/-{band['width']:.2f} stops  ->  {band['color']}"
                )
    else:
        comments.append("False Color Bands: none")

    comments.append("")

    warning_lines = []
    if low_signal_warning and low_signal_hex:
        warning_lines.append(f"  Low channel  ->  {low_signal_hex}")
    if high_signal_warning and high_signal_hex:
        warning_lines.append(f"  High channel ->  {high_signal_hex}")

    if warning_lines:
        comments.append("Encoded-Signal Warnings (any channel crossing threshold):")
        comments.extend(warning_lines)
    else:
        comments.append("Encoded-Signal Warnings: none")

    if setup.imported_lut is not None:
        imported = setup.imported_lut
        comments.extend(
            [
                f"Imported look: {imported['name']} SHA256 {imported['sha256']}",
                f"Output transfer: {imported['output_transfer']}; primaries {imported['output_gamut']}; range {imported['output_range']}",
                "Composition: source-camera exposure before look; tetrahedral imported sampling; original camera input required",
                "Finite grid: markers have positive half-width; interpolated edges are not exact thresholds",
            ]
        )
    # ------------------------------------------------------------------
    # 10. Optional legal/video range scaling
    #
    # Scales the full-range [0, 1] output to the broadcast legal window:
    #   10-bit codes 64–940 out of 1023  →  [64/1023, 940/1023]
    #
    # Applied after all false color and warning overlays so those colors
    # are also correctly scaled (a warning color at #ff0000 will
    # land at the legal-range equivalent, not full-range 1.0).
    # ------------------------------------------------------------------
    if legal_range and setup.imported_lut is None:
        # LUT3D stores float32 values, so use representable values inside
        # the nominal limits rather than rounding past them.
        legal_low = np.nextafter(np.float32(64 / 1023), np.float32(1)).item()
        legal_high = np.nextafter(np.float32(940 / 1023), np.float32(0)).item()
        final_data = np.clip(final_data, 0, 1)
        final_data = final_data * (legal_high - legal_low) + legal_low

    # ------------------------------------------------------------------
    # 11. Serialize .cube bytes
    # ------------------------------------------------------------------
    table = (
        (final_data if setup.imported_lut is not None else np.clip(final_data, 0, 1))
        .reshape(cube_size, cube_size, cube_size, 3)
        .astype(np.float32)
    )
    return _format_cube(title, comments, cube_size, table)
