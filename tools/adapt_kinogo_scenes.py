"""One-off: adapt the kinogo scenes to the scene contract (docs/SCENES.md). Backs up each original under
data/page-scripts/_backup/<id>.<timestamp>.js and saves through the live bridge's /cmd script_save (like MCP).
Refuses to save if the file changed between read and save. Usage: python tools/adapt_kinogo_scenes.py castle explode scifi  (once per script: it refuses an adapted one)
"""
import json
import pathlib
import sys
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
PS = ROOT / "data" / "page-scripts"
MARK = "// @scene  one scene per tab: another scene's button swaps straight to it (docs/SCENES.md)\n"
SW_A = """// swapped in from another scene (or a hot update of this one): no intro, everything lands in its final look at once
const SW = panel.scene && panel.scene.from ? panel.scene : null;
const A = (el, kf, opt) => { const a = el.animate(kf, opt); anims.push(a); if (SW && !(opt && opt.iterations === Infinity)) a.finish(); return a; };"""
SW_END = """if (SW) {  // instead of the intro: the hall fades in over the previous scene's frozen look, the player glides over from its screen
  anims.push(stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, easing: 'ease-out' }));
  anims.push(box.animate([{ transform: `translate(${dx0}px,${dy0}px) scale(${sx},${sy})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 650, easing: 'cubic-bezier(.2,.9,.25,1)' }));
}

return () => {"""


def rep(s, old, new, n=1):
    if s.count(old) != n:
        raise SystemExit(f"pattern found {s.count(old)}x, want {n}: {old[:90]!r}")
    return s.replace(old, new)


def adapt_dom(s, tick_delay):
    if s.startswith("// @scene"):
        raise SystemExit("already adapted")
    s = MARK + s
    s = rep(s, "const A = (el, kf, opt) => { const a = el.animate(kf, opt); anims.push(a); return a; };", SW_A)
    s = rep(s, "\nrafs.sp = requestAnimationFrame(sparkTick);\n", "\nif (SW) spc.remove(); else rafs.sp = requestAnimationFrame(sparkTick);\n")
    s = rep(s, "timers.push(setTimeout(() => { par = true; }, 3200));", "timers.push(setTimeout(() => { par = true; }, SW ? 0 : 3200));")
    s = rep(s, f"timers.push(setTimeout(() => {{ rafs.main = requestAnimationFrame(tick); }}, {tick_delay}));",
            f"timers.push(setTimeout(() => {{ rafs.main = requestAnimationFrame(tick); }}, SW ? 0 : {tick_delay}));")
    s = rep(s, "const from = box.getBoundingClientRect();",
            "const from = (SW && SW.shared.screen) || box.getBoundingClientRect();   // swapped in: from the previous scene's screen\n"
            "if (panel.scene) panel.scene.shared.screen = { left: L, top: T, width: w, height: h };   // for the next scene")
    s = rep(s, "\nreturn () => {", "\n" + SW_END)
    return s


FLIP_END = "], { duration: 1700, easing: 'cubic-bezier(.2,.9,.25,1)' });\n"


def adapt_scifi(s):
    """kinogo-scifi: its hall is a partial scene (the script idles with «✦ Магия»): panel.scene.enter / leave."""
    if "panel.scene.enter" in s:
        raise SystemExit("already adapted")
    s = rep(s, "    if (sceneStop) { const f = sceneStop; sceneStop = null; await f(); }\n"
               "    else { const f = await startScene(); sceneStop = typeof f === 'function' ? f : null; builtFor = innerWidth + 'x' + innerHeight; }",
            "    if (sceneStop) { const f = sceneStop; sceneStop = null; await f(); if (panel.scene) panel.scene.leave(); }\n"
            "    else {\n"
            "      // one scene per tab (docs/SCENES.md): take the slot; a scene holding it (Замок, Взрыв) is retired and its frozen\n"
            "      // look stays until the hall is drawn; swapped in, the hall skips its intro and the player glides over\n"
            "      const sw = panel.scene ? await panel.scene.enter(sceneExit) : null;\n"
            "      const f = await startScene(sw && sw.from ? { quick: true, from: panel.scene.shared.screen } : undefined);\n"
            "      sceneStop = typeof f === 'function' ? f : null; builtFor = innerWidth + 'x' + innerHeight;\n"
            "      if (!sceneStop && panel.scene) panel.scene.leave();\n"
            "    }")
    s = rep(s, "const toggleScene = async () => {",
            "// another scene took the tab (its button was pressed): leave the hall as ✕ does (the host holds the slot)\n"
            "const sceneExit = async () => { if (sceneStop) { const f = sceneStop; sceneStop = null; await f(); } paintMagic(); };\n"
            "const toggleScene = async () => {")
    s = rep(s, "  const from = box.getBoundingClientRect();",
            "  const from = (opts && opts.from) || box.getBoundingClientRect();   // swapped in: from the previous scene's screen\n"
            "  if (panel.scene) panel.scene.shared.screen = { left: L, top: T, width: w, height: h };   // for the next scene")
    s = rep(s, FLIP_END, FLIP_END +
            "  if (opts && opts.from) {  // swapped in: the hall fades in over the previous scene's frozen look, the player glides over\n"
            "    anims.push(stage.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, easing: 'ease-out' }));\n"
            "    anims.push(box.animate([{ transform: `translate(${dx0}px,${dy0}px) scale(${sx},${sy})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 650, easing: 'cubic-bezier(.2,.9,.25,1)' }));\n"
            "  }\n")
    s = rep(s, "    try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {}",
            "    { const lose = () => { try { gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch {} };   // after the next scene is drawn: the frozen hall stays\n"
            "      if (panel.scene) panel.scene.defer(lose); else lose(); }")
    s = rep(s, "panel.on('scene', toggleScene);\n",
            "panel.on('scene', toggleScene);\n"
            "if (panel.scene && panel.scene.resume) toggleScene();   // a hot update while the hall was up: straight back into it\n")
    return s


def cmd(body):
    req = urllib.request.Request("http://127.0.0.1:8766/cmd", method="POST", data=json.dumps(body).encode(),
                                 headers={"X-Claude-Bridge": "1", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


def save(sid, fn):
    f = PS / f"{sid}.js"
    st = f.stat()
    orig = f.read_text(encoding="utf-8")
    new = fn(orig)
    bk = PS / "_backup"
    bk.mkdir(exist_ok=True)
    (bk / f"{sid}.{time.strftime('%Y%m%d-%H%M%S')}.js").write_text(orig, encoding="utf-8")
    st2 = f.stat()
    if (st2.st_mtime_ns, st2.st_size) != (st.st_mtime_ns, st.st_size):
        raise SystemExit(f"{sid} changed while patching: run again")
    entry = next(d for d in json.loads((PS / "index.json").read_text(encoding="utf-8")) if d["id"] == sid)
    r = cmd({"op": "script_save", "id": sid, "name": entry["name"], "match": ",".join(entry["match"]), "code": new})
    print(sid, "->", json.dumps(r, ensure_ascii=False)[:300])
    if not r.get("ok"):
        raise SystemExit(1)


if __name__ == "__main__":
    for which in sys.argv[1:]:
        if which == "castle":
            save("kinogo-castle", lambda s: adapt_dom(s, 1000))
        elif which == "explode":
            save("kinogo-explode", lambda s: adapt_dom(s, 1800))
        elif which == "scifi":
            save("kinogo-scifi", adapt_scifi)
        else:
            raise SystemExit("unknown " + which)
