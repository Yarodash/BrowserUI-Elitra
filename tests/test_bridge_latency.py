"""Latency of page ops end to end (bridge -> the real extension in headless Chromium -> back), on a throw-away bridge.

  python tests/test_bridge_latency.py [-v]        (skips without Playwright / Chromium; never touches 8766 / 8790)

Prints median / p95 per op (ELITRA_LATENCY_N = runs per op, default 20) and checks:
  - a trivial op (text, eval 1+1, probe) answers in well under a second;
  - a slow op (an eval that waits 3 s) does not hold up a read op sent meanwhile (text answers at once);
  - the MCP `chain`: a form flow in one call, a send button refused, a queued job.
"""
import os
import statistics
import sys
import threading
import time
import unittest

from ext_harness import ROOT, BridgeExtTest

N = int(os.environ.get("ELITRA_LATENCY_N") or 20)
REPORT = []


class LatencyTest(BridgeExtTest):
    @classmethod
    def tearDownClass(cls):
        if REPORT:
            print("\nlatency (ms):")
            for line in REPORT:
                print("  " + line)

    def setUp(self):
        super().setUp()
        self.page.goto(self.site_url("/plain/latency"))
        self.ready(self.page)
        self.tab = self.share(self.page)

    def timed(self, cmd):
        t0 = time.perf_counter()
        r = self.bb.send(dict(cmd, tab=self.tab, frame="top", timeout=10))
        return (time.perf_counter() - t0) * 1000, r

    def bench(self, name, cmd):
        ms = []
        for _ in range(N):
            t, r = self.timed(cmd)
            self.assertTrue(r.get("ok"), r)
            ms.append(t)
        ms.sort()
        med, p95 = statistics.median(ms), ms[min(len(ms) - 1, round(0.95 * (len(ms) - 1)))]
        REPORT.append(f"{name:6} n={N} median {med:5.0f}  p95 {p95:5.0f}  max {ms[-1]:5.0f}")
        return med, p95

    def test_a_trivial_ops_are_fast(self):
        for name, cmd in (("text", {"op": "text", "selector": "h1", "max": 50}),
                          ("eval", {"op": "eval", "js": "document.querySelector('h1').getBoundingClientRect().width"}),
                          ("probe", {"op": "probe", "selectors": ["h1"]})):
            med, p95 = self.bench(name, cmd)
            self.assertLess(med, 400, f"{name}: median {med:.0f} ms")

    def test_b_slow_op_does_not_block_reads(self):
        slow = threading.Thread(target=self.timed, args=({"op": "eval", "js": "new Promise(r => setTimeout(() => r(1), 3000))"},))
        slow.start()
        time.sleep(0.3)
        t, r = self.timed({"op": "text", "selector": "h1", "max": 50})
        slow.join()
        REPORT.append(f"text while a 3 s eval runs: {t:.0f}")
        self.assertTrue(r.get("ok"), r)
        self.assertLess(t, 1500, "a read waited for the slow eval")

    def test_c_chain_end_to_end(self):
        """MCP `chain`: a form flow in one call; a send button is refused by the content script (nosend), by selector."""
        sys.path.insert(0, str(ROOT / "mcp"))
        import browser_elitra_mcp as m  # noqa: E402
        self.page.evaluate("""() => { document.body.insertAdjacentHTML('beforeend',
            '<form onsubmit="return false"><input id=email><button type=button id=next onclick="setTimeout(() => document.body.insertAdjacentHTML(`beforeend`, `<p id=step2>Шаг 2</p>`), 300)">Далее</button>' +
            '<button id=go>Отправить</button></form>'); }""")
        steps = [{"op": "fill", "selector": "#email", "value": "a@b.c", "instant": True},
                 {"op": "click", "selector": "#next"},
                 {"op": "wait_for", "selector": "#step2", "timeout": 5},
                 {"op": "text", "selector": "#step2"},
                 {"op": "eval", "js": "JSON.stringify(document.querySelector('#email').getBoundingClientRect().width)"},
                 {"op": "probe", "selectors": ["#email"]}]
        t0 = time.perf_counter()
        lines, _, ok = m.CHAIN.run(steps)
        took = (time.perf_counter() - t0) * 1000
        REPORT.append(f"chain of {len(steps)} steps (fill, click, wait_for 0.3 s, text, eval, probe): {took:.0f}")
        self.assertTrue(ok, lines)
        self.assertIn("Шаг 2", lines[3])
        self.assertEqual(self.page.evaluate("document.querySelector('#email').value"), "a@b.c")
        lines, _, ok = m.CHAIN.run([{"op": "click", "selector": "#go"}, {"op": "text"}], on_error="continue")
        self.assertFalse(ok)
        self.assertIn("refused", lines[0])
        self.assertTrue(lines[-1].startswith("stopped at #1"), lines)
        jid, _ = m.JOBS.submit([{"op": "text", "selector": "h1"}])
        out, _ = m.JOBS.collect(jid, wait=10)
        self.assertTrue(out[0].startswith(f"{jid} done"), out)


if __name__ == "__main__":
    unittest.main()
