"""Tests of the `#partial:` parsing in server.py (voice word timing). Run: .venv\\Scripts\\python.exe -I tests/test_voice_partials.py"""
import io
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import server  # noqa: E402


class FakeProc:
    def __init__(self, lines):
        self.stdout = io.BytesIO(("\n".join(lines) + "\n").encode("utf-8"))

    def wait(self):
        return 0

    def poll(self):
        return None


class Partials(unittest.TestCase):
    def run_lines(self, lines, partials=True):
        proc = FakeProc(lines)
        server.VOICE.update(proc=proc, partials=partials, cur=[], phrases=[], next=0, wait=False, status="")
        server.voice_read(proc)
        return server.VOICE

    def test_word_times_grow(self):
        w = server.partial_words([], 1000, "вот")
        w = server.partial_words(w, 1300, "вот дом")
        w = server.partial_words(w, 1700, "Вот дом, и дерево")
        self.assertEqual([(x["w"], x["t"]) for x in w], [("Вот", 1000), ("дом,", 1300), ("и", 1700), ("дерево", 1700)])

    def test_revised_word_gets_new_time(self):
        w = server.partial_words(server.partial_words([], 1000, "это кот"), 1500, "это кит там")
        self.assertEqual([x["t"] for x in w], [1000, 1500, 1500])

    def test_phrase_carries_words(self):
        v = self.run_lines(["#partial: 1000 вот", "#partial: 1400 вот дом", "[12:00:01] Вот дом.", "#status: ok"])
        self.assertEqual(v["phrases"][0]["text"], "Вот дом.")
        self.assertEqual([x["t"] for x in v["phrases"][0]["words"]], [1000, 1400])
        self.assertEqual(v["cur"], [])

    def test_no_partials_flag_unchanged(self):
        v = self.run_lines(["[12:00:01] привет"], partials=False)
        self.assertEqual(v["phrases"], [{"id": 1, "text": "привет"}])
        self.assertNotIn("partial", server.voice_state(0))

    def test_state_has_current_partial(self):
        v = self.run_lines(["#partial: 5 раз два"])
        st = server.voice_state(0)
        self.assertEqual([x["w"] for x in st["partial"]], ["раз", "два"])


if __name__ == "__main__":
    unittest.main()
