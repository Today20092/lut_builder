import json
from itertools import product

import pytest
from typer.testing import CliRunner

from lut_builder.automation import make_setup, presets
from lut_builder.cli import app


def invoke(*args, code=0):
    result = CliRunner().invoke(app, [*args, "--json"])
    assert result.exit_code == code, (result.output, result.exception)
    return json.loads(result.stdout)


def test_discovery_and_catalog():
    assert invoke("profiles")["sony-slog3"]["gamut"] == "S-Gamut3.Cine"
    assert "batch" in invoke("capabilities")["commands"]
    assert invoke("presets") == presets()
    for name, recipe in presets().items():
        setup = make_setup("sony-slog3", name)
        assert setup.bands == sorted(recipe["bands"], key=lambda b: b["stop"])
        assert setup.fill_mode == recipe["fill_mode"]


def test_imported_roundtrip(tmp_path):
    base = tmp_path / "identity.cube"
    base.write_text(
        "LUT_3D_SIZE 2\n"
        + "".join(f"{r} {g} {b}\n" for b, g, r in product(range(2), repeat=3))
    )
    output = str(tmp_path / "KodakWarning.cube")
    args = [
        "--profile",
        "sony-slog3",
        "--preset",
        "highlight-only",
        "--size",
        "33",
        "--base-lut",
        str(base),
    ]
    assert (
        "--output-transfer"
        in invoke("generate", *args, "--output", output, code=2)["error"]
    )
    args += [
        "--output-gamut",
        "rec709",
        "--output-transfer",
        "gamma2.4",
        "--output-range",
        "full",
    ]
    custom = [*args, "--high-color", "#00ff00"]
    assert invoke("generate", *custom, "--output", output)["size"] == 33
    assert "--force" in invoke("generate", *args, "--output", output, code=1)["error"]
    assert invoke("inspect", output)["measured"]["grid"] == 33
    assert invoke("validate", output, *custom)["valid"]
    assert not invoke("validate", output, *args, code=1)["valid"]


@pytest.mark.parametrize(
    "args",
    [
        [],
        ["--unknown"],
        ["--size", "oops"],
        ["--profile", "unknown", "--preset", "dual", "--output", "file.cube"],
    ],
)
def test_json_usage_errors(args):
    assert invoke("generate", *args, code=2)["error"]
