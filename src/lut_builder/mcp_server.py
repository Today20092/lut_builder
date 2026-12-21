"""Optional stdio interface. File access stays inside the launch directory."""

from importlib import import_module
from pathlib import Path

from .automation import capabilities, make_setup, presets, profiles
from .engine import serialize_lut


def local_file(name: str) -> Path:
    path = Path(name).resolve()
    if not path.is_relative_to(Path.cwd()) or path.suffix.lower() != ".cube":
        raise ValueError("Choose a .cube file inside the server working directory")
    return path


def generate(
    profile: str,
    preset: str,
    output: str,
    size: int = 33,
    base_lut: str | None = None,
    output_gamut: str | None = None,
    output_transfer: str | None = None,
    output_range: str | None = None,
) -> str:
    """Create a new local cube. Imported looks require all output interpretation fields."""
    path = local_file(output)
    setup = make_setup(
        profile,
        preset,
        size,
        local_file(base_lut) if base_lut else None,
        output_gamut,
        output_transfer,
        output_range,
    )
    data = serialize_lut(setup)
    with path.open("xb") as stream:
        stream.write(data)
    return f"{path.name} ({len(data)} bytes)"


def main():
    try:
        server = import_module("mcp.server.fastmcp").FastMCP("LUT Builder")
    except ModuleNotFoundError as exc:
        raise SystemExit("Install lut-builder[mcp] to use the stdio server") from exc
    server.tool()(presets)
    server.tool()(profiles)
    server.tool()(capabilities)
    server.tool()(generate)
    server.run(transport="stdio")
