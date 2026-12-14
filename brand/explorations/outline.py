# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools", "brotli"]
# ///
"""Outline the lettering into ../paths.json. Run only when the words or typeface change:
uv run brand/explorations/outline.py <font-cache-dir>"""

import json

import build_01 as b
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen


def outline(text, weight, track, x_height):
    b.FAMILY, b.WEIGHT = "Rubik", weight
    f = b.font()
    gs, cmap, s = f.getGlyphSet(), f.getBestCmap(), x_height / f["OS/2"].sxHeight
    pen, bounds, x = SVGPathPen(gs, ntos=lambda v: f"{round(v, 2):g}"), BoundsPen(gs), 0
    for ch in text:
        glyph = gs[cmap[ord(ch)]]
        for target in (pen, bounds):
            glyph.draw(TransformPen(target, (s, 0, 0, -s, x, 0)))
        x += glyph.width * s + track * f["head"].unitsPerEm * s
    return {
        "text": text,
        "d": pen.getCommands(),
        "box": [round(v, 2) for v in bounds.bounds],
        "cap": round(f["OS/2"].sCapHeight * s, 2),
    }


(b.HERE.parent / "paths.json").write_text(
    json.dumps(
        {
            "wordmark": outline("LUT Builder", 600, -0.02, 50),
            "tagline": outline(
                "Create diagnostic false-color exposure LUTs in your browser",
                500,
                0,
                17,
            ),
        },
        indent=1,
    )
    + "\n",
    encoding="utf-8",
)
