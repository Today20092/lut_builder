# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools", "brotli"]
# ///
"""Round 1 of the LUT Builder logo exploration. Run: uv run build_01.py <font-cache-dir>"""

import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

HERE = Path(__file__).parent
CACHE = Path(sys.argv[1])
CACHE.mkdir(parents=True, exist_ok=True)

# Type and colour stay the same on every option; later rounds settle them.
FAMILY, WEIGHT, TRACK = "Figtree", 700, -0.02
LIGHT = "--c1:#2F55D4;--c2:#12966A;--c3:#F2A01D;--ink:#17191E;--eye:#fff"
DARK = "--c1:#7C9BFF;--c2:#3CCB97;--c3:#FFBE4D;--ink:#F5F6F8;--eye:#0d1117"
BLACK = "--c1:#111;--c2:#111;--c3:#111;--ink:#111;--eye:#fff"
WHITE = "--c1:#fff;--c2:#fff;--c3:#fff;--ink:#fff;--eye:#111"


def font():
    f = CACHE / f"{FAMILY}-{WEIGHT}.ttf"
    if not f.exists():
        url = f"https://fonts.googleapis.com/css2?family={urllib.parse.quote(FAMILY)}:wght@{WEIGHT}"
        css = urllib.request.urlopen(url).read().decode()
        f.write_bytes(urllib.request.urlopen(re.search(r"url\((.*?)\)", css)[1]).read())
    return TTFont(f)


FONT = font()


def letters(text, swap_u=False):
    """Outlined text on a 100-unit em, baseline at y=0. Returns (svg body, width)."""
    gs, cmap, s = FONT.getGlyphSet(), FONT.getBestCmap(), 100 / FONT["head"].unitsPerEm
    x, out = 0, []
    for ch in text:
        if swap_u and ch == "U":
            out.append(f'<g transform="translate({x - 5:.2f} -83.5)">{U_INK}</g>')
            x += 84
            continue
        glyph = gs[cmap[ord(ch)]]
        pen = SVGPathPen(gs, ntos=lambda v: f"{v:g}")
        glyph.draw(pen)
        out.append(
            f'<path class="ink" transform="translate({x:.2f} 0) scale({s:.5f} {-s:.5f})" d="{pen.getCommands()}"/>'
        )
        x += glyph.width * s + TRACK * 100
    return "".join(out), x


def soft(cls, d, r=2.5):
    """A shape whose corners are rounded by r. Draw d inset by r."""
    return (
        f'<path class="{cls}" stroke-width="{2 * r}" stroke-linejoin="round" d="{d}"/>'
    )


def line(cls, d, w):
    return f'<path class="{cls} line" stroke-width="{w}" d="{d}"/>'


U_FILL = soft("c3", "M36 40H60V49A12 12 0 0 1 36 49Z", 3)
U_PATH = "M20 14V48A28 28 0 0 0 76 48V14"
U_INK = f'<path class="ink line butt" stroke-width="15" d="{U_PATH}"/>' + U_FILL

MARKS = {
    "A": soft("c1", "M29.5 18.9V77.1A35 35 0 0 1 29.5 18.9Z")
    + soft("c2", "M40.5 13.3A35.5 35.5 0 0 1 55.5 13.3V82.7A35.5 35.5 0 0 1 40.5 82.7Z")
    + soft("c3", "M66.5 18.9A35 35 0 0 1 66.5 77.1Z"),
    "B": soft("c1", "M18 18H32V64H78V78H18Z", 6)
    + '<circle class="c3" cx="65" cy="31" r="19"/>',
    "C": '<rect class="c1" x="11" y="11" width="74" height="74" rx="25"/><circle class="eye" cx="34" cy="46" r="8.5"/>'
    '<path class="eyeline" stroke-width="7" d="M54 48Q62 41 70 48"/>',
    "D": line("c1", "M18 43V68A10 10 0 0 0 28 78H53", 14)
    + line("c1", "M78 53V28A10 10 0 0 0 68 18H43", 14)
    + '<circle class="c3" cx="48" cy="48" r="14"/>',
    "E": '<circle class="c1" cx="17.5" cy="74" r="9"/><circle class="c2" cx="39.5" cy="56" r="12.7"/><circle class="c3" cx="69" cy="32" r="18"/>',
    "F": '<path class="c3" d="M12 53V30A18 18 0 0 1 30 12H66A18 18 0 0 1 84 28C46 29 21 37 12 53Z"/>'
    '<path class="c1" d="M12 66C20 46 46 36.5 84 36V66A18 18 0 0 1 66 84H30A18 18 0 0 1 12 66Z"/>',
    "G": f'<path class="c1 line butt" stroke-width="15" d="{U_PATH}"/>' + U_FILL,
    "H": soft("c1", "M14.5 41H28V67.5H55V81.5H14.5Z", 3.5)
    + soft("c2", "M14.5 14.5H81.5V28H55V55H41V28H14.5Z", 3.5)
    + soft("c3", "M68 41H81.5V81.5H68Z", 3.5),
}

D = [
    (
        "A",
        "Banded Lens",
        "One circle cut into three exposure bands: shadow, middle, highlight. It is a lens seen through your own LUT.",
        "Shows what the tool does, in three simple pieces.",
        "A striped circle is a common shape, so the spacing has to make it yours.",
    ),
    (
        "B",
        "Corner Light",
        "A solid L with a light resting in its corner. The L is the LUT, and the light is the scene you measure.",
        "Bold, and it stays clear at every size.",
        "The L can be missed, and then it is only a corner and a ball.",
    ),
    (
        "C",
        "Squint",
        "A friendly block with one eye open and one squinting, the way people on set squint to judge light.",
        "The most memorable one, and nobody else in this category has a character.",
        "It can read as a wink, and it may feel too playful for a measuring tool.",
    ),
    (
        "D",
        "Frame Check",
        "Two L-shaped corners hold a point of light, like a viewfinder checking one spot.",
        "It says camera straight away.",
        "Corner brackets are common in scanner and screenshot apps.",
    ),
    (
        "E",
        "Double Light",
        "Three dots, each with twice the area of the last, because each stop is twice the light.",
        "True to how exposure works, and very light and simple.",
        "The smallest dot gets faint at 16 px, and it can suggest loading.",
    ),
    (
        "F",
        "Log Curve",
        "A soft square parted by a camera log curve. Light sits above it and the signal sits below.",
        "The most specific to log cameras, with only two pieces.",
        "People who do not know log curves will see a hill or a wave.",
    ),
    (
        "G",
        "Filled U",
        "Wordmark only. The U in LUT becomes a vessel, filled with light to the level you choose.",
        "The name carries the idea, so there is little extra to learn.",
        "Alone, the U does not say LUT, and it can look like a cup.",
    ),
    (
        "H",
        "Building Blocks",
        "An L and a T lock into a square, and the space left over is one lit band.",
        "Uses the name and the idea of building.",
        "The busiest option, and close to a falling-block game.",
    ),
]


def svg(body, box, w, h, label=None, cls=""):
    a = f'role="img" aria-label="{label}"' if label else 'aria-hidden="true"'
    return f'<svg class="{cls}" {a} viewBox="{box}" width="{w:g}" height="{h:g}">{body}</svg>'


def mark(key, size):
    return svg(MARKS[key], "0 0 96 96", size, size)


def lockup(key):
    body, w = letters("LUT Builder", key == "G")
    x = 0
    if key != "G":
        body, x = f'<g transform="translate(-112 -83)">{MARKS[key]}</g>' + body, -112
    h = 62
    return svg(
        body,
        f"{x} -90 {w - x + 4:.1f} 104",
        (w - x + 4) * h / 104,
        h,
        "LUT Builder",
        "lock",
    )


HEAD = (
    '<p class="tag">Make custom false-color LUTs to monitor camera exposure.</p>'
    '<p class="links"><b>Open the browser app</b> · Manual · Make your first LUT</p>'
)


def card(key, name, idea, good, risk):
    def cell(cls, theme):
        sizes = "".join(mark(key, s) for s in (64, 32, 24, 16))
        return f'<div class="cell {cls}" style="{theme}">{sizes}</div>'

    def head(cls, theme):
        return (
            f'<div class="side {cls}" style="{theme}"><div class="tabbar"><span class="tab">{mark(key, 16)}LUT Builder</span></div>'
            f'<div class="head">{lockup(key)}{HEAD}</div></div>'
        )

    return (
        f'<section id="{key}"><h2><span>{key}</span>{name}</h2><p class="idea">{idea}</p>'
        f'<div class="pair">{head("light", LIGHT)}{head("dark", DARK)}</div>'
        f'<div class="strip">{cell("light", LIGHT)}{cell("dark", DARK)}{cell("light", BLACK)}{cell("black", WHITE)}</div>'
        f"<dl><div><dt>Why it works</dt><dd>{good}</dd></div><div><dt>Watch out for</dt><dd>{risk}</dd></div></dl></section>"
    )


grid = "".join(
    f'<a href="#{d[0]}" class="light" style="{LIGHT}">{mark(d[0], 80)}<span><b>{d[0]}</b> {d[1]}</span></a>'
    for d in D
)
CSS = """
*{box-sizing:border-box}body{margin:0;font-family:var(--font-sans,system-ui,sans-serif);color:var(--foreground,#1f2328);line-height:1.5}
svg{display:block;flex:none}
.c1{fill:var(--c1);stroke:var(--c1)}.c2{fill:var(--c2);stroke:var(--c2)}.c3{fill:var(--c3);stroke:var(--c3)}.ink{fill:var(--ink);stroke:var(--ink)}
circle,rect,path:not([stroke-width]){stroke:none}.line{fill:none;stroke-linecap:round}.butt{stroke-linecap:butt}
.eye{fill:var(--eye)}.eyeline{fill:none;stroke:var(--eye);stroke-linecap:round}
.light{background:#fff;color:#59636e}.dark{background:#0d1117;color:#9198a1}.black{background:#111}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:1px;background:#d1d9e0;border:1px solid #d1d9e0;border-radius:12px;overflow:hidden}
.grid a{display:grid;justify-items:center;gap:14px;padding:26px 8px 16px;text-decoration:none;font-size:13px;color:#1f2328}
.grid a:focus-visible{outline:3px solid #2F55D4;outline-offset:-3px}
section{margin-top:56px;scroll-margin-top:16px}h2{margin:0;font-size:22px;line-height:1.2}h2 span{margin-right:10px;opacity:.6}.idea{margin:8px 0 18px;max-width:62ch}
.pair{display:grid;grid-template-columns:1fr 1fr;border:1px solid #8b949e55;border-radius:12px 12px 0 0;overflow:hidden}
.side{min-width:0}.tabbar{padding:8px 10px 0;background:#8b949e2e}
.tab{display:inline-flex;align-items:center;gap:8px;padding:7px 34px 7px 12px;border-radius:8px 8px 0 0;font-size:12px}
.light .tab{background:#fff;color:#1f2328}.dark .tab{background:#0d1117;color:#f0f6fc}
.head{display:flex;flex-direction:column;align-items:center;text-align:center;padding:34px 14px 30px}.lock{max-width:100%;height:auto}
.tag{margin:16px 0 0;font-size:13.5px}.links{margin:8px 0 0;font-size:12px}
.strip{display:grid;grid-template-columns:1fr 1fr;border:1px solid #8b949e55;border-top:0;border-radius:0 0 12px 12px;overflow:hidden}
.cell{display:flex;align-items:center;justify-content:center;gap:24px;padding:18px 12px}
dl{display:grid;grid-template-columns:1fr 1fr;gap:8px 24px;margin:16px 0 0;font-size:14px}dt{font-weight:600}dd{margin:0}
@media(max-width:560px){.grid{grid-template-columns:1fr 1fr}.pair,dl{grid-template-columns:1fr}.cell{gap:10px;padding:16px 6px}}
"""
(HERE / "01-directions.html").write_text(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    f"<title>LUT Builder logo directions, round 1</title><style>{CSS}</style><body>"
    f'<nav class="grid" aria-label="All eight directions">{grid}</nav>{"".join(card(*d) for d in D)}</body></html>',
    encoding="utf-8",
)

# Enlarged proof sheet for checking the drawing, kept out of the repository.
(CACHE / "proof.html").write_text(
    f"<!doctype html><html><style>{CSS}.p{{display:grid;grid-template-columns:repeat(4,1fr)}}.p div{{padding:24px}}</style><body>"
    + "".join(
        f'<div class="p {c}" style="{t}">'
        + "".join(f"<div>{mark(k, 220)}</div>" for k in MARKS)
        + "</div>"
        for c, t in (("light", LIGHT), ("black", WHITE))
    )
    + f'<div class="light" style="{LIGHT}">{lockup("G")}</div></body></html>',
    encoding="utf-8",
)
