"""Before / after numbers for cheap page scripts (docs/CHEAP_SCRIPTS.md). Tokens ~ chars / 4 (Cyrillic costs more).

  python -I tools/measure_cheap.py [path to AGENT_GUIDE.md]

1. Script size: the originals (bridge/page_scripts/cheap/before/: .js + the .css passed to script_save) vs the rewrites.
2. MCP schemas an agent loads with ToolSearch: the old tool set for a mod vs mod + look.
3. A modelled task «add a widget to GitHub, look at it, fix it twice» (3 save/run/look rounds), before vs after.
"""
import asyncio
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
CHEAP = ROOT / "bridge" / "page_scripts" / "cheap"
sys.path.insert(0, str(ROOT / "mcp"))
sys.argv = sys.argv[:1] + sys.argv[1:]


def tok(n_chars):
    return round(n_chars / 4)


def size(*paths):
    return sum(len(p.read_text(encoding="utf-8")) for p in paths if p.exists())


def image_tokens(w, h):
    """Claude: the long side is scaled to <= 1568 px, then about w*h/750 tokens."""
    k = min(1.0, 1568 / max(w, h))
    return round(w * k * h * k / 750)


def main():
    print("1. Script size (code + CSS, tokens ~ chars/4)")
    rows = [("github-aquarium-crab", ["github-aquarium-crab.js", "github-aquarium-crab.css"]),
            ("gmail-row-order", ["gmail-row-order.js"]),
            ("github-aquarium", ["github-aquarium.js", "github-aquarium.css"])]
    for sid, before in rows:
        b = size(*[CHEAP / "before" / f for f in before])
        a = size(CHEAP / f"{sid}.js")
        print(f"   {sid:22} {tok(b):5} -> {tok(a):5} tokens  ({100 * (b - a) / b:4.0f}% less; the CSS is in both)")

    import browser_elitra_mcp as M  # noqa: E402
    tools = {t.name: t for t in asyncio.run(M.mcp.list_tools())}

    def schema(*names):
        return sum(tok(len(t.name) + len(t.description or "") + len(json.dumps(t.inputSchema))) for n in names for t in [tools[n]])
    old_set, new_set = ("script_save", "script_run", "screenshot", "scripts", "eval_js"), ("mod", "look")
    s_old, s_new = schema(*old_set), schema(*new_set)
    print(f"\n2. Tool schemas loaded by ToolSearch: {'+'.join(old_set)} = {s_old} tokens -> {'+'.join(new_set)} = {s_new}")

    guide = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "BrowserUI-Elitra" / "docs" / "AGENT_GUIDE.md"
    g = tok(len(guide.read_text(encoding="utf-8"))) if guide.exists() else 6000
    c = tok(len((ROOT / "docs" / "CHEAP_SCRIPTS.md").read_text(encoding="utf-8")))
    crab_b = tok(size(CHEAP / "before" / "github-aquarium-crab.js", CHEAP / "before" / "github-aquarium-crab.css"))
    crab_css = tok(size(CHEAP / "before" / "github-aquarium-crab.css"))
    crab_a = tok(size(CHEAP / "github-aquarium-crab.js"))
    full, crop, view = image_tokens(1920, 1080), max(100, image_tokens(75, 60)), image_tokens(800, 450)  # a tiny image: count ~100
    rounds = 3
    # before: per round script_save (call ~90 + css re-sent each time + answer ~120), script_run (~50 + ~60),
    # screenshot (~40 + ~70), Read of the full PNG, a PIL crop in Bash (~150 + ~30) and Read of the crop (~200);
    # GitHub: the first eval_js check fails once (~60 + ~120)
    before_calls = 2 + rounds * 6 + 2
    before = (s_old + 60) + g + crab_b + rounds * (90 + crab_css + 120 + 110 + 110 + full + 180 + 200) + (rounds - 1) * 150 + 180
    # after: ToolSearch, Read CHEAP_SCRIPTS.md, look(viewport) once, Write, then per round mod (~60 + ~110 text + crop)
    after_calls = 2 + 1 + 1 + rounds + (rounds - 1)
    after = (s_new + 40) + c + (40 + view + 60) + crab_a + rounds * (60 + 110 + crop) + (rounds - 1) * 150
    print(f"\n3. Task model (crab-size widget, {rounds} rounds; full shot {full} tok, crop {crop}, viewport look {view}):")
    print(f"   before: ~{before_calls} tool calls, ~{before} tokens   (guide {g}, schemas {s_old}, script {crab_b})")
    print(f"   after:  ~{after_calls} tool calls, ~{after} tokens   (doc {c}, schemas {s_new}, script {crab_a})")
    print(f"   -> {100 * (before - after) / before:.0f}% fewer tokens, {before_calls - after_calls} fewer calls")


if __name__ == "__main__":
    main()
