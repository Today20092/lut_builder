"""Noninteractive recipes shared by single exports, packs and validation."""

import hashlib
import json
import re
from dataclasses import asdict
from pathlib import Path

import typer
from typer._click.exceptions import UsageError
from typer.core import TyperGroup

from .data import PROFILE_CATALOG
from .engine import serialize_lut
from .imported_lut import MAX_CUBE_BYTES, OUTPUT_TRANSFERS
from .setup import CUBE_SIZES, LutSetup


def profiles() -> dict:
    """List profile IDs, log encodings, gamuts and encoded limits."""
    return {
        re.sub(r"[^a-z0-9 ]", "", source.name.lower()).replace(" ", "-"): asdict(source)
        for source in PROFILE_CATALOG.sources()
    }


def presets() -> dict:
    """List preset IDs, bands and encoded warning settings."""
    return json.loads(
        Path(__file__).with_name("catalog.json").read_text(encoding="utf8")
    )


def capabilities() -> dict:
    """Show supported CLI commands, grids and interpretation choices."""
    return {
        "commands": [
            "profiles",
            "presets",
            "capabilities",
            "generate",
            "inspect",
            "validate",
            "batch",
        ],
        "sizes": sorted(CUBE_SIZES),
        "input_domain": "full",
        "output_gamuts": list(PROFILE_CATALOG.target_names()),
        "output_transfers": sorted(OUTPUT_TRANSFERS),
        "output_ranges": ["full", "legal"],
        "base_lut_requires": [
            "profile",
            "output_gamut",
            "output_transfer",
            "output_range",
        ],
        "exit_codes": {
            "0": "success",
            "1": "invalid cube, failed validation or file error",
            "2": "invalid arguments",
        },
    }


def make_setup(
    profile: str,
    preset: str,
    size: int = 33,
    base_lut: Path | None = None,
    output_gamut: str | None = None,
    output_transfer: str | None = None,
    output_range: str | None = None,
    high_color: str | None = None,
    low_color: str | None = None,
) -> LutSetup:
    sources = profiles()
    if profile not in sources:
        raise ValueError(
            f"Unknown profile {profile!r}. Choose from: {', '.join(sources)}"
        )
    source = sources[profile]["name"]
    recipes = presets()
    if preset not in recipes:
        raise ValueError(
            f"Unknown preset {preset!r}. Choose from: {', '.join(recipes)}"
        )
    recipe = recipes[preset]
    recipe.pop("label")
    for side, color in (("high", high_color), ("low", low_color)):
        if color is not None:
            if not recipe[f"{side}_signal_warning"]:
                raise ValueError(
                    f"{preset} has no {side} warning. Choose a matching preset or omit --{side}-color."
                )
            recipe[f"{side}_signal_hex"] = color
    target = "Rec.709"
    imported = None
    if base_lut is not None:
        if not all((output_gamut, output_transfer, output_range)):
            raise ValueError(
                "--base-lut requires explicit --output-gamut, --output-transfer and --output-range. Check capabilities before choosing."
            )
        gamuts = {
            name.lower().replace(".", ""): name
            for name in PROFILE_CATALOG.target_names()
        }
        key = (output_gamut or "").lower().replace(".", "")
        if key not in gamuts:
            raise ValueError(f"Choose --output-gamut from {', '.join(gamuts)}")
        target = gamuts[key]
        with base_lut.open("rb") as stream:
            raw = stream.read(MAX_CUBE_BYTES + 1)
        if len(raw) > MAX_CUBE_BYTES:
            raise ValueError("Base LUT exceeds 16 MiB.")
        imported = dict(
            version=1,
            name=base_lut.name,
            cube=raw.decode("utf8"),
            source_profile=source,
            output_gamut=target,
            output_transfer=output_transfer,
            output_range=output_range,
            sha256=hashlib.sha256(raw).hexdigest(),
        )
    elif any(arg is not None for arg in (output_gamut, output_transfer, output_range)):
        raise ValueError("Output interpretation options require --base-lut.")
    return LutSetup(
        profile_name=source,
        target_name=target,
        cube_size=size,
        imported_lut=imported,
        legal_range=output_range == "legal",
        ire_basis="camera",
        **recipe,
    )


def emit(data: dict, compact: bool) -> None:
    typer.echo(json.dumps(data, indent=None if compact else 2, allow_nan=False))


class AutomationGroup(TyperGroup):
    """Keep parser and domain errors machine readable when requested."""

    def invoke(self, ctx):
        compact = "--json" in ctx.args
        try:
            return super().invoke(ctx)
        except UsageError as error:
            if not compact:
                raise
            emit({"error": error.format_message()}, True)
            raise typer.Exit(2) from error
        except (ValueError, OSError) as error:
            if compact:
                emit({"error": str(error)}, True)
            else:
                typer.echo(f"Error: {error}", err=True)
            raise typer.Exit(1 if isinstance(error, OSError) else 2) from error


def register(app: typer.Typer) -> None:
    @app.command("profiles")
    def list_profiles(json_output: bool = typer.Option(False, "--json")):
        """List stable camera IDs, encoded limits and sources."""
        emit(profiles(), json_output)

    @app.command("presets")
    def list_presets(json_output: bool = typer.Option(False, "--json")):
        """List preset IDs, bands and encoded warnings."""
        emit(presets(), json_output)

    @app.command("capabilities")
    def list_capabilities(json_output: bool = typer.Option(False, "--json")):
        """Show supported grid sizes and imported-look interpretation choices."""
        emit(capabilities(), json_output)

    @app.command()
    def generate(
        profile: str = typer.Option(...),
        preset: str = typer.Option(...),
        output: Path = typer.Option(...),
        size: int = 33,
        base_lut: Path | None = None,
        output_gamut: str | None = None,
        output_transfer: str | None = None,
        output_range: str | None = None,
        high_color: str | None = None,
        low_color: str | None = None,
        force: bool = typer.Option(False, "--force"),
        json_output: bool = typer.Option(False, "--json"),
    ):
        """Export one preset. Confirm all three output options for an imported base."""
        if output.suffix.lower() != ".cube":
            raise ValueError("Choose an --output filename ending in .cube.")
        if base_lut and output.exists() and output.samefile(base_lut):
            raise ValueError("Choose an output different from --base-lut.")
        setup = make_setup(
            profile,
            preset,
            size,
            base_lut,
            output_gamut,
            output_transfer,
            output_range,
            high_color,
            low_color,
        )
        data = serialize_lut(setup)
        output.parent.mkdir(parents=True, exist_ok=True)
        try:
            with output.open("wb" if force else "xb") as stream:
                stream.write(data)
        except FileExistsError as error:
            raise FileExistsError(
                f"{output} exists. Choose another path or pass --force."
            ) from error
        emit(
            {
                "output": str(output),
                "profile": profile,
                "preset": preset,
                "size": size,
                "bytes": len(data),
            },
            json_output,
        )

    @app.command()
    def inspect(path: Path, json_output: bool = typer.Option(False, "--json")):
        """Measure a cube without inferring its color space."""
        from .analytics import inspect_cube

        report = inspect_cube(path)
        emit(report, json_output)
        if not report["valid"]:
            raise typer.Exit(1)

    @app.command()
    def validate(
        path: Path,
        profile: str | None = None,
        preset: str | None = None,
        size: int = 33,
        base_lut: Path | None = None,
        output_gamut: str | None = None,
        output_transfer: str | None = None,
        output_range: str | None = None,
        high_color: str | None = None,
        low_color: str | None = None,
        json_output: bool = typer.Option(False, "--json"),
    ):
        """Check the cube. Provide the generation options for a recipe comparison."""
        from .analytics import validate_cube

        setup = None
        if (
            any(
                x is not None
                for x in (
                    profile,
                    preset,
                    base_lut,
                    output_gamut,
                    output_transfer,
                    output_range,
                    high_color,
                    low_color,
                )
            )
            or size != 33
        ):
            if not profile or not preset:
                raise ValueError(
                    "Recipe validation requires both --profile and --preset."
                )
            setup = make_setup(
                profile,
                preset,
                size,
                base_lut,
                output_gamut,
                output_transfer,
                output_range,
                high_color,
                low_color,
            )
        report = validate_cube(path, setup)
        emit(report, json_output)
        if not report["valid"]:
            raise typer.Exit(1)
