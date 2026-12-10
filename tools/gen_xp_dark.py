"""Writes the dark pastel Windows XP themes ui/themes/xp-<name>.css from ONE shared template (tools/xp_dark.template.css)
plus a palette per variant: each file = a header + its variables block (.ec, .ecm, ... { --xd-*: ... }) + the template.

  python -I tools/gen_xp_dark.py          write the files and print the contrast table
  python -I tools/gen_xp_dark.py --check  only check: exit 1 if a file is stale or a text pair is below its minimum

Edit the template or the palettes below, never the generated files. Contrast pairs are checked against the plain
background AND the background lightened by the film grain at its peak (a white speck at --xd-grain alpha), so the
grain never takes body text under 4.5:1 (icons / large title text: 3:1).
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "tools" / "xp_dark.template.css"
OUT = ROOT / "ui" / "themes"


def rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def hexc(c):
    return "#" + "".join(f"{max(0, min(255, round(v))):02x}" for v in c)


def mix(a, b, t):
    """a -> b by t (0..1), in sRGB like CSS color-mix(in srgb)"""
    a, b = rgb(a), rgb(b)
    return hexc([x + (y - x) * t for x, y in zip(a, b)])


def lum(h):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (ch(v) for v in rgb(h))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contrast(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


# ---- palettes: a few seeds per variant; the rest is derived in palette() ----
# bg = the darkest base, deep = the title bar's left (dark) end, pastel = the accent (title's right end, links, names,
# selected things), glow = the hover glow (XP's orange), send = the «Отправить» / ✳ Start button, rose = ✕ close.
VARIANTS = {
    "xp-lavender": dict(title="XP Лаванда", about="deep plum → soft lavender, butter-yellow glow",
                        bg="#17131f", deep="#3b2a5c", pastel="#c8b6f2", glow="#f3d79e", send="#a6e3c0", rose="#e8a0ac"),
    "xp-peach": dict(title="XP Персик", about="charcoal → dusty peach, butter glow",
                     bg="#181514", deep="#3d302c", pastel="#f2bfa4", glow="#f5dd9c", send="#a9e2c2", rose="#e99aa5"),
    "xp-mint": dict(title="XP Мята", about="night teal → mint, butter glow",
                    bg="#0f1a1b", deep="#163a3b", pastel="#a5e3cc", glow="#f2db9c", send="#b7ecc9", rose="#eca3ad"),
    "xp-powder": dict(title="XP Пудра", about="dark slate → powder blue, peach glow",
                      bg="#12161f", deep="#22314d", pastel="#a9c7ec", glow="#f4c7a6", send="#a8e2c4", rose="#e9a0ab"),
}
GRAIN_ALPHA = 0.06  # the film grain's peak alpha (white / black specks of a static fractal noise)


def palette(s):
    bg, deep, pastel, glow, send, rose = s["bg"], s["deep"], s["pastel"], s["glow"], s["send"], s["rose"]
    p = {}
    p["bg"] = bg
    p["deep"] = deep
    p["pastel"] = pastel
    p["glow"] = glow
    p["glow-soft"] = mix(glow, "#ffffff", 0.35)
    p["glow-deep"] = mix(glow, "#000000", 0.25)
    p["mid"] = mix(deep, pastel, 0.5)
    p["panel"] = mix(bg, deep, 0.42)            # window body, tabs row, composer
    p["panel-hi"] = mix(bg, deep, 0.62)
    p["panel-lo"] = mix(bg, deep, 0.25)
    p["feed1"] = mix(bg, deep, 0.22)            # feed pane gradient
    p["feed2"] = mix(bg, "#000000", 0.18)
    p["card"] = mix(mix(bg, deep, 0.3), pastel, 0.05)
    p["card2"] = mix(mix(bg, deep, 0.22), pastel, 0.03)
    p["card-line"] = mix(p["card"], pastel, 0.2)
    p["card-line-hi"] = mix(p["card"], pastel, 0.36)
    p["mine"] = mix(p["card"], pastel, 0.11)
    p["mine2"] = mix(p["card2"], pastel, 0.07)
    p["mine-line"] = mix(p["card"], pastel, 0.42)
    p["fg"] = mix("#ffffff", pastel, 0.12)      # body text
    p["fg-strong"] = mix("#ffffff", pastel, 0.05)
    p["muted"] = mix(mix("#ffffff", pastel, 0.3), bg, 0.27)
    p["faint"] = mix(p["muted"], bg, 0.3)       # disabled / decorations (not text that must be read)
    p["accent"] = pastel                        # links, names, selected
    p["accent-hi"] = mix(pastel, "#ffffff", 0.35)
    p["accent-bg"] = mix(p["card"], pastel, 0.18)
    p["on"] = mix(deep, "#000000", 0.55)        # text on pastel fills
    p["face1"] = mix(p["panel"], pastel, 0.24)  # buttons: glossy dark faces
    p["face2"] = mix(p["panel"], pastel, 0.13)
    p["face3"] = mix(p["panel"], "#000000", 0.08)
    p["face-line"] = mix(p["panel"], pastel, 0.42)
    p["face-down1"] = mix(p["panel"], "#000000", 0.3)
    p["face-down2"] = mix(p["panel"], pastel, 0.06)
    p["field"] = mix(bg, "#000000", 0.3)
    p["field-line"] = mix(p["panel"], pastel, 0.34)
    p["placeholder"] = mix(p["muted"], p["field"], 0.12)
    p["title-fg"] = mix("#ffffff", pastel, 0.08)
    p["title-shadow"] = mix(deep, "#000000", 0.6)
    p["frame-l"] = mix(deep, "#000000", 0.1)
    p["frame-r"] = mix(deep, pastel, 0.55)
    p["title-a"] = mix(deep, "#000000", 0.08)
    p["title-b"] = deep
    p["title-s"] = mix(deep, pastel, 0.25)        # where a narrow (S) window's title text ends
    p["title-c"] = mix(deep, pastel, 0.6)
    p["title-d"] = mix(deep, pastel, 0.9)
    p["cap1"] = mix(deep, pastel, 0.22)         # caption buttons ⧉ ⛶ (white glyph)
    p["cap2"] = mix(deep, pastel, 0.42)
    p["cap3"] = mix(deep, pastel, 0.7)
    p["rose1"] = mix(rose, "#5a1a24", 0.55)     # ✕ (white glyph)
    p["rose2"] = mix(rose, "#5a1a24", 0.36)
    p["rose3"] = mix(rose, "#ffffff", 0.25)
    p["rose-line"] = mix(rose, "#000000", 0.55)
    p["send1"] = mix(send, "#ffffff", 0.45)     # «Отправить» / ✳: pastel Start button, dark glyph
    p["send2"] = send
    p["send3"] = mix(send, "#000000", 0.16)
    p["send4"] = mix(send, "#000000", 0.3)
    p["send-line"] = mix(send, "#000000", 0.55)
    p["send-fg"] = mix(send, "#000000", 0.82)
    p["ok"] = mix(send, "#ffffff", 0.1)
    p["warn"] = glow
    p["err"] = mix(rose, "#ffffff", 0.15)
    p["balloon1"] = mix(glow, "#ffffff", 0.62)  # XP info balloons / toasts: pastel butter, dark text
    p["balloon2"] = mix(glow, "#ffffff", 0.4)
    p["balloon-fg"] = mix(glow, "#000000", 0.84)
    p["balloon-muted"] = mix(glow, "#000000", 0.62)
    p["balloon-line"] = mix(glow, "#000000", 0.5)
    p["thumb1"] = mix(p["panel"], pastel, 0.42)
    p["thumb2"] = mix(p["panel"], pastel, 0.28)
    p["thumb-grip"] = mix(pastel, "#ffffff", 0.4)
    p["track1"] = mix(bg, "#000000", 0.25)
    p["track2"] = mix(bg, deep, 0.3)
    p["arrow"] = mix(pastel, "#ffffff", 0.25)
    p["bar1"] = mix(send, "#ffffff", 0.4)       # progress blocks
    p["bar2"] = send
    p["bar3"] = mix(send, "#000000", 0.2)
    return p


NOISE = ("<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='g' x='0' y='0'>"
         "<feTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='3' stitchTiles='stitch'/>"
         "<feColorMatrix type='saturate' values='0'/><feComponentTransfer>"
         "<feFuncR type='linear' slope='5' intercept='-2'/><feFuncG type='linear' slope='5' intercept='-2'/>"
         "<feFuncB type='linear' slope='5' intercept='-2'/><feFuncA type='linear' slope='0' intercept='{a}'/>"
         "</feComponentTransfer></filter><rect width='100%' height='100%' filter='url(#g)'/></svg>")


def data_uri(svg):
    return 'url("data:image/svg+xml,' + svg.replace("%", "%25").replace("#", "%23").replace("<", "%3C").replace(">", "%3E").replace('"', "'") + '")'


def arrow(path, w, h, color):
    return data_uri(f"<svg xmlns='http://www.w3.org/2000/svg' width='{w}' height='{h}'><path d='{path}' fill='none' stroke='{color}' stroke-width='2'/></svg>")


def variables(p):
    lines = [f"  --xd-{k}: {v};" for k, v in p.items()]
    lines.append(f"  --xd-grain: {data_uri(NOISE.format(a=GRAIN_ALPHA))};")
    lines.append(f"  --xd-grain-soft: {data_uri(NOISE.format(a=round(GRAIN_ALPHA * 0.6, 3)))};")
    a = p["arrow"]
    lines.append(f"  --xd-arrow-up: {arrow('M1 5l3.5-3.5L8 5', 9, 6, a)};")
    lines.append(f"  --xd-arrow-down: {arrow('M1 1l3.5 3.5L8 1', 9, 6, a)};")
    lines.append(f"  --xd-arrow-left: {arrow('M5 1L1.5 4.5 5 8', 6, 9, a)};")
    lines.append(f"  --xd-arrow-right: {arrow('M1 1l3.5 3.5L1 8', 6, 9, a)};")
    return ".ec, .ecm, .ecm-toast, .ecm-light, [data-ec-draw] {\n" + "\n".join(lines) + "\n}\n"


def render(name, s):
    p = palette(s)
    head = (f"/* {s['title']}: a dark pastel Windows XP theme ({s['about']}), film grain + gradients.\n"
            f"   GENERATED by tools/gen_xp_dark.py from tools/xp_dark.template.css: edit those, then run\n"
            f"   `python -I tools/gen_xp_dark.py`. The template's XP look follows ui/themes/winxp.css (XP.css credits there). */\n")
    return head + variables(p) + "\n" + TEMPLATE.read_text(encoding="utf-8")


# (foreground key, background key, minimum, what): text 4.5, icons / bold 13px+ title text 3
PAIRS = [
    ("fg", "card", 4.5, "post text"), ("fg", "mine", 4.5, "own post text"), ("fg", "feed1", 4.5, "feed text"),
    ("muted", "card", 4.5, "time / (ты) on a post"), ("muted", "mine", 4.5, "muted on own post"),
    ("muted", "panel", 4.5, "muted on window"), ("muted", "panel-hi", 4.5, "muted on window top"),
    ("accent", "card", 4.5, "names / links on a post"), ("accent", "mine", 4.5, "names on own post"),
    ("accent", "panel", 4.5, "links on window"), ("fg", "panel-hi", 4.5, "tabs row text"),
    ("fg", "face1", 4.5, "button text (top)"), ("fg", "face2", 4.5, "button text"), ("fg", "face-down2", 4.5, "pressed button"),
    ("fg", "field", 4.5, "input text"), ("placeholder", "field", 4.5, "input placeholder"),
    ("on", "pastel", 4.5, "dark text on pastel (menu hover, selected)"), ("on", "accent-hi", 4.5, "dark text on light pastel"),
    ("send-fg", "send1", 4.5, "«Отправить» glyph (top)"), ("send-fg", "send3", 4.5, "«Отправить» glyph (bottom)"),
    ("title-fg", "title-a", 4.5, "title «Claude» text"), ("title-fg", "title-b", 4.5, "title text on deep"), ("title-fg", "title-s", 3, "title text end, narrow window (bold 13px)"),
    ("#ffffff", "cap2", 3, "⧉ ⛶ glyph"), ("#ffffff", "rose1", 3, "✕ glyph (bottom-right)"), ("#ffffff", "rose2", 3, "✕ glyph (middle)"),
    ("balloon-fg", "balloon2", 4.5, "balloon / toast text"), ("balloon-muted", "balloon2", 4.5, "toast time"),
    ("ok", "card", 3, "status dots"), ("err", "card", 4.5, "error text"), ("err", "panel", 4.5, "error text on window"),
    ("glow", "card", 4.5, "link hover"),
]


def check(name, p):
    bad = []
    rows = []
    for fgk, bgk, need, what in PAIRS:
        f = fgk if fgk.startswith("#") else p[fgk]
        b = bgk if bgk.startswith("#") else p[bgk]
        c = contrast(f, b)
        # the grain's worst speck: dark backgrounds get lighter (white noise), light fills get darker
        worst_b = mix(b, "#ffffff", GRAIN_ALPHA) if lum(b) < lum(f) else mix(b, "#000000", GRAIN_ALPHA)
        cg = contrast(f, worst_b)
        ok = min(c, cg) >= need
        rows.append(f"  {'OK ' if ok else 'LOW'} {c:5.2f} (grain {cg:5.2f}) >= {need:<3} {what}: {f} on {b}")
        if not ok:
            bad.append(what)
    return bad, rows


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    only_check = "--check" in sys.argv[1:]
    failed = False
    for name, s in VARIANTS.items():
        p = palette(s)
        bad, rows = check(name, p)
        print(f"{name} ({s['title']}):")
        print("\n".join(rows))
        css = render(name, s)
        path = OUT / f"{name}.css"
        if only_check:
            if not path.is_file() or path.read_text(encoding="utf-8") != css:
                print(f"  STALE {path.relative_to(ROOT)}: run python -I tools/gen_xp_dark.py")
                failed = True
        else:
            path.write_bytes(css.encode("utf-8"))
            print(f"  wrote {path.relative_to(ROOT)} ({len(css)} chars)")
        if bad:
            failed = True
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
