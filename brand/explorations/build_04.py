# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools", "brotli"]
# ///
"""Round 4: colour. Symbol A1, Rubik and the lockup are locked. Run: uv run build_04.py <font-cache-dir>"""

import build_01 as b
import build_03 as t  # also rewrites the earlier boards, unchanged

LIGHT_BG, DARK_BG = "#ffffff", "#0d1117"
# code, name, light (shadow, middle, highlight, name, link), dark (same), idea, strength, risk
P = [
    (
        "P1",
        "Exposure Scale",
        ("#2F55D4", "#128A62", "#DB7A06", "#17191E", "#2F55D4"),
        ("#7C9BFF", "#3CCB97", "#FFB545", "#F5F6F8", "#8FAAFF"),
        "Blue, green, orange: under, right and over, in the order false color usually runs.",
        "Says false color at once, and leaves out the red and purple your app uses for warnings.",
        "The most colourful, beside an app that is deliberately neutral.",
    ),
    (
        "P2",
        "Lit Band",
        ("#3A3F4A", "#868C98", "#DB7A06", "#17191E", "#A65A00"),
        ("#6F7683", "#AEB4BF", "#FFB545", "#F5F6F8", "#FFB545"),
        "Two grays and one lit band, like a gray picture with one zone picked out.",
        "Fits your neutral workspace, and one accent is easy to use everywhere.",
        "Loses the many-colours idea. Gray and orange is a familiar pairing.",
    ),
    (
        "P3",
        "Monitor Teal",
        ("#0F4650", "#1F7A85", "#2E9AA6", "#102A30", "#1F7A85"),
        ("#3F8C97", "#6FC3CC", "#C3E9EE", "#F0F8F9", "#7CCBD3"),
        "One teal in three steps, taken from the first badge in your README.",
        "Calm and unified, and it builds on a colour you already use.",
        "It shows brightness only, so it could belong to any software.",
    ),
    (
        "P4",
        "Heat",
        ("#4B3FC4", "#BC3B8A", "#DE6A14", "#1E1A33", "#4B3FC4"),
        ("#978CFF", "#F07FBF", "#FFA35C", "#F8F6FF", "#A79DFF"),
        "Indigo, magenta, orange, like a heat map.",
        "The warmest and most eye-catching.",
        "Suggests temperature, and these hues are common in app icons.",
    ),
    (
        "P5",
        "Grayscale",
        ("#17191E", "#5F646E", "#8A8F99", "#17191E", "#17191E"),
        ("#737A85", "#B9BEC6", "#F5F6F8", "#F5F6F8", "#F5F6F8"),
        "Only grays, like the picture before your LUT is applied.",
        "Never competes with the colours people are editing.",
        "Leaves colour out of a tool that is about colour, and it is easy to overlook.",
    ),
    (
        "P6",
        "Clear Day",
        ("#1D3F8F", "#0E80B0", "#728F00", "#12203D", "#0E6F99"),
        ("#6C93F5", "#45C3EE", "#C4E34F", "#F3F8FF", "#62CDF1"),
        "Navy, sky blue, lime: a cool set with a bright end.",
        "Fresh, and unlike the orange and blue common in video software.",
        "Lime turns olive on white, which looks less clean.",
    ),
]


def lum(c):
    v = [int(c[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    v = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v]
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]


def contrast(a, c):
    hi, lo = sorted((lum(a), lum(c)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


for row in P:  # bands need 3:1 as graphics, the name and links 4.5:1 as text
    for colours, bg in ((row[2], LIGHT_BG), (row[3], DARK_BG)):
        for c, need in zip(colours, (3, 3, 3, 4.5, 4.5), strict=True):
            assert contrast(c, bg) >= need, (
                f"{row[0]} {c} on {bg}: {contrast(c, bg):.2f}"
            )


def theme(c):
    return f"--c1:{c[0]};--c2:{c[1]};--c3:{c[2]};--ink:{c[3]};--accent:{c[4]}"


def card(code, name, light, dark, idea, good, risk):
    def swatches(cls, c):
        chips = "".join(
            f'<span><i style="background:{x}"></i>{x}</span>' for x in c[:3]
        )
        return (
            f'<div class="cell {cls}" style="{theme(c)}"><span class="avatar">{t.sym(60)}</span><span class="tile">{t.sym(48)}</span>'
            f'{t.sym(24)}{t.sym(16)}<div class="chips">{chips}</div></div>'
        )

    return (
        f'<section id="{code}"><h2><span>{code}</span>{name}</h2><p class="idea">{idea}</p>'
        f'<div class="pair">{t.setting("T3", True, "light", theme(light))}{t.setting("T3", True, "dark", theme(dark))}</div>'
        f'<div class="strip">{swatches("light", light)}{swatches("dark", dark)}</div>'
        f"<dl><div><dt>Why it works</dt><dd>{good}</dd></div><div><dt>Watch out for</dt><dd>{risk}</dd></div></dl></section>"
    )


CSS = (
    t.CSS
    + """
.links b{color:var(--accent)}.cell{gap:16px}
.chips{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 14px;width:100%;font:11px ui-monospace,monospace}.chips span{display:inline-flex;align-items:center;gap:6px}
.chips i{width:14px;height:14px;border-radius:4px}
.row{display:grid;grid-template-columns:1fr 1fr}.row div{padding:18px 20px;min-width:0}.row+.row{border-top:1px solid #8b949e40}
.all{border:1px solid #8b949e55;border-radius:12px;overflow:hidden}.row b{display:block;margin-bottom:10px;font-size:13px}.row .light b{color:#1f2328}.row .dark b{color:#f0f6fc}
@media(max-width:560px){.row div{padding:16px 10px}}
"""
)
grid = "".join(
    f'<div class="row"><div class="light" style="{theme(p[2])}"><b>{p[0]} {p[1]}</b>{t.lockup("T3", 50)}</div>'
    f'<div class="dark" style="{theme(p[3])}"><b aria-hidden="true">{p[0]}</b>{t.lockup("T3", 50, label=False)}</div></div>'
    for p in P
)
(b.HERE / "04-colour.html").write_text(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    f'<title>LUT Builder colour, round 4</title><style>{CSS}</style><body><div class="all">{grid}</div>{"".join(card(*p) for p in P)}</body></html>',
    encoding="utf-8",
)
