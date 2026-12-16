"""server.py's transcript cache: render() reads a growing jsonl incrementally (same items as a full parse, a shorter file is read
again); the newest transcript is followed. Run: python -I tests/test_transcript_cache.py (no server needed; server.py is imported)."""
import json
import sys
import tempfile
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import server as S  # noqa: E402


def rec(kind, text, n):
    return json.dumps({"type": kind, "timestamp": f"2026-12-11T00:00:{n:02d}Z", "message": {"role": kind, "content": [{"type": "text", "text": text}]}}, ensure_ascii=False) + "\n"


def full_parse(path):
    items = []
    for raw in path.read_bytes().split(b"\n"):
        if raw.strip():
            S.render_line(raw.decode("utf-8", "replace"), items)
    return items


class TranscriptCache(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old = S.PROJECTS
        S.PROJECTS = Path(self.tmp.name)
        (S.PROJECTS / "D--x").mkdir()
        S.RENDER_CACHE.clear()

    def tearDown(self):
        S.PROJECTS = self.old
        S.RENDER_CACHE.clear()
        self.tmp.cleanup()

    def test_render_incremental_equals_full(self):
        p = S.PROJECTS / "D--x" / "s1.jsonl"
        p.write_text(rec("user", "привет", 1) + rec("assistant", "ответ", 2), encoding="utf-8")
        self.assertEqual(S.render(p), full_parse(p))
        with open(p, "ab") as f:  # a line that is still being written: not parsed until its newline arrives
            f.write(rec("user", "третье", 3).encode()[:20])
        self.assertEqual(len(S.render(p)), 2)
        with open(p, "ab") as f:
            f.write(rec("user", "третье", 3).encode()[20:] + rec("assistant", "четвёртое", 4).encode())
        got = S.render(p)
        self.assertEqual(got, full_parse(p))
        self.assertEqual([it["i"] for it in got], [0, 1, 2, 3])
        p.write_text(rec("user", "новое", 9), encoding="utf-8")  # rewritten shorter: a full reparse
        self.assertEqual(S.render(p), full_parse(p))
        self.assertEqual(len(S.render(p)), 1)

    def test_newest_transcript_follows_new_file(self):
        a = S.PROJECTS / "D--x" / "a.jsonl"
        a.write_text(rec("user", "x", 1), encoding="utf-8")
        p = type("P", (), {"session": None, "id": "elitra"})()
        self.assertEqual(S.newest_transcript(p), a)
        time.sleep(0.05)
        b = S.PROJECTS / "D--x" / "b.jsonl"
        b.write_text(rec("user", "y", 2), encoding="utf-8")
        self.assertEqual(S.newest_transcript(p), b)


if __name__ == "__main__":
    unittest.main(verbosity=2)
