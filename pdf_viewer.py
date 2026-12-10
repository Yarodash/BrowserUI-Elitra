"""Local PDFs in Elitra: the server serves the official pdf.js viewer (vendor/pdfjs, see tools/install_pdfjs.py) at
/pdf/web/viewer.html?file=/pdf/file?path=<abs path>, an ordinary http://127.0.0.1 page where the userscript (badge, console,
drawing, screenshots) runs. Chrome's built-in PDF viewer is an extension page: no userscript or content script gets in.

Safety of /pdf/file: only an absolute local drive / POSIX path (no UNC, no relative, no NUL), only *.pdf, only an existing
regular file whose first bytes are %PDF-, and only same-origin requests (Sec-Fetch-Site) on top of the server's Host check."""
import mimetypes
import os
from pathlib import Path

VENDOR = Path(__file__).resolve().parent / "vendor" / "pdfjs"
MAX_PDF = 500 * 1024 * 1024
TYPES = {".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm", ".ftl": "text/plain; charset=utf-8",
         ".properties": "text/plain; charset=utf-8", ".json": "application/json", ".map": "application/json",
         ".bcmap": "application/octet-stream", ".pfb": "application/octet-stream", ".icc": "application/octet-stream",
         ".css": "text/css", ".html": "text/html; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
         ".pdf": "application/pdf"}


def installed():
    return (VENDOR / "web" / "viewer.html").is_file()


def pdf_file(path):
    """-> (Path, None) or (None, (http status, message))."""
    if not isinstance(path, str) or not path or "\0" in path:
        return None, (400, "нужен path")
    if path.startswith(("\\\\", "//")):
        return None, (400, "сетевые (UNC) пути не поддерживаются")
    if not os.path.isabs(path) or not (len(path) > 2 and path[1] == ":" or path.startswith("/")):
        return None, (400, "path должен быть абсолютным путём к файлу")
    if not path.lower().endswith(".pdf"):
        return None, (403, "только .pdf")
    try:
        p = Path(path).resolve()
        if not p.is_file() or not str(p).lower().endswith(".pdf"):  # a symlink must not lead out of the pdf kind either
            return None, (404, "нет такого файла")
        if p.stat().st_size > MAX_PDF:
            return None, (413, "файл слишком большой")
        with p.open("rb") as f:
            if f.read(5) != b"%PDF-":
                return None, (403, "это не PDF")
    except OSError:
        return None, (404, "нет такого файла")
    return p, None


def static_file(rel):
    """/pdf/<rel> inside vendor/pdfjs -> (Path, content type) or None. No traversal out of the vendor dir."""
    if "\0" in rel or "\\" in rel or not installed():
        return None
    try:
        p = (VENDOR / rel).resolve()
        p.relative_to(VENDOR.resolve())
    except (OSError, ValueError):
        return None
    if not p.is_file():
        return None
    return p, TYPES.get(p.suffix.lower()) or mimetypes.guess_type(p.name)[0] or "application/octet-stream"


def fetch_site_ok(site):
    """Sec-Fetch-Site of the request: the viewer page asks same-origin; typing the URL gives 'none'; no header = non-browser."""
    return site in (None, "", "same-origin", "none")
