"""MCP chains and queued jobs (mcp/chain.py) against a fake bridge: no browser, no server.

  python -I tests/test_chain.py [-v]
"""
import pathlib
import sys
import threading
import time
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "mcp"))
import chain  # noqa: E402


class FakeBridge:
    """Answers like the bridge: a page with `#a`, `button.send` («Send»), a field; tab `tbound` belongs to another session."""

    def __init__(self, delay=0.0):
        self.cmds, self.delay, self.lock = [], delay, threading.Lock()
        self.appear_at = None  # wait_for: `#later` shows up after this many calls of `text`
        self.texts = 0

    def __call__(self, cmd):
        with self.lock:
            self.cmds.append(dict(cmd))
        if self.delay:
            time.sleep(self.delay)
        tab = cmd.get("tab") or "tdef"
        if tab == "tbound":
            return {"ok": False, "tab": tab, "error": "tab tbound is bound to another Claude session «x» (1234…): refused."}
        op = cmd["op"]
        if op == "click":
            sel = cmd["selector"]
            if sel == "button.send" and cmd.get("nosend"):
                return {"ok": False, "tab": tab, "error": "refused: a send / submit button («Send»)"}
            if sel in ("#a", "Далее"):
                return {"ok": True, "tab": tab, "data": {"clicked": "Далее"}}
            return {"ok": False, "tab": tab, "error": f"not found: {sel}"}
        if op == "fill":
            return {"ok": True, "tab": tab, "data": {"value": cmd["value"]}}
        if op == "eval":
            return {"ok": True, "tab": tab, "data": {"value": {"sel": "#a", "w": 120, "list": [5, 6]}}}
        if op == "text":
            self.texts += 1
            if cmd.get("selector") == "#later" and (self.appear_at is None or self.texts < self.appear_at):
                return {"ok": False, "tab": tab, "error": "not found: #later"}
            return {"ok": True, "tab": tab, "data": {"text": "Hello   big\n world " + "x" * 500}}
        if op == "snapshot":
            return {"ok": True, "tab": tab, "data": {"url": "https://e.com/", "title": "T", "dialogs": [], "elements": [
                {"ref": "r1", "tag": "input", "type": "email", "label": "Email", "value": ""},
                {"ref": "r2", "tag": "button", "text": "Далее"}], "text": "..."}}
        return {"ok": True, "tab": tab, "data": {}}


def runner(fb, **kw):
    return chain.Runner(fb, sleep=lambda s: None, **kw)


class ChainTest(unittest.TestCase):
    def test_devtools_ops(self):
        fb = FakeBridge()
        lines, _, ok = runner(fb).run([{"op": "press_key", "key": "Enter"}, {"op": "type_text", "text": "x", "submit": True}, {"op": "drag", "source": "#a", "target_selector": "#b"},
                                       {"op": "page_console"}, {"op": "history", "go": "back"}])
        self.assertTrue(ok, lines)
        self.assertEqual([c["op"] for c in fb.cmds], ["press", "keys", "drag", "console", "history"])
        self.assertTrue(fb.cmds[0]["nosend"] and fb.cmds[1]["nosend"])  # Enter that sends is refused like the button
        self.assertEqual((fb.cmds[2]["from"], fb.cmds[2]["to"]), ("#a", "#b"))
        self.assertIn("confirm", chain.brief("click", {"dialog": {"kind": "confirm", "text": "Delete?"}}, 200))

    def test_runs_in_order_and_is_short(self):
        fb = FakeBridge()
        lines, imgs, ok = runner(fb).run([
            {"op": "fill", "selector": "#email", "value": "a@b.c"},
            {"op": "click", "selector": "#a"},
            {"op": "text", "max": 20},
            {"op": "snapshot"}], tab="t1")
        self.assertTrue(ok, lines)
        self.assertEqual([c["op"] for c in fb.cmds], ["fill", "click", "text", "snapshot"])
        self.assertTrue(all(c["tab"] == "t1" for c in fb.cmds))
        self.assertTrue(fb.cmds[1]["nosend"], "a chain click always goes with nosend")
        self.assertIn("#3 ok  text: Hello big world xxx…", lines[2])
        self.assertLessEqual(len(lines[2].split(": ", 1)[1].split(" (")[0]), 20)
        self.assertIn("r1 input[email] label=Email", lines[3])
        self.assertIn("r2 button «Далее»", lines[3])
        self.assertTrue(lines[-1].startswith("done 4 steps"))
        self.assertEqual(imgs, [])

    def test_stops_at_error_unless_continue_or_optional(self):
        fb = FakeBridge()
        steps = [{"op": "click", "selector": "#nope"}, {"op": "fill", "selector": "#x", "value": "1"}]
        lines, _, ok = runner(fb).run(steps)
        self.assertFalse(ok)
        self.assertIn("ERR click: not found: #nope", lines[0])
        self.assertEqual(lines[-1], "stopped at #1 (1 not run)")
        self.assertEqual(len(fb.cmds), 1)
        lines, _, ok = runner(FakeBridge()).run(steps, on_error="continue")
        self.assertFalse(ok)
        self.assertIn("#2 ok  fill", lines[1])
        lines, _, ok = runner(FakeBridge()).run([dict(steps[0], optional=True), steps[1]])
        self.assertTrue(ok, lines)

    def test_send_buttons_are_refused_and_stop_the_chain(self):
        for click in ({"op": "click", "selector": "Отправить"}, {"op": "click", "text": "Submit application"},
                      {"op": "click", "selector": "button.send"}):
            fb = FakeBridge()
            lines, _, ok = runner(fb).run([click, {"op": "fill", "selector": "#x", "value": "1"}], on_error="continue")
            self.assertFalse(ok)
            self.assertIn("refused", lines[0])
            self.assertTrue(lines[-1].startswith("stopped at #1"), lines)
            self.assertFalse(any(c["op"] == "fill" for c in fb.cmds), "nothing runs after a refusal")

    def test_bound_tab_refusal_stops_even_with_continue(self):
        fb = FakeBridge()
        lines, _, ok = runner(fb).run([{"op": "text"}, {"op": "text"}], tab="tbound", on_error="continue")
        self.assertFalse(ok)
        self.assertIn("bound to another", lines[0])
        self.assertEqual(len(fb.cmds), 1, "a refused tab is not retried")

    def test_only_allowed_ops(self):
        for op in ("launch", "bind", "script_remove", "tabs"):
            lines, _, ok = runner(FakeBridge()).run([{"op": op}])
            self.assertFalse(ok)
            self.assertIn("not allowed", lines[0])

    def test_refs_between_steps(self):
        fb = FakeBridge()
        lines, _, ok = runner(fb).run([
            {"op": "eval", "js": "..."},
            {"op": "click", "selector": "{{1.value.sel}}"},
            {"op": "fill", "selector": "#w", "value": "width {{1.value.w}}, second {{1.value.list.1}}"},
            {"op": "fill", "selector": "#x", "value": "{{9.value}}"}])
        self.assertEqual(fb.cmds[1]["selector"], "#a")
        self.assertEqual(fb.cmds[2]["value"], "width 120, second 6")
        self.assertIn("step 9 has no result", lines[3])
        self.assertFalse(ok)

    def test_wait_for(self):
        fb = FakeBridge()
        fb.appear_at = 3
        lines, _, ok = runner(fb).run([{"op": "wait_for", "selector": "#later", "timeout": 5}])
        self.assertTrue(ok, lines)
        self.assertEqual(fb.texts, 3)
        lines, _, ok = runner(FakeBridge()).run([{"op": "wait_for", "text": "big world", "timeout": 5}])
        self.assertTrue(ok, lines)
        clock = iter(range(0, 1000))
        r = chain.Runner(FakeBridge(), sleep=lambda s: None, clock=lambda: next(clock))
        lines, _, ok = r.run([{"op": "wait_for", "selector": "#later", "timeout": 3}])
        self.assertFalse(ok)
        self.assertIn("timeout 3 s", lines[0])
        lines, _, ok = runner(FakeBridge()).run([{"op": "wait_for", "selector": "#a", "timeout": 1}], tab="tbound")
        self.assertIn("bound to another", lines[0])

    def test_local_ops_and_images(self):
        seen = []
        look = lambda s: (seen.append(s) or ["#w: 1× · 10×10 at 0,0", "shot: x.png (10×10)"], b"PNG")  # noqa: E731
        lines, imgs, ok = runner(FakeBridge(), local={"look": look}).run([{"op": "look", "check": ["#w"], "shot": "#w"}], tab="t9")
        self.assertTrue(ok, lines)
        self.assertEqual(imgs, [b"PNG"])
        self.assertEqual(seen[0]["tab"], "t9")
        self.assertIn("#w: 1×", lines[0])
        save = lambda s: (["ERROR file: missing"], None)  # noqa: E731
        lines, _, ok = runner(FakeBridge(), local={"script_save": save}).run([{"op": "script_save", "file": "x.js"}])
        self.assertFalse(ok)


class JobsTest(unittest.TestCase):
    def test_queue_returns_at_once_and_keeps_tab_order(self):
        fb = FakeBridge(delay=0.05)
        jobs = chain.Jobs(chain.Runner(fb))
        t0 = time.time()
        ids = [jobs.submit([{"op": "fill", "selector": "#x", "value": f"{tab}-{i}"}, {"op": "text"}], tab)[0]
               for i in range(3) for tab in ("ta", "tb")]
        self.assertLess(time.time() - t0, 0.05, "submit never waits")
        lines, _ = jobs.collect(ids[-1], wait=10)
        deadline = time.time() + 10
        while time.time() < deadline and any(jobs.jobs[j]["state"] not in ("done", "failed") for j in ids):
            time.sleep(0.02)
        for tab in ("ta", "tb"):
            vals = [c["value"] for c in fb.cmds if c["op"] == "fill" and c["tab"] == tab]
            self.assertEqual(vals, [f"{tab}-0", f"{tab}-1", f"{tab}-2"], "the jobs of a tab run in order")
        took = time.time() - t0
        self.assertLess(took, 6 * 2 * 0.05 + 0.25, "two tabs run in parallel")
        out, _ = jobs.collect()
        self.assertTrue(any(" done" in x and x.endswith(":") for x in out), out)
        out2, _ = jobs.collect()
        self.assertEqual(out2, ["no jobs"], "a finished job is reported once")

    def test_collect_waits_and_cancel(self):
        fb = FakeBridge(delay=0.2)
        jobs = chain.Jobs(chain.Runner(fb))
        a = jobs.submit([{"op": "text"}], "t")[0]
        b = jobs.submit([{"op": "text"}, {"op": "text"}], "t")[0]
        out, _ = jobs.collect()
        self.assertTrue(any("running" in x or "queued" in x for x in out), out)
        self.assertTrue(jobs.cancel(b))
        out, _ = jobs.collect(a, wait=5)
        self.assertTrue(out[0].startswith(f"{a} done"), out)
        out, _ = jobs.collect(b, wait=5)
        self.assertIn("cancelled", out[0])
        self.assertLessEqual(sum(1 for c in fb.cmds if c["op"] == "text"), 2)


if __name__ == "__main__":
    unittest.main()
