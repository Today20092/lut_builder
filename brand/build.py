# /// script
# requires-python = ">=3.11"
# dependencies = ["pillow>=11", "resvg-py>=0.2"]
# ///
"""Build every LUT Builder brand file from the locked artwork. Run: uv run brand/build.py"""

import io
import json
import shutil
from math import sqrt
from pathlib import Path

import resvg_py
from PIL import Image

HERE = Path(__file__).parent
PATHS = json.loads((HERE / "paths.json").read_text(encoding="utf-8"))
WORD, TAGLINE = PATHS["wordmark"], PATHS["tagline"]
NAME = "LUT Builder"

# Shadow band, middle band, highlight band, lettering.
LIGHT = ("#2F55D4", "#128A62", "#DB7A06", "#17191E")
DARK = ("#7C9BFF", "#3CCB97", "#FFB545", "#F5F6F8")
THEMES = {
    "color": LIGHT,
    "reverse": DARK,
    "black": ("#000",) * 4,
    "white": ("#fff",) * 4,
}
TILE = "#17191E"  # behind avatars, app icons and social images, always with DARK


def band(x0, x1, big, r):
    """Outline of one slice of a circle about (48, 48), between x0 and x1, with corners of radius r."""
    inner = big - r
    xa, xb = x0 + r, x1 - r

    def corner(x, bottom):
        """Where the corner meets the straight side (y) and the circle (x, y)."""
        dy = sqrt(inner**2 - (x - 48) ** 2) * (1 if bottom else -1)
        return (
            f"{48 + dy:.2f}",
            f"{48 + (x - 48) * big / inner:.2f} {48 + dy * big / inner:.2f}",
        )

    small, large = f"A{r:g} {r:g} 0 0 1", f"A{big:g} {big:g} 0"
    left, right = x0 <= 48 - big, x1 >= 48 + big
    if not right:
        (ty, t), (by, bt) = corner(xb, False), corner(xb, True)
        side = f"{small} {x1:g} {ty}V{by}{small} {bt}"
        if left:
            return f"M{t}{side}{large} {int(xb > 48)} 1 {t}Z"
    (ty2, t2), (by2, b2) = corner(xa, False), corner(xa, True)
    start = f"M{x0:g} {ty2}{small} {t2}"
    end = f"{small} {x0:g} {by2}Z"
    if right:
        return f"{start}{large} {int(xa < 48)} 1 {b2}{end}"
    return f"{start}{large} 0 1 {t}{side}{large} 0 1 {b2}{end}"


REGULAR = [band(10, 24, 38, 2.5), band(30, 50, 38, 2.5), band(56, 86, 38, 2.5)]
# For 24 px and below: a larger circle, a wider shadow band, and edges that land on whole pixels at 16 px.
SMALL = [band(6, 24, 42, 2), band(30, 54, 42, 2), band(60, 90, 42, 2)]


def symbol(colours, bands=REGULAR):
    return "".join(
        f'<path fill="{c}" d="{d}"/>' for c, d in zip(colours, bands, strict=False)
    )


def place(body, x, y, k=1.0):
    return f'<g transform="translate({x:.2f} {y:.2f}) scale({k:.4f})">{body}</g>'


def svg(body, w, h, title=NAME):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}" width="{w:g}" height="{h:g}" role="img">'
        f"<title>{title}</title>{body}</svg>\n"
    )


LEFT, TOP, RIGHT, BOTTOM = WORD["box"]
CAP = WORD["cap"]
WORD_W, WORD_H = round(RIGHT - LEFT, 2), round(BOTTOM - TOP, 2)


def wordmark(colours):
    """The name, with its top left corner at 0, 0."""
    return place(f'<path fill="{colours[3]}" d="{WORD["d"]}"/>', -LEFT, -TOP)


def lockup(colours):
    """Symbol beside the name. Returns (body, width, height)."""
    size = CAP * 1.16  # the circle is a little taller than the capitals
    k, gap, h = size / 76, CAP * 0.34 + LEFT, max(size, WORD_H)
    middle = -TOP - CAP / 2  # of the capitals, inside the wordmark
    y = max(size / 2, middle)
    body = place(symbol(colours), -10 * k, y - 48 * k, k) + place(
        wordmark(colours), size + gap, y - middle
    )
    return (
        body,
        round(size + gap + WORD_W, 2),
        round(max(h, y + size / 2, y - middle + WORD_H), 2),
    )


def stacked(colours):
    """Symbol above the name. Returns (body, width, height)."""
    size, gap = CAP * 2.6, CAP * 0.6
    k = size / 76
    body = place(symbol(colours), WORD_W / 2 - 48 * k, -10 * k, k) + place(
        wordmark(colours), 0, size + gap
    )
    return body, WORD_W, round(size + gap + WORD_H, 2)


def tile(size, share, colours=DARK, background=TILE):
    """The symbol centred on a square, its circle filling `share` of the width."""
    k = size * share / 76
    fill = (
        f'<path fill="{background}" d="M0 0H{size}V{size}H0Z"/>' if background else ""
    )
    return svg(
        fill + place(symbol(colours), size / 2 - 48 * k, size / 2 - 48 * k, k),
        size,
        size,
    )


def social(w, h):
    body, lw, lh = lockup(DARK)
    k = w * 0.74 / lw
    a, t, c, b = TAGLINE["box"]
    tk = w * 0.74 / (c - a)  # the line is as wide as the logo
    return svg(
        f'<path fill="{TILE}" d="M0 0H{w}V{h}H0Z"/>'
        + place(body, w * 0.13, h * 0.45 - lh * k / 2, k)
        + place(
            f'<path fill="#B9BEC6" d="{TAGLINE["d"]}"/>', w * 0.13 - a * tk, h * 0.7, tk
        ),
        w,
        h,
        f"{NAME}. {TAGLINE['text']}",
    )


def save_svg(path, text):
    target = HERE / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8", newline="\n")


def png(text, width):
    return Image.open(
        io.BytesIO(bytes(resvg_py.svg_to_bytes(svg_string=text, width=width)))
    ).convert("RGBA")


def save_png(path, text, width, opaque=False):
    target = HERE / path
    target.parent.mkdir(parents=True, exist_ok=True)
    image = png(text, width)
    (image.convert("RGB") if opaque else image).save(target, optimize=True)


for kind, colours in THEMES.items():
    files = {
        "symbol": svg(symbol(colours), 96, 96),
        "symbol-small": svg(symbol(colours, SMALL), 96, 96),
        "wordmark": svg(wordmark(colours), WORD_W, WORD_H),
        "lockup": svg(*lockup(colours)),
        "stacked": svg(*stacked(colours)),
    }
    for name, text in files.items():
        save_svg(f"svg/{name}-{kind}.svg", text)
        if name != "symbol-small":
            save_png(f"png/{name}-{kind}.png", text, 1024 if name == "symbol" else 1600)

# The browser tab icon follows the light or dark theme. The .ico is the fallback.
dark_rules = "".join(
    f"path:nth-of-type({i}){{fill:{c}}}" for i, c in enumerate(DARK[:3], 1)
)
favicon = svg(
    f"<style>@media(prefers-color-scheme:dark){{{dark_rules}}}</style>"
    + symbol(LIGHT, SMALL),
    96,
    96,
)
save_svg("icons/favicon.svg", favicon)
sizes = [png(svg(symbol(LIGHT, SMALL), 96, 96), s) for s in (48, 32, 16)]
sizes[0].save(
    HERE / "icons/favicon.ico", sizes=[i.size for i in sizes], append_images=sizes[1:]
)

# App icons. Platforms crop these, so the symbol stays inside the safe centre.
app, inset = tile(512, 0.66), tile(512, 0.56)
save_png("icons/apple-touch-icon.png", app, 180, opaque=True)
save_png("icons/icon-192.png", app, 192, opaque=True)
save_png("icons/icon-512.png", app, 512, opaque=True)
save_png("icons/icon-maskable-512.png", inset, 512, opaque=True)
save_png("icons/ios-1024.png", app, 1024, opaque=True)
for layer, text in {
    "foreground": tile(108, 0.5, background=None),
    "background": svg(f'<path fill="{TILE}" d="M0 0H108V108H0Z"/>', 108, 108),
    "monochrome": tile(108, 0.5, ("#fff",) * 4, None),
}.items():
    save_svg(f"icons/android-{layer}.svg", text)
    save_png(f"icons/android-{layer}.png", text, 432)

avatar = tile(512, 0.62)
save_svg("svg/avatar.svg", avatar)
save_png("png/avatar.png", avatar, 1024, opaque=True)
for name, w, h in (("social-github", 1280, 640), ("social", 1200, 630)):
    save_svg(f"svg/{name}.svg", social(w, h))
    save_png(f"png/{name}.png", social(w, h), w, opaque=True)
    assert Image.open(HERE / f"png/{name}.png").size == (w, h)

assert Image.open(HERE / "icons/favicon.ico").info["sizes"] == {
    (16, 16),
    (32, 32),
    (48, 48),
}
assert not [
    p for p in HERE.glob("*/*.svg") if "<text" in p.read_text(encoding="utf-8")
], "lettering must be outlines"

# The app and the manual serve their own copies of the browser and home screen icons.
for public in ("frontend/public", "frontend/manual/public"):
    for name in ("favicon.svg", "favicon.ico", "apple-touch-icon.png"):
        shutil.copyfile(HERE / "icons" / name, HERE.parent / public / name)
