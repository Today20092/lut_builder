# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools", "brotli"]
# ///
"""Round 2: variations of A, Banded Lens. Run: uv run build_02.py <font-cache-dir>"""

from math import sqrt

import build_01 as b  # also rewrites board 1, unchanged

R = 38


def band(cls, x0, x1, r=2.5):
    """The slice of the circle between x0 and x1, with corners rounded by r."""
    rad, xa, xb = R - r, max(x0 + r, 48 - R + r), min(x1 - r, 48 + R - r)
    ya, yb = (sqrt(max(rad**2 - (x - 48) ** 2, 0)) for x in (xa, xb))
    if x0 <= 48 - R:  # left cap
        d = f"M{xb:.2f} {48 - yb:.2f}V{48 + yb:.2f}A{rad:g} {rad:g} 0 {int(xb > 48)} 1 {xb:.2f} {48 - yb:.2f}Z"
    elif x1 >= 48 + R:  # right cap
        d = f"M{xa:.2f} {48 - ya:.2f}A{rad:g} {rad:g} 0 {int(xa < 48)} 1 {xa:.2f} {48 + ya:.2f}Z"
    else:
        d = (
            f"M{xa:.2f} {48 - ya:.2f}A{rad:g} {rad:g} 0 0 1 {xb:.2f} {48 - yb:.2f}V{48 + yb:.2f}"
            f"A{rad:g} {rad:g} 0 0 1 {xa:.2f} {48 + ya:.2f}Z"
        )
    return b.soft(cls, d, r)


A0 = b.MARKS["A"]
MARKS = {
    "A0": A0,
    "A1": band("c1", 10, 24) + band("c2", 30, 50) + band("c3", 56, 86),
    "A2": band("c1", 10, 32, 8) + band("c2", 38, 58, 8) + band("c3", 64, 86, 8),
    "A3": band("c1", 10, 28) + band("c2", 39, 57) + band("c3", 68, 86),
    "A4": band("c1", 10, 37) + band("c3", 43, 86),
    "A5": f'<g transform="rotate(28 48 48)">{A0}</g>',
    "A6": f'<g transform="translate(0 4)">{band("c1", 10, 32)}<g transform="translate(0 -8)">{band("c2", 38, 58)}</g>{band("c3", 64, 86)}</g>',
}
D = [
    (
        "A0",
        "Original",
        "The mark you picked, unchanged, for comparison.",
        "Balanced and calm.",
        "The most generic: equal stripes in a circle.",
    ),
    (
        "A1",
        "Growing Bands",
        "Proportion changed. Each band is wider than the last, as light builds from shadow to highlight.",
        "Gives the circle a direction and a reason for its stripes.",
        "The thin left band is the first thing to weaken at 16 px.",
    ),
    (
        "A2",
        "Soft Bands",
        "Corner softness changed. Every corner is fully rounded.",
        "The friendliest, and the closest to your rounded controls.",
        "The circle starts to break into three separate pills.",
    ),
    (
        "A3",
        "Open Bands",
        "Spacing changed. The gaps are almost twice as wide.",
        "The clearest gaps at 16 px and in one colour.",
        "Lighter overall, and it holds together less as one lens.",
    ),
    (
        "A4",
        "Two Bands",
        "Number of pieces changed. One cut, set off centre.",
        "The simplest and boldest. It is hard to draw it wrong.",
        "Two parts suggest a split or a pie chart more than exposure bands.",
    ),
    (
        "A5",
        "Tilted Bands",
        "Rotation changed. The same mark turned 28 degrees.",
        "Has energy, and looks less like a flag or a ball.",
        "Loses the link to the upright bands in your editor.",
    ),
    (
        "A6",
        "Moved Band",
        "Position changed. The middle band slides up, as if you were dragging it.",
        "Shows that you set the bands, which makes it the most specific to LUT Builder.",
        "The broken outline is less tidy in a small round avatar.",
    ),
]

b.MARKS.clear()
b.MARKS.update(MARKS)
grid = "".join(
    f'<a href="#{d[0]}" class="light" style="{b.LIGHT}">{b.mark(d[0], 80)}<span><b>{d[0]}</b> {d[1]}</span></a>'
    for d in D
)
(b.HERE / "02-variations.html").write_text(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    f"<title>LUT Builder logo variations, round 2</title><style>{b.CSS}</style><body>"
    f'<nav class="grid" aria-label="Original and six variations">{grid}<div class="light"></div></nav>{"".join(b.card(*d) for d in D)}</body></html>',
    encoding="utf-8",
)
(b.CACHE / "proof2.html").write_text(
    f"<!doctype html><html><style>{b.CSS}.p{{display:grid;grid-template-columns:repeat(4,1fr)}}.p div{{padding:24px}}</style><body>"
    + "".join(
        f'<div class="p {c}" style="{t}">'
        + "".join(f"<div>{b.mark(k, 180)}{b.mark(k, 16)}</div>" for k in MARKS)
        + "</div>"
        for c, t in (("light", b.LIGHT), ("black", b.WHITE))
    )
    + "</body></html>",
    encoding="utf-8",
)
