# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools", "brotli"]
# ///
"""Round 3: system and type. The symbol is locked to A1. Run: uv run build_03.py <font-cache-dir>"""

import build_01 as b
import build_02 as v  # both also rewrite their own boards, unchanged

SYMBOL = v.MARKS["A1"]
X_HEIGHT = 50  # every face is scaled to this, so only the shapes differ

# code, family, weight, tracking, note, strength, risk
TYPES = [
    (
        "T1",
        "Roboto",
        600,
        -0.02,
        "The typeface your app and workspace already use.",
        "The logo and the interface match with no extra work.",
        "So familiar that it adds no character.",
    ),
    (
        "T2",
        "Barlow",
        600,
        -0.01,
        "Slightly narrow and plain, drawn from road signs and number plates.",
        "Feels like the lettering on equipment, and it stays light beside the symbol.",
        "A little stiff next to the round symbol.",
    ),
    (
        "T3",
        "Rubik",
        600,
        -0.02,
        "Sturdy letters with slightly rounded corners.",
        "Its corners match the softened corners of the bands.",
        "The heaviest. It can overpower the symbol.",
    ),
    (
        "T4",
        "Gabarito",
        600,
        -0.01,
        "Round, compact and friendly.",
        "The most character, and its bowls echo the circle.",
        "The most casual. It suits a measuring tool less.",
    ),
    (
        "T5",
        "Figtree",
        700,
        -0.02,
        "The placeholder from the first two boards.",
        "Clean, open and easy to read when small.",
        "Common on software sites today.",
    ),
    (
        "T6",
        "Familjen Grotesk",
        600,
        -0.02,
        "Crisp, with a few unusual joins and cuts.",
        "Precise and a little unexpected.",
        "Its sharp details get lost below about 20 px.",
    ),
]


def use(code):
    _, b.FAMILY, b.WEIGHT, b.TRACK = next(t for t in TYPES if t[0] == code)[:4]
    b.FONT = b.font()


def word(text, code):
    """Outlined text at the shared x-height, baseline y=0. Returns (body, width, cap height)."""
    use(code)
    os2, upm = b.FONT["OS/2"], b.FONT["head"].unitsPerEm
    s = X_HEIGHT / (os2.sxHeight * 100 / upm)
    body, w = b.letters(text)
    return (
        f'<g transform="scale({s:.4f})">{body}</g>',
        w * s,
        os2.sCapHeight * 100 / upm * s,
    )


def lockup(code, height, text="LUT Builder", symbol=True, label=True):
    body, w, cap = word(text, code)
    x = 0
    if symbol:
        k = cap * 1.16 / 76  # the circle is a little taller than the capitals
        x = -(76 * k + cap * 0.34)
        body = (
            f'<g transform="translate({x - 10 * k:.2f} {-cap / 2 - 48 * k:.2f}) scale({k:.4f})">{SYMBOL}</g>'
            + body
        )
    box = f"{x - 2:.1f} -86 {w - x + 4:.1f} 110"
    return b.svg(
        body, box, (w - x + 4) * height / 110, height, text if label else None, "lock"
    )


def sym(size):
    return b.svg(SYMBOL, "0 0 96 96", size, size)


def setting(code, symbol, cls, theme):
    """README opening, app header and browser tab in one panel."""
    return (
        f'<div class="side {cls}" style="{theme}"><div class="tabbar"><span class="tab">{sym(16)}LUT Builder</span></div>'
        f'<div class="app">{lockup(code, 30, symbol=symbol)}<span class="btn">Export</span></div>'
        f'<div class="head">{lockup(code, 62, symbol=symbol)}{b.HEAD}</div></div>'
    )


def pair(code, symbol=True):
    return f'<div class="pair">{setting(code, symbol, "light", b.LIGHT)}{setting(code, symbol, "dark", b.DARK)}</div>'


def system(code, name, idea, symbol, good, risk):
    avatars = "".join(
        f'<div class="cell {c}" style="{t}"><span class="avatar">{sym(60)}</span><span class="tile">{sym(48)}</span>'
        f"{lockup(PICK, 24, symbol=symbol)}</div>"
        for c, t in (("light", b.LIGHT), ("dark", b.DARK))
    )
    return (
        f'<section id="{code}"><h2><span>{code}</span>{name}</h2><p class="idea">{idea}</p>{pair(PICK, symbol)}<div class="strip">{avatars}</div>'
        f"<dl><div><dt>Why it works</dt><dd>{good}</dd></div><div><dt>Watch out for</dt><dd>{risk}</dd></div></dl></section>"
    )


def face(code, family, weight, _track, note, good, risk):
    def small(cls, theme):
        sizes = "".join(lockup(code, h, label=False) for h in (30, 20))
        return f'<div class="cell {cls}" style="{theme}">{sizes}</div>'

    return (
        f'<section id="{code}"><h2><span>{code}</span>{family}</h2><p class="idea">{note}</p>{pair(code)}'
        f'<div class="strip">{small("light", b.BLACK)}{small("black", b.WHITE)}</div>'
        f"<dl><div><dt>Why it works</dt><dd>{good}</dd></div><div><dt>Watch out for</dt><dd>{risk}</dd></div></dl></section>"
    )


PICK = "T3"  # the recommended face, used to compare the two systems
CSS = (
    b.CSS
    + """
.part{margin:56px 0 0;font-size:26px;line-height:1.2}.part:first-child{margin-top:0}.part+p{margin:8px 0 18px;max-width:62ch}
.types{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:#d1d9e0;border:1px solid #d1d9e0;border-radius:12px;overflow:hidden}
.types a{display:grid;gap:12px;padding:26px 20px 14px;text-decoration:none;font-size:13px;color:#1f2328;min-width:0}.types a:focus-visible{outline:3px solid #2F55D4;outline-offset:-3px}
.app{display:flex;align-items:center;justify-content:space-between;padding:8px 14px;border-bottom:1px solid #8b949e40}
.btn{padding:5px 12px;border-radius:9px;font-size:12px;font-weight:600;background:#171717;color:#fff}.dark .btn{background:#ebebeb;color:#171717}
.avatar,.tile{display:grid;place-items:center;width:64px;height:64px;border:1px solid #8b949e55;flex:none}.avatar{border-radius:50%;width:72px;height:72px}.tile{border-radius:15px}
.cell{min-width:0;flex-wrap:wrap}.caps{display:grid;grid-template-columns:repeat(3,1fr);border:1px solid #d1d9e0;border-radius:12px;overflow:hidden}
.caps div{padding:22px 14px 14px;font-size:13px;color:#1f2328;min-width:0}.caps svg{margin-bottom:10px}
@media(max-width:560px){.caps{grid-template-columns:1fr}.types a{padding:20px 12px 12px}.strip{grid-template-columns:1fr}}
"""
)
types = "".join(
    f'<a href="#{t[0]}" class="light" style="{b.LIGHT}">{lockup(t[0], 52)}<span><b>{t[0]}</b> {t[1]}</span></a>'
    for t in TYPES
)
caps = "".join(
    f'<div class="light" style="{b.LIGHT}">{lockup(PICK, 40, text)}<b>{code}</b> {note}</div>'
    for code, text, note in (
        ("N1", "LUT Builder", "As the project is written today"),
        ("N2", "LUT builder", "Softer second word"),
        ("N3", "lut builder", "All lowercase"),
    )
)
(b.HERE / "03-system-and-type.html").write_text(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    f"<title>LUT Builder system and type, round 3</title><style>{CSS}</style><body>"
    f'<h1 class="part">Type</h1><p>Six open typefaces at the same x-height. The symbol and colours do not change.</p><nav class="types" aria-label="All six typefaces">{types}</nav>'
    f'<h1 class="part">Capitals</h1><p>Shown in {PICK}.</p><div class="caps">{caps}</div>'
    f'<h1 class="part">System</h1><p>Does the symbol sit beside the name, or only appear where the name does not fit? Shown in {PICK}.</p>'
    + system(
        "S1",
        "Together",
        "The symbol sits beside the name in the README, app header and social image. It appears alone in avatars and icons.",
        True,
        "The name is plain and shared with other projects, so the symbol does the work of setting yours apart.",
        "Takes more width in a phone header.",
    )
    + system(
        "S2",
        "Split",
        "The name alone wherever it fits. The symbol appears only in the browser tab, avatars and app icons.",
        False,
        "The quietest, and it leaves the most room in the app header.",
        "The name alone has nothing distinctive in it, and people may not connect the two.",
    )
    + '<h1 class="part">Each typeface in use</h1>'
    + "".join(face(*t) for t in TYPES)
    + "</body></html>",
    encoding="utf-8",
)
