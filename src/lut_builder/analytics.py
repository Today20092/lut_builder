"""File measurements kept separate from user-supplied camera assumptions."""

from pathlib import Path

import colour
import numpy as np

from .data import PROFILE_CATALOG
from .engine import serialize_lut
from .imported_lut import MAX_CUBE_BYTES, parse_cube
from .setup import LutSetup

TOLERANCE = 1e-6


def _neutral(lut: colour.LUT3D, axis: np.ndarray) -> np.ndarray:
    return lut.apply(
        np.repeat(axis[:, None], 3, axis=1),
        interpolator=colour.algebra.table_interpolation_tetrahedral,
    )


def _measure(lut: colour.LUT3D) -> dict:
    rows = lut.table.reshape(-1, 3)
    # HSV saturation has no useful meaning for negative or superwhite excursions.
    bounded = np.clip(rows, 0, 1)
    peak = bounded.max(axis=1)
    saturation = np.divide(
        np.ptp(bounded, axis=1), peak, out=np.zeros_like(peak), where=peak > 0
    )
    result = {
        "grid": len(lut.table),
        "domain": lut.domain.tolist(),
        "rgb_min": rows.min(axis=0).tolist(),
        "rgb_max": rows.max(axis=0).tolist(),
        "out_of_range_per_channel": ((rows < 0) | (rows > 1)).sum(axis=0).tolist(),
        "clamped_hsv_saturation": {
            "mean": float(saturation.mean()),
            "max": float(saturation.max()),
        },
        "neutral_curve": [],
    }
    low, high = lut.domain[0].max(), lut.domain[1].min()
    if low >= high:
        result["neutral_unavailable"] = "RGB domains have no common interval."
        return result
    axis = np.linspace(low, high, 33)
    rgb = _neutral(lut, axis)
    result["neutral_curve"] = [
        {"input": float(x), "rgb": row.tolist()}
        for x, row in zip(axis, rgb, strict=True)
    ]
    # Compare the outer quarters' output spans to the central half per equal input step.
    steps = np.abs(np.diff(rgb, axis=0))
    result["neutral_mean_absolute_rgb_step"] = {
        "shadows": steps[:8].mean(axis=0).tolist(),
        "midtones": steps[8:24].mean(axis=0).tolist(),
        "highlights": steps[24:].mean(axis=0).tolist(),
    }
    result["compression_note"] = (
        "Smaller steps indicate stronger local compression of encoded values. No display transfer or scene luminance is inferred."
    )
    return result


def _transitions(actual: colour.LUT3D, expected: colour.LUT3D, setup: LutSetup) -> dict:
    profile = PROFILE_CATALOG.source(setup.profile_name)
    step = 1 / (setup.cube_size - 1)
    transitions = {}
    for name, enabled, limit, sign in (
        ("low", setup.low_signal_warning, profile.encoded_signal_floor, 1),
        ("high", setup.high_signal_warning, profile.encoded_signal_ceiling, -1),
    ):
        if not enabled:
            continue
        axis = np.unique(
            np.clip(limit + sign * step * np.linspace(-0.5, 2.5, 13), 0, 1)
        )
        measured = _neutral(actual, axis)
        transitions[name] = {
            "assumed_encoded_limit": limit,
            "neutral_inputs": axis.tolist(),
            "measured_rgb": measured.tolist(),
            "max_error": float(np.max(np.abs(measured - _neutral(expected, axis)))),
        }
    return transitions


def _compare(actual: colour.LUT3D, setup: LutSetup, report: dict) -> None:
    report["assumed"] = {
        "profile": setup.profile_name,
        "target": setup.target_name,
        "interpolation": "tetrahedral",
        "output_range": "legal" if setup.legal_range else "full",
    }
    if setup.imported_lut:
        report["assumed"]["output_transfer"] = setup.imported_lut["output_transfer"]
    report["warnings"] = [
        "Encoded limits do not establish sensor clipping. Host interpolation may differ."
    ]
    if len(actual.table) != setup.cube_size or not np.array_equal(
        actual.domain, [[0] * 3, [1] * 3]
    ):
        report["errors"].append(
            "Grid or domain differs from the requested setup. Check --size and use a unit domain."
        )
        return
    expected = parse_cube(serialize_lut(setup).decode())
    base = parse_cube(serialize_lut(setup, diagnostics=False).decode())
    unchanged = np.all(expected.table == base.table, axis=-1)
    errors = np.abs(actual.table - expected.table)
    transitions = _transitions(actual, expected, setup)
    report["measured"].update(
        {
            "unchanged_nodes": int(unchanged.sum()),
            "unchanged_max_error": float(errors[unchanged].max())
            if unchanged.any()
            else None,
            "all_nodes_max_error": float(errors.max()),
            "warning_transitions": transitions,
            "absolute_tolerance": TOLERANCE,
        }
    )
    if errors.max() > TOLERANCE or any(
        item["max_error"] > TOLERANCE for item in transitions.values()
    ):
        report["errors"].append(
            "RGB values differ from the requested transform. Check the preset, profile, range and base LUT."
        )


def validate_cube(path: Path, setup: LutSetup | None = None) -> dict:
    """Without a setup only the file format and numeric data are checked."""
    report = {
        "valid": False,
        "errors": [],
        "warnings": [
            "Unknown interpretation. Confirm input profile, output gamut, transfer and range before use."
        ],
        "scope": "setup" if setup else "structure",
    }
    try:
        with path.open("rb") as stream:
            data = stream.read(MAX_CUBE_BYTES + 1)
        if len(data) > MAX_CUBE_BYTES:
            raise ValueError("Use a .cube file up to 16 MiB.")
        actual = parse_cube(data.decode("utf-8-sig"))
        report["measured"] = _measure(actual)
        if setup:
            _compare(actual, setup, report)
    except (OSError, ValueError) as error:
        report["errors"].append(str(error))
    report["valid"] = not report["errors"]
    return report


def inspect_cube(path: Path) -> dict:
    return validate_cube(path)
