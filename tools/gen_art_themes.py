"""Builds ui/themes/<name>.css of the 16 art looks from tools/art_themes/base.css (shared structure, --a-* tokens) and
tools/art_themes/<name>.css (the look: first the token block between /*VARS*/ and /*EXTRA*/, then its own rules).
Run: python -I tools/gen_art_themes.py [name ...]   (no names = all)"""
import re
import sys
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tools" / "art_themes"
OUT = ROOT / "ui" / "themes"


def build(name):
    base = (SRC / "base.css").read_text(encoding="utf-8")
    look = (SRC / f"{name}.css").read_text(encoding="utf-8")
    vars_, _, extra = look.partition("/*EXTRA*/")
    vars_ = vars_.replace("/*VARS*/", "").strip("\n")
    css = base.replace("/*VARS*/", vars_).replace("/*EXTRA*/", extra.strip("\n"))
    # url(@x.svg) -> an inline data URI of tools/art_themes/x.svg (animated widgets: SMIL in an SVG image runs as a CSS background)
    def inline(m):
        svg = (SRC / m.group(1)).read_text(encoding="utf-8")
        svg = re.sub(r"\s+", " ", re.sub(r"<!--.*?-->", "", svg, flags=re.S)).strip()
        return 'url("data:image/svg+xml,' + quote(svg, safe="/:=;,() '-._~!*") .replace('"', "%22").replace("#", "%23").replace("<", "%3C").replace(">", "%3E") + '")'
    css = re.sub(r"url\(@([\w.-]+\.svg)\)", inline, css)
    (OUT / f"{name}.css").write_text(css, encoding="utf-8")
    return len(css)


if __name__ == "__main__":
    names = sys.argv[1:] or sorted(f.stem for f in SRC.glob("*.css") if f.stem != "base")
    for n in names:
        print(n, build(n))
