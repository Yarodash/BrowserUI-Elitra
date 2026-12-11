"""Writes the relit theme ui/themes/copper-relief.css («Медный рельеф»): the copper case of tools/relief_theme/albedo.png (flat colours; photo.jpg = reference), relit in WebGL
per pixel from the depth map tools/relief_theme/depth.png (ui/Relight.jsx reads the --fx-* properties below).

  python -I tools/gen_relief_theme.py          write the CSS (small) + the full-resolution assets ui/themes/copper-relief/*.png
                                               (+ copies uploads/<date>-<hash>.png for a server without GET /api/theme/asset)
  python -I tools/gen_relief_theme.py --check  exit 1 if a generated file is stale or the CSS is over its size budget

The pictures (flat albedo, depth, normal map, ambient occlusion, metallic, roughness) are cut to the case (CASE box, source pixels) at FULL resolution
and written as lossless PNGs named by content hash: albedo-<h>.png (RGB + A = silhouette.png, the case's outline), depth-<h>.png (grey), emis-<h>.png (RGB; tubes, LEDs, meter), normal-<h>.png (RGB), orm-<h>.png (R = AO, G = roughness, B = metallic).
normal.png / ao.png / metallic.png are 2212x1659: the same frame as the 2336x1752 pictures scaled by 2212/2336 (checked by phase correlation: <=2 px),
so they are cut by the scaled box, without resampling. The page fetches them once (store.asset: GET /api/theme/asset, else GET /api/upload)
and caches them in IndexedDB by name. The CSS only holds the look and the parameters (CFG, the asset names); the template is
tools/relief_theme/copper-relief.template.css.
Edit the template / CFG / the pictures, never the generated file.
"""
import hashlib
import io
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tools" / "relief_theme"
OUT = ROOT / "ui" / "themes" / "copper-relief.css"
BUDGET = 40_000
ASSETS = OUT.with_suffix("")  # ui/themes/copper-relief/
UPLOADS = ROOT / "uploads"

CASE = (163, 216, 2177, 1557)  # the case in the 2336x1752 pictures: x0, y0, x1, y1 = the bounding box of silhouette.png (corners and feet included)
NF = 2212 / 2336
NCASE = tuple(round(v * NF) for v in CASE)  # the same box in normal.png / ao.png
REF = (CASE[2] - CASE[0], CASE[3] - CASE[1])  # 1995 x 1321
DESIGN = (1007, 670)  # the console's fixed layout size (css px): the case at 1/2 of the source pixels; the window scales it as a whole
CFG = {
    "design": list(DESIGN),
    "cam": [500],                       # the camera: mm in front of the screen's centre (perspective)
    "shadow": 1,                        # the console's shadow on the page (even with the lamp off)
    "ao": 1,                            # the ambient occlusion map darkens the model
    "glassz": 130,                      # the model's screen plane (design px above the back of the case): the pivot and the plane the text lies on
    "lit": 1,                           # 0 = the lamp and the page shadow are off: the plain albedo of the rotatable model (1 = PBR lighting + the page lit with its shadow)
    "glass": [216, 116, 788, 576, 46],  # the screen face in design px: x0 y0 x1 y1 and the corner radius (drawn by the shader, no baked text)
    "lamp": [1500, 100, 345],           # the lamp, real units: mm above the screen's top edge, mm toward the viewer, the screen's width in mm (ROG Strix G16: 345 x 215)
    "hgt": [160, 220],                  # height of the case (design px per depth unit), glass bulge gain
    "shade": [0.28, 3.2, 1.0, 0],       # ambient, light intensity, specular scale, -
    "glassfx": [1.2, 0, 0.35, 0.6],     # glass: specular scale, -, diffuse share, vignette
    "crt": [395, 186, 1628, 1173],      # the whole CRT (bezel and glass) in the cut picture px: masked out of the emissive map
    "emis": [1.3, 1.6],                 # emissive gain, the soft glow the tubes / LEDs cast on near parts
    "nmap": [1.0, 0.3],                # normal-map strength, share of the normals derived from the depth map
}


def png(im):
    b = io.BytesIO()
    im.save(b, "PNG", optimize=True)
    return b.getvalue()


def assets():
    """-> {key: (file name, bytes)}"""
    albedo = Image.open(SRC / "albedo.png").convert("RGB").crop(CASE)
    sil = Image.open(SRC / "silhouette.png").convert("L").crop(CASE).filter(ImageFilter.GaussianBlur(0.7))  # the case's outline: alpha
    albedo = Image.merge("RGBA", (*albedo.split(), sil))
    depth = Image.open(SRC / "depth.png").convert("L").crop(CASE)
    nrm = Image.open(SRC / "normal.png").convert("RGB").crop(NCASE)
    # the 2212 maps (ao, metallic) onto the case's grid of the 2336 frame (a 1.056x resample of two soft maps; the box is exact)
    fbox = tuple(v * NF for v in CASE)
    ao = Image.open(SRC / "ao.png").convert("L").resize(REF, Image.LANCZOS, box=fbox)
    met = Image.open(SRC / "metallic.png").convert("L").resize(REF, Image.LANCZOS, box=fbox)
    rough = Image.open(SRC / "roughness.png").convert("L").crop(CASE)
    # emissive: the "lights off" render keeps only real sources (tube glass, LEDs, the meter face); the dim case is subtracted and the whole
    # CRT is masked out (the live feed replaces its baked text)
    em = np.asarray(Image.open(SRC / "emissive.png").convert("RGB").resize(REF, Image.LANCZOS, box=fbox)).astype(np.float32) / 255
    v = em.max(axis=2, keepdims=True)
    k = np.clip((v - 0.28) / 0.45, 0, 1)
    k = k * k * (3 - 2 * k)
    em = em * k
    x0, y0, x1, y1 = (round(c * 0.5) for c in CFG["crt"])  # (the mask is drawn at 1/2 scale then scaled up: soft edge)
    mk = Image.new("L", (REF[0] // 2, REF[1] // 2), 255)
    ImageDraw.Draw(mk).rounded_rectangle((x0, y0, x1, y1), radius=70, fill=0)
    mk = np.asarray(mk.filter(ImageFilter.GaussianBlur(10)).resize(REF, Image.BILINEAR)).astype(np.float32)[..., None] / 255
    emis = Image.fromarray((em * mk * 255 + 0.5).astype(np.uint8), "RGB")
    orm = Image.merge("RGB", (ao, rough, met))  # R = ambient occlusion, G = roughness, B = metallic
    out = {}
    for key, im in (("albedo", albedo), ("depth", depth), ("normal", nrm), ("orm", orm), ("emis", emis)):
        data = png(im)
        out[key] = (f"{key}-{hashlib.sha1(data).hexdigest()[:6]}.png", data)
    for key in ("mesh", "side"):  # the 3D model (tools/gen_relief_mesh.py): already PNG
        data = (SRC / f"{key}.png").read_bytes()
        out[key] = (f"{key}-{hashlib.sha1(data).hexdigest()[:6]}.png", data)
    return out


def upload_name(file):
    """the same file under a name GET /api/upload accepts (YYYYMMDD-HHMMSS-hex6.png): the fallback until the server has /api/theme/asset"""
    return "20261211-000000-" + file.rsplit("-", 1)[1]


def build(a):
    tpl = (SRC / "copper-relief.template.css").read_text(encoding="utf-8")
    cfg = dict(CFG, theme="copper-relief", assets={k: [f, upload_name(f)] for k, (f, _) in a.items()})
    cfg = json.dumps(cfg, separators=(",", ":"))
    return (tpl.replace("{{CFG}}", cfg).replace("{{ID}}", hashlib.sha1(cfg.encode()).hexdigest()[:8])
            .replace("{{DW}}", str(DESIGN[0])).replace("{{DH}}", str(DESIGN[1])).replace("{{ASPECT}}", f"{DESIGN[0] / DESIGN[1]:.6f}"))


def main():
    a = assets()
    css = build(a)
    size = len(css.encode("utf-8"))
    stale = not OUT.exists() or OUT.read_text(encoding="utf-8") != css or size > BUDGET
    for f, data in (v for v in a.values()):
        stale = stale or not (ASSETS / f).exists() or not (UPLOADS / upload_name(f)).exists()
    if "--check" in sys.argv:
        print("STALE or over budget" if stale else "OK", size)
        sys.exit(1 if stale else 0)
    ASSETS.mkdir(exist_ok=True)
    UPLOADS.mkdir(exist_ok=True)
    for old in ASSETS.glob("*.png"):
        if old.name not in {f for f, _ in a.values()}:
            old.unlink()
    for f, data in a.values():
        (ASSETS / f).write_bytes(data)
        (UPLOADS / upload_name(f)).write_bytes(data)
    OUT.write_text(css, encoding="utf-8", newline="\n")
    print(f"{OUT.name}: {size} bytes" + ("  (OVER BUDGET)" if size > BUDGET else ""))
    for k, (f, d) in a.items():
        print(f"  {f}: {len(d) / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
