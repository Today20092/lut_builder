"""Stage an entire batch before publishing a directory or camera archive."""

import hashlib
import json
import re
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile

import typer

from .automation import make_setup
from .engine import serialize_lut

FOLDERS = {"sd": "PRIVATE/SONY/PRO/LUT", "cfexpress": "SONY/PRO/LUT"}
GUIDE = "https://helpguide.sony.net/ilc/2410/v1/en/contents/211h_manage_lut.html"


def batch(
    recipe: Path,
    output: Path = typer.Option(...),
    camera: str | None = None,
    media: str = "sd",
    as_json: bool = typer.Option(False, "--json"),
):
    """Generate a directory from JSON jobs, or a Sony a7s3 ZIP with --camera a7s3."""
    try:
        result = export_batch(recipe, output, camera, media)
    except (ValueError, TypeError, OSError, KeyError) as exc:
        typer.echo(
            json.dumps({"error": str(exc)}) if as_json else str(exc), err=not as_json
        )
        raise typer.Exit(1 if isinstance(exc, OSError) else 2) from exc
    typer.echo(json.dumps(result) if as_json else f"Wrote {output}")


def register(app: typer.Typer):
    app.command()(batch)


def export_batch(
    recipe: Path, output: Path, camera: str | None = None, media: str = "sd"
):
    jobs = json.loads(recipe.read_text(encoding="utf8"))
    if not isinstance(jobs, list) or not jobs:
        raise ValueError("Provide a nonempty JSON array of generation jobs")
    if camera not in (None, "a7s3") or media not in FOLDERS:
        raise ValueError("Use --camera a7s3 with --media sd or cfexpress")
    if camera and (len(jobs) > 16 or output.suffix.lower() != ".zip"):
        raise ValueError("Use a .zip output and up to 16 Sony user LUTs")
    if output.exists() or output.is_symlink():
        raise ValueError(f"Choose an unused output path: {output}")
    entries = []
    folder = FOLDERS[media] if camera else ""
    with TemporaryDirectory(dir=output.parent) as tmp:
        root = Path(tmp) / "batch"
        (root / folder).mkdir(parents=True)
        names = set()
        for index, job in enumerate(jobs, 1):
            if not isinstance(job, dict):
                raise ValueError(f"Job {index} must be an object")
            name = job.pop("name", "")
            if (
                not isinstance(name, str)
                or not re.fullmatch("[A-Za-z0-9]{1,58}", name)
                or name.lower() in names
            ):
                raise ValueError(
                    f"Job {index} needs a unique alphanumeric name of 1–58 characters"
                )
            names.add(name.lower())
            job.setdefault("size", 33)
            if (
                any(not isinstance(v, str) for k, v in job.items() if k != "size")
                or type(job["size"]) is not int
            ):
                raise ValueError(
                    f"Job {index} needs string settings and an integer size"
                )
            if camera and (
                job["size"] not in (17, 33) or job.get("profile") != "sony-slog3"
            ):
                raise ValueError("Sony pack requires sony-slog3 at size 17 or 33")
            options = dict(job)
            if "base_lut" in options:
                options["base_lut"] = recipe.parent / options["base_lut"]
                job["base_lut"] = options["base_lut"].name
            data = serialize_lut(make_setup(**options))
            path = Path(folder) / f"{name}.cube"
            (root / path).write_bytes(data)
            entries.append(
                {
                    **job,
                    "path": str(path),
                    "bytes": len(data),
                    "sha256": hashlib.sha256(data).hexdigest(),
                }
            )
        manifest = {
            "camera": camera,
            "media": media if camera else None,
            "files": entries,
        }
        (root / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
        if camera:
            (root / "README.txt").write_text(
                f"Sony A7S III firmware 4.00+ ({media}). Copy the cubes to /{folder} on the card.\nExposure/Color > Color/Tone > Manage User LUTs > Import/Edit > choose User slot > Media > card > file > OK.\nVerify range and exposure with a chart before shooting. Warnings indicate encoded limits.\n{GUIDE}\n"
            )
            archive = Path(tmp) / "camera.zip"
            with ZipFile(archive, "w", ZIP_DEFLATED) as z:
                for item in root.rglob("*"):
                    if item.is_file():
                        z.write(item, item.relative_to(root))
            output.hardlink_to(archive)
        else:
            root.rename(output)
    return manifest
