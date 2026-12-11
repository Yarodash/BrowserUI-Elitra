"""Writes a live PBR picture theme ui/themes/<name>.css (+ its maps in ui/themes/<name>/) from tools/pbr_theme/<name>.json.

  python -I tools/gen_pbr_theme.py <name>

The json: {
  "title": "...",                                   the theme's one-line description
  "maps": {"base"|"albedo"|"height"|"normal"|"metal"|"rough"|"ao": "<png/webp path>"},   all the same frame (Gemini pictures);
                                                    albedo falls back to base; missing metal/rough/ao get flat defaults
  "bg": "auto" | [r,g,b],                           the backdrop around the object (cut away -> alpha); auto = the corners' colour
  "bg_tol": 38,                                     colour distance still counted as backdrop
  "screen": [x0, y0, x1, y1],                       the content area in CROPPED albedo px (where the console's text goes)
  "screen_src": [x0, y0, x1, y1],                   ... or in the source pictures' px (before the crop)
  "screen_r": [rx%, ry%],                           corner radius of the content area (% of its own width / height)
  "grip": [h%, right%],                             the header strip (the top bezel) height and its right padding (% of the picture)
  "tokens": "--bg: ...; --fg: ...;",                the colour tokens
  "hs": 0.05, "lampz": 260                          depth range (share of the width) and the lamp's height over the page (css px)
}
Relight.jsx reads the --fx-* properties the template sets. The maps are cut to the object's silhouette (alpha of the albedo),
written as WebP named by content hash, and also copied to uploads/ (store.asset falls back to GET /api/upload).
"""
import base64
import hashlib
import io
import json
import shutil
import sys
from datetime import datetime
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tools" / "pbr_theme"
THEMES = ROOT / "ui" / "themes"
UPLOADS = ROOT / "uploads"


def load(p, mode):
    return Image.open(ROOT / p).convert(mode)


def silhouette(img, bg, tol):
    a = np.asarray(img.convert("RGB")).astype(np.float32)
    if bg == "auto":
        k = max(4, a.shape[0] // 40)
        corners = np.concatenate([a[:k, :k].reshape(-1, 3), a[:k, -k:].reshape(-1, 3), a[-k:, :k].reshape(-1, 3), a[-k:, -k:].reshape(-1, 3)])
        bg = np.median(corners, 0)
    d = np.linalg.norm(a - np.asarray(bg, np.float32), axis=2)
    m = (d > tol).astype(np.uint8) * 255
    mi = Image.fromarray(m).filter(ImageFilter.MedianFilter(5))
    # the largest object, holes filled: flood the backdrop from the border, everything not reached is the object
    from collections import deque
    mm = np.asarray(mi) > 127
    h, w = mm.shape
    seen = np.zeros_like(mm)
    q = deque([(y, x) for x in range(w) for y in (0, h - 1)] + [(y, x) for y in range(h) for x in (0, w - 1)])
    for y, x in q:
        seen[y, x] = not mm[y, x]
    q = deque([(y, x) for (y, x) in q if seen[y, x]])
    while q:
        y, x = q.popleft()
        for yy, xx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= yy < h and 0 <= xx < w and not seen[yy, xx] and not mm[yy, xx]:
                seen[yy, xx] = True
                q.append((yy, xx))
    obj = (~seen).astype(np.uint8) * 255
    # a soft 1-2 px edge
    return Image.fromarray(obj).filter(ImageFilter.GaussianBlur(1.2))


def webp(im, lossless=False):
    b = io.BytesIO()
    im.save(b, "WEBP", quality=92, method=6, lossless=lossless)
    return b.getvalue()


def small(im):
    """the fallback picture inlined in the CSS: 900 px wide, lossy"""
    im = im.resize((900, round(900 * im.height / im.width)), Image.LANCZOS)
    b = io.BytesIO()
    im.save(b, "WEBP", quality=78, method=6)
    return b.getvalue()


def bake(alb, nrm, aor, met):
    """the fallback look: the same lighting as Relight.jsx with the lamp straight above the middle (no shadows)"""
    al = np.asarray(alb).astype(np.float32) / 255
    n = np.asarray(nrm).astype(np.float32) / 255 * 2 - 1
    n[..., 1] *= -1
    n /= np.linalg.norm(n, axis=2, keepdims=True) + 1e-6
    H, W = n.shape[:2]
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    L = np.stack([W / 2 - xs, -0.9 * H - ys, np.full_like(xs, 1.4 * W)], 2)
    L /= np.linalg.norm(L, axis=2, keepdims=True)
    lam = np.clip((n * L).sum(2) / np.maximum(L[..., 2], .25), 0, 1)
    ao, rough = np.asarray(aor).astype(np.float32)[..., 0] / 255, np.asarray(aor).astype(np.float32)[..., 1] / 255
    m = np.asarray(met).astype(np.float32) / 255
    k = (.45 + .55 * lam) * (1 - .85 * (1 - ao))
    Hv = L + np.array([0, 0, 1], np.float32)
    Hv /= np.linalg.norm(Hv, axis=2, keepdims=True)
    shin = np.exp2(10 - 7.5 * rough)
    sp = np.clip((n * Hv).sum(2), 0, 1) ** shin * (shin + 8) / 40 * (.05 + .95 * m)
    rgb = np.clip(al[..., :3] * k[..., None] + sp[..., None] * .9, 0, 1)
    return Image.fromarray((np.dstack([rgb, al[..., 3:]]) * 255 + .5).astype(np.uint8), "RGBA")


def main(name):
    spec = json.loads((SRC / (name + ".json")).read_text(encoding="utf-8"))
    mp = spec["maps"]
    base = load(mp.get("albedo") or mp["base"], "RGB")
    W0, H0 = base.size
    fit = lambda im: im if im.size == (W0, H0) else im.resize((W0, H0), Image.LANCZOS)   # noqa: E731
    mask = silhouette(load(mp["base"], "RGB") if "base" in mp else base, spec.get("bg", "auto"), spec.get("bg_tol", 38))
    box = Image.fromarray((np.asarray(mask) > 127).astype(np.uint8) * 255).getbbox()
    grey = lambda k, v: fit(load(mp[k], "L")) if k in mp else Image.new("L", (W0, H0), v)   # noqa: E731
    height = grey("height", 128).filter(ImageFilter.GaussianBlur(1.5))
    metal, rough, ao = grey("metal", 0), grey("rough", 170), grey("ao", 255)
    nrm = fit(load(mp["normal"], "RGB")) if "normal" in mp else Image.new("RGB", (W0, H0), (128, 128, 255))
    crop = lambda im: im.crop(box)   # noqa: E731
    alb = base.convert("RGBA")
    alb.putalpha(mask)
    alb, height, metal, nrm = crop(alb), crop(height), crop(metal), crop(nrm)
    aor = Image.merge("RGB", (crop(ao), crop(rough), Image.new("L", alb.size, 0)))
    w, h = alb.size

    out = THEMES / name
    out.mkdir(parents=True, exist_ok=True)
    for f in out.glob("*.webp"):
        f.unlink()
    assets = {}
    stamp = datetime.now().strftime("%Y%m%d-%H%M")
    for key, im, ll in (("albedo", alb, False), ("depth", height.convert("RGB"), True), ("metal", metal.convert("RGB"), False), ("normal", nrm, True), ("aor", aor, False)):
        data = webp(im, ll)
        hx = hashlib.sha1(data).hexdigest()[:6]
        fn = f"{stamp}{len(assets):02d}-{hx}.webp"   # also a valid uploads/ name: YYYYmmdd-HHMMSS-hex6
        (out / fn).write_bytes(data)
        shutil.copyfile(out / fn, UPLOADS / fn)
        assets[key] = [fn, fn]
    fb = bake(alb, nrm, aor, metal)
    fb = fb.resize((min(1100, w), round(min(1100, w) * h / w)), Image.LANCZOS)
    fb.save(ROOT / "data" / "concepts" / (name + "-lit.png"))
    if "screen_src" in spec:   # the content area in SOURCE px (the uncropped pictures)
        sx0, sy0, sx1, sy1 = (v - box[i % 2] for i, v in enumerate(spec["screen_src"]))
    else:
        sx0, sy0, sx1, sy1 = spec["screen"]
    pc = lambda v, t: f"{100 * v / t:.2f}"   # noqa: E731
    cfg = {"theme": name, "assets": assets, "hs": spec.get("hs", 0.05), "lampz": spec.get("lampz", 260), "lamptop": 10}
    rep = {
        "NAME": name, "TITLE": spec["title"], "TOKENS": "  " + spec["tokens"].strip(),
        "FALLBACK": "data:image/webp;base64," + base64.b64encode(small(fb)).decode(),
        "ID": name + "-" + hashlib.sha1(json.dumps(cfg).encode()).hexdigest()[:8], "ASPECT": f"{w / h:.5f}",
        "CFG": json.dumps(cfg, separators=(",", ":")),
        "GRIPH": str(spec.get("grip", [13.5, 20.5])[0]), "GRIPR": str(spec.get("grip", [13.5, 20.5])[1]),
        "SL": pc(sx0, w), "SR": pc(w - sx1, w), "ST": pc(sy0, h), "SB": pc(h - sy1, h),
        "SRX": str(spec.get("screen_r", [4.5, 6])[0]), "SRY": str(spec.get("screen_r", [4.5, 6])[1]),
    }
    css = (SRC / "theme.template.css").read_text(encoding="utf-8")
    for k, v in rep.items():
        css = css.replace("{{" + k + "}}", v)
    (THEMES / (name + ".css")).write_text(css, encoding="utf-8")
    print(f"{name}: crop {box} -> {w}x{h}, css {len(css)} B, assets {[a[0] for a in assets.values()]}")


if __name__ == "__main__":
    main(sys.argv[1])
