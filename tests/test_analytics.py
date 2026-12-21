import json

import pytest

from lut_builder.analytics import inspect_cube, validate_cube
from lut_builder.engine import serialize_lut
from lut_builder.setup import LutSetup


def test_inspect(tmp_path):
    path = tmp_path / "identity.cube"
    path.write_text(
        "LUT_3D_SIZE 2\nDOMAIN_MAX 2 2 2\n"
        + "".join(
            f"{r} {g} {b}\n" for b in range(2) for g in range(2) for r in range(2)
        )
    )
    report = inspect_cube(path)
    json.dumps(report, allow_nan=False)
    assert report["valid"] and report["warnings"]
    data = report["measured"]
    assert data["grid"] == 2
    assert data["neutral_curve"][16] == {"input": 1, "rgb": [0.5] * 3}
    assert data["neutral_mean_absolute_rgb_step"]["highlights"] == [1 / 32] * 3
    assert data["clamped_hsv_saturation"]["max"] == 1


@pytest.mark.parametrize("row", ["NaN 0 0", "1e999 0 0"])
def test_invalid(tmp_path, row):
    path = tmp_path / "bad.cube"
    path.write_text("LUT_3D_SIZE 2\n" + (row + "\n") * 8)
    report = inspect_cube(path)
    assert not report["valid"] and report["errors"]


def test_semantic_validation(tmp_path):
    setup = LutSetup(
        "Sony S-Log3",
        "Rec.709",
        cube_size=17,
        high_signal_warning=True,
        high_signal_hex="#ff0000",
    )
    path = tmp_path / "check.cube"
    path.write_bytes(serialize_lut(setup))
    report = validate_cube(path, setup)
    json.dumps(report, allow_nan=False)
    assert report["valid"]
    measured = report["measured"]
    assert measured["unchanged_nodes"] > 0
    assert measured["unchanged_max_error"] == 0
    transition = measured["warning_transitions"]["high"]
    assert transition["max_error"] == 0
    assert any(0 < rgb[1] < 1 for rgb in transition["measured_rgb"])
    lines = path.read_text().splitlines()
    lines[-(17**3)] = "1 1 1"
    path.write_text("\n".join(lines))
    changed = validate_cube(path, setup)
    assert not changed["valid"]
    assert changed["measured"]["unchanged_max_error"] > 0


def test_imported_gamma_look_preserves_unaffected_nodes(tmp_path):
    import hashlib

    cube = "LUT_3D_SIZE 2\n" + "".join(
        f"{r} {g} {b}\n" for b in (-0.1, 1.1) for g in (0, 1) for r in (0, 1)
    )
    path = tmp_path / "synthetic.cube"
    path.write_text(cube)
    assert inspect_cube(path)["measured"]["out_of_range_per_channel"] == [0, 0, 8]
    setup = LutSetup(
        "Sony S-Log3",
        "Rec.709",
        cube_size=33,
        low_signal_warning=True,
        low_signal_hex="#800080",
        high_signal_warning=True,
        high_signal_hex="#ff0000",
        ire_basis="camera",
        imported_lut={
            "name": path.name,
            "cube": cube,
            "version": 1,
            "output_gamut": "Rec.709",
            "output_transfer": "gamma2.4",
            "output_range": "full",
            "source_profile": "Sony S-Log3",
            "sha256": hashlib.sha256(cube.encode()).hexdigest(),
        },
    )
    output = tmp_path / "warning.cube"
    output.write_bytes(serialize_lut(setup))
    report = validate_cube(output, setup)
    assert report["valid"]
    assert report["assumed"]["output_transfer"] == "gamma2.4"
    assert report["measured"]["unchanged_max_error"] == 0
    assert report["measured"]["unchanged_nodes"] == 23**3
    assert set(report["measured"]["warning_transitions"]) == {"low", "high"}
