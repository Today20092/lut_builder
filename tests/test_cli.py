import json
from pathlib import Path

import pytest
from typer.testing import CliRunner

from lut_builder.cli import BACK, app, load_config, numbered_choice, pick_width


def test_prompt_back_sentinel_and_selection(monkeypatch):
    answers = iter(["0", "0", "1"])
    monkeypatch.setattr("lut_builder.cli.Prompt.ask", lambda *args: next(answers))
    assert pick_width() is BACK
    assert numbered_choice("Select", ["17"], allow_back=True) is BACK
    assert numbered_choice("Select", ["17"], allow_back=True) == "17"


def test_bare_output_filename_uses_default_lut_folder(tmp_path, monkeypatch):
    config = tmp_path / "setup.json"
    config.write_text(
        json.dumps(
            {
                "version": 2,
                "profile": "Panasonic V-Log",
                "target": "Rec.709",
                "cube_size": 17,
                "output": "test_new_panasonic.cube",
            }
        )
    )
    generated = []

    def capture_output(setup):
        generated.append(setup.output_filename)
        return Path(setup.output_filename)

    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr("lut_builder.cli.generate_lut", capture_output)

    result = CliRunner().invoke(app, ["build", "--config", str(config)])

    assert result.exit_code == 0
    assert generated == [str(Path("output/luts/test_new_panasonic.cube"))]


def test_workspace_command_launches_local_app(monkeypatch):
    launched = []
    monkeypatch.setattr(
        "lut_builder.web.launch_workspace", lambda: launched.append(True)
    )

    result = CliRunner().invoke(app, ["workspace"])

    assert result.exit_code == 0
    assert launched == [True]


SETUP = {
    "version": 2,
    "profile": "Sony S-Log3",
    "target": "Rec.709",
    "cube_size": 17,
}


@pytest.fixture
def generated(tmp_path, monkeypatch):
    """Run in an empty folder and record each setup instead of computing its LUT."""
    setups = []

    def write_placeholder(setup):
        setups.append(setup)
        Path(setup.output_filename).write_text("new")
        return setup.output_filename

    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr("lut_builder.cli.generate_lut", write_placeholder)
    return setups


def run_wizard(*answers):
    """Type answers into the wizard: Sony S-Log3, Rec.709, size 17, then `answers`."""
    typed = "\n".join(["1", "1", "1", *answers]) + "\n"
    return CliRunner().invoke(app, ["build"], input=typed)


# Stops mode, no bands, no warnings, no monochrome, full range.
PLAIN_STOPS = ["1", "n", "n", "n", "n", "n"]


def test_wizard_creates_the_cube_and_config_folders(generated):
    result = run_wizard(*PLAIN_STOPS, "cubes/a", "y", "configs/a.json")

    assert result.exit_code == 0, result.output
    assert Path("cubes/a.cube").read_text() == "new"
    assert json.loads(Path("configs/a.json").read_text())["output"] == str(
        Path("cubes/a.cube")
    )


def test_wizard_asks_before_overwriting(generated):
    for name in ("a.cube", "a.json"):
        Path("x").mkdir(exist_ok=True)
        Path("x", name).write_text("old")

    # Enter takes the default answer, No, and the wizard asks for another name.
    result = run_wizard(*PLAIN_STOPS, "x/a", "", "x/b", "y", "x/a.json", "", "x/b.json")

    assert result.exit_code == 0, result.output
    assert Path("x/a.cube").read_text() == "old"
    assert Path("x/a.json").read_text() == "old"
    assert Path("x/b.cube").exists()
    assert Path("x/b.json").exists()


def test_wizard_overwrites_when_confirmed(generated):
    Path("x").mkdir()
    Path("x/a.cube").write_text("old")

    result = run_wizard(*PLAIN_STOPS, "x/a", "y", "n")

    assert result.exit_code == 0, result.output
    assert Path("x/a.cube").read_text() == "new"


@pytest.mark.parametrize(
    ("mode", "rejected", "accepted"),
    [("2", "105", 42), ("2", "-1", 42), ("2", "nan", 42), ("1", "0, inf", 1)],
)
def test_wizard_reprompts_for_unusable_band_values(generated, mode, rejected, accepted):
    result = run_wizard(
        *[mode, "y", rejected, str(accepted), "y", "1"],
        *["n", "n", "n", "n", "x/a", "n"],
    )

    assert result.exit_code == 0, result.output
    assert [band["stop"] for band in generated[0].bands] == [accepted]


@pytest.mark.parametrize("rejected", ["inf", "nan"])
def test_wizard_reprompts_for_non_finite_width(generated, rejected):
    result = run_wizard(
        *["1", "y", "0", "y", "6", rejected, "0.15"],
        *["n", "n", "n", "n", "x/a", "n"],
    )

    assert result.exit_code == 0, result.output
    assert generated[0].bands[0]["width"] == 0.15


def test_wizard_back_from_range_skips_monochrome_in_fill_mode(generated):
    # Answer monochrome in Stops mode first, then go back and switch to Fill.
    result = run_wizard(
        *["1", "n", "n", "n", "y", "b", "b", "b", "b", "b"],
        *["3", "n", "n", "n", "b", "y", "y", "n", "x/a", "n"],
    )

    assert result.exit_code == 0, result.output
    assert generated[0].fill_mode
    assert generated[0].high_signal_warning  # Back reached the question before mono.
    assert not generated[0].monochrome


@pytest.mark.parametrize(
    ("config_name", "output", "expected"),
    [
        ("a.json", "look_v1.2", "look_v1.2.cube"),
        ("a.json", "look_v1.3.CUBE", "look_v1.3.CUBE"),
        ("Sony-v1.2.json", "%inputgamma%-%targetgamma%-%id%.cube", "Sony-v1.2.cube"),
        ("a.json", "my-%ID%.cube", "a.cube"),
        ("a.json", "50%.cube", "50%.cube"),
    ],
)
def test_config_output_name(generated, config_name, output, expected):
    Path(config_name).write_text(json.dumps({**SETUP, "output": output}))

    # The second run regenerates in place without a prompt.
    for _ in range(2):
        result = CliRunner().invoke(app, ["build", "--config", config_name])
        assert result.exit_code == 0, result.output

    assert [path.name for path in Path("output/luts").iterdir()] == [expected]


def test_config_is_read_as_utf8_with_or_without_bom(tmp_path):
    text = json.dumps({**SETUP, "output": "قمرة.cube"}, ensure_ascii=False)
    for encoding in ("utf-8", "utf-8-sig"):
        path = tmp_path / f"{encoding}.json"
        path.write_text(text, encoding=encoding)
        assert load_config(path).output_filename == "قمرة.cube"


def test_config_in_another_encoding_reports_an_error(tmp_path):
    path = tmp_path / "setup.json"
    path.write_text(json.dumps(SETUP), encoding="utf-16")

    result = CliRunner().invoke(app, ["build", "--config", str(path)])

    assert result.exit_code == 1
    assert "Invalid JSON" in result.output
