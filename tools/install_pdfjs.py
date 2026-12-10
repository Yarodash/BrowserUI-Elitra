"""Downloads the official prebuilt pdf.js viewer (Mozilla release zip) into vendor/pdfjs/.
Run: .venv\\Scripts\\python.exe -I tools/install_pdfjs.py   (idempotent; the server serves it at /pdf/web/viewer.html)
The version and the sha256 of the zip are pinned here: a changed or corrupted download is refused."""
import hashlib
import io
import shutil
import sys
import urllib.request
import zipfile
from pathlib import Path

VERSION = "6.5.438"
SHA256 = "fcbe9ba21d9911843e3502adc178a7f549a524a4055f887bedc942e5490c6ba1"
URL = f"https://github.com/mozilla/pdf.js/releases/download/v{VERSION}/pdfjs-{VERSION}-dist.zip"
DEST = Path(__file__).resolve().parent.parent / "vendor" / "pdfjs"


def main():
    vf = DEST / "VERSION"
    if vf.is_file() and vf.read_text().strip() == VERSION:
        print("pdf.js", VERSION, "already installed:", DEST)
        return 0
    print("downloading", URL)
    data = urllib.request.urlopen(URL, timeout=120).read()
    got = hashlib.sha256(data).hexdigest()
    if got != SHA256:
        print("sha256 mismatch:", got, "!=", SHA256, file=sys.stderr)
        return 1
    tmp = DEST.with_name("pdfjs.tmp")
    shutil.rmtree(tmp, ignore_errors=True)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for n in z.namelist():  # no path traversal out of the temp dir
            if Path(n).is_absolute() or ".." in Path(n).parts:
                print("bad path in zip:", n, file=sys.stderr)
                return 1
        z.extractall(tmp)
    if not (tmp / "web" / "viewer.html").is_file():
        print("viewer.html missing in the zip", file=sys.stderr)
        return 1
    (tmp / "VERSION").write_text(VERSION)
    shutil.rmtree(DEST, ignore_errors=True)
    tmp.replace(DEST)
    print("installed pdf.js", VERSION, "->", DEST)
    return 0


if __name__ == "__main__":
    sys.exit(main())
