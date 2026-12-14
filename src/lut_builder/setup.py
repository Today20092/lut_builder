import re
from dataclasses import dataclass, field
from typing import Any, Mapping

import colour
import numpy as np

from .data import MIDDLE_GREY, PROFILE_CATALOG
from .imported_lut import validate_imported_lut

CUBE_SIZES = {17, 33, 65}
HEX_COLOR = re.compile(r"#[0-9a-fA-F]{6}$")
# Slack, in IRE or stops, so a grid node on a band edge counts as on it despite float
# rounding. Far below the spacing of grid nodes; same as frontend/src/lutEngine.ts.
EDGE_TOLERANCE = 1e-7


@dataclass
class LutSetup:
    profile_name: str
    target_name: str
    cube_size: int = 33
    bands: list[dict] = field(default_factory=list)
    band_mode: str = "stops"
    low_signal_warning: bool = False
    low_signal_hex: str = ""
    high_signal_warning: bool = False
    high_signal_hex: str = ""
    monochrome: bool = False
    output_filename: str = ""
    legal_range: bool = False
    fill_mode: bool = False
    ire_basis: str = "target"
    imported_lut: dict | None = None

    def __post_init__(self) -> None:
        if self.profile_name not in PROFILE_CATALOG.source_names():
            raise ValueError(f"unknown profile: {self.profile_name}")
        if self.target_name not in PROFILE_CATALOG.target_names():
            raise ValueError(f"unknown target: {self.target_name}")
        if self.cube_size not in CUBE_SIZES:
            raise ValueError(f"cube_size must be one of {sorted(CUBE_SIZES)}")
        if self.band_mode not in {"stops", "ire"}:
            raise ValueError("band_mode must be 'stops' or 'ire'")
        if self.ire_basis not in {"camera", "target"}:
            raise ValueError("ire_basis must be 'camera' or 'target'")
        if not self.output_filename:
            self.output_filename = f"{self.profile_name.replace(' ', '')}_Custom.cube"

        normalized = []
        for band in self.bands:
            try:
                center = float(band["stop"])
                width = float(band.get("width", 0.0))
                color = band["color"]
            except (KeyError, TypeError, ValueError) as error:
                raise ValueError(
                    "each band needs numeric stop/width and a color"
                ) from error
            if not np.isfinite(center) or not np.isfinite(width):
                raise ValueError("band stop and width must be finite")
            if width < 0:
                raise ValueError("band width cannot be negative")
            if self.band_mode == "ire" and not 0 <= center <= 100:
                raise ValueError("IRE band stop must be between 0 and 100")
            if not isinstance(color, str) or not HEX_COLOR.fullmatch(color):
                raise ValueError(f"invalid band color: {color!r}")
            normalized.append({"stop": center, "color": color.lower(), "width": width})
        self.bands = sorted(normalized, key=lambda band: band["stop"])
        if self.imported_lut is not None:
            self.imported_lut = validate_imported_lut(
                self.imported_lut,
                self.profile_name,
                self.target_name,
                self.legal_range,
                self.monochrome,
                self.ire_basis,
            )
            if not self.fill_mode and any(band["width"] <= 0 for band in self.bands):
                raise ValueError(
                    "Imported diagnostic markers require a positive finite half-width; a zero-width level can miss every LUT node."
                )

        for enabled, color, name in (
            (self.low_signal_warning, self.low_signal_hex, "low_signal_hex"),
            (self.high_signal_warning, self.high_signal_hex, "high_signal_hex"),
        ):
            if enabled and not HEX_COLOR.fullmatch(color):
                raise ValueError(
                    f"{name} must be a hex color when its warning is enabled"
                )

    @classmethod
    def from_config(cls, config: Mapping[str, Any]) -> "LutSetup":
        if "version" in config:
            version = config["version"]
            if version not in (1, 2, 3):
                raise ValueError(
                    "Only version-1, version-2 and version-3 configurations are supported"
                )
            if version == 3 and not config.get("imported_lut"):
                raise ValueError(
                    "Imported LUT is missing; reattach the original .cube."
                )
            if version != 3 and config.get("imported_lut") is not None:
                raise ValueError("Imported LUT setups require version 3.")
        aliases = {
            "cube_size": "cube_size",
            "bands": "bands",
            "band_mode": "band_mode",
            "ire_basis": "ire_basis",
            "black_clip": "low_signal_warning",
            "black_hex": "low_signal_hex",
            "white_clip": "high_signal_warning",
            "white_hex": "high_signal_hex",
            "low_signal_warning": "low_signal_warning",
            "low_signal_hex": "low_signal_hex",
            "high_signal_warning": "high_signal_warning",
            "high_signal_hex": "high_signal_hex",
            "monochrome": "monochrome",
            "output": "output_filename",
            "legal_range": "legal_range",
            "fill_mode": "fill_mode",
            "imported_lut": "imported_lut",
        }
        values = {
            attribute: config[key]
            for key, attribute in aliases.items()
            if key in config
        }
        if values.get("band_mode") == "fill":
            values["band_mode"] = "stops"
            values.setdefault("fill_mode", True)
        return cls(config["profile"], config["target"], **values)

    def to_config(self) -> dict:
        return {
            "profile": self.profile_name,
            "target": self.target_name,
            "cube_size": self.cube_size,
            "bands": self.bands,
            **(
                {"imported_lut": self.imported_lut}
                if self.imported_lut is not None
                else {}
            ),
            "band_mode": self.band_mode,
            **({"ire_basis": "camera"} if self.ire_basis == "camera" else {}),
            "fill_mode": self.fill_mode,
            "low_signal_warning": self.low_signal_warning,
            "low_signal_hex": self.low_signal_hex,
            "high_signal_warning": self.high_signal_warning,
            "high_signal_hex": self.high_signal_hex,
            "monochrome": self.monochrome,
            "legal_range": self.legal_range,
            "output": self.output_filename,
        }


def map_exposure_indices(
    values: np.ndarray,
    setup: LutSetup,
    *,
    low_signal_mask: np.ndarray | None = None,
    high_signal_mask: np.ndarray | None = None,
    width_buffer: float = 0.0,
) -> tuple[np.ndarray, list[str]]:
    """Map each exposure value and warning to a palette index (-1 = none)."""
    values = np.asarray(values)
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
            width = band["width"] + width_buffer + EDGE_TOLERANCE
            mask = (values >= band["stop"] - width) & (values <= band["stop"] + width)
            indices[mask] = index_of(band["color"])

    if setup.low_signal_warning and low_signal_mask is not None:
        indices[np.asarray(low_signal_mask)] = index_of(setup.low_signal_hex)
    if setup.high_signal_warning and high_signal_mask is not None:
        indices[np.asarray(high_signal_mask)] = index_of(setup.high_signal_hex)
    return indices, palette


def map_exposure(
    values: np.ndarray,
    setup: LutSetup,
    *,
    low_signal_mask: np.ndarray | None = None,
    high_signal_mask: np.ndarray | None = None,
    width_buffer: float = 0.0,
) -> np.ndarray:
    """Return the configured overlay color for each exposure value."""
    indices, palette = map_exposure_indices(
        values,
        setup,
        low_signal_mask=low_signal_mask,
        high_signal_mask=high_signal_mask,
        width_buffer=width_buffer,
    )
    colors = np.full(indices.shape, None, dtype=object)
    for index, hex_color in enumerate(palette):
        colors[indices == index] = hex_color
    return colors


def exposure_preview(setup: LutSetup) -> dict:
    """Return the same exposure-axis preview used by CLI and browser clients."""
    width = 64
    if setup.band_mode == "ire":
        minimum, maximum = 0.0, 100.0
    else:
        minimum, maximum = -7.0, 7.0

    values = np.linspace(minimum, maximum, width)
    width_buffer = ((maximum - minimum) / (width - 1)) / 2.0
    colors = map_exposure(values, setup, width_buffer=width_buffer)
    encoded_values = np.linspace(0.0, 1.0, 256)
    if setup.band_mode == "ire":
        encoded_exposure = encoded_values * 100.0
    else:
        profile = PROFILE_CATALOG.source(setup.profile_name)
        source_space = colour.RGB_COLOURSPACES[profile.gamut]
        linear = colour.models.log_decoding(
            np.column_stack([encoded_values] * 3), function=profile.log
        )
        luminance = np.dot(linear, source_space.matrix_RGB_to_XYZ[1, :])
        encoded_exposure = np.log2(np.maximum(luminance, 1e-6) / MIDDLE_GREY)
    input_overlays = map_exposure(encoded_exposure, setup)
    return {
        "minimum": minimum,
        "maximum": maximum,
        "unit": "IRE" if setup.band_mode == "ire" else "stops",
        "values": values.tolist(),
        "colors": [color or "#3f3f46" for color in colors],
        "overlays": colors.tolist(),
        "input_overlays": input_overlays.tolist(),
        "input_exposure": encoded_exposure.tolist(),
        "width_buffer": width_buffer,
    }
