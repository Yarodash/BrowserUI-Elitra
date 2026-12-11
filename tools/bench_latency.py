"""Round-trip latency of harmless page ops through the bridge (MCP side → bridge → userscript → back).

  .venv/Scripts/python.exe -I tools/bench_latency.py <tab id> [n=20] [--session <id that the tab is bound to>]

Read-only ops only (probe of `body`, text of <title>, eval `1+1`); each is sent n times, back to back.
Prints median / p95 / max per op, and (bridge 2.3+) the split the bridge reports in `t`: queued (until the tab took
the command), page (execution in the page) and back (until the result reached the bridge).
"""
import json
import pathlib
import statistics
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "bridge"))
import elitra_bridge as bb  # noqa: E402

OPS = [("probe", {"op": "probe", "selectors": ["body"]}),
       ("text", {"op": "text", "selector": "title", "max": 50}),
       ("eval", {"op": "eval", "js": "1+1"})]


def pct(xs, p):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(round(p * (len(xs) - 1))))]


def main(argv):
    if not argv:
        print(__doc__)
        return 2
    tab, n, session = argv[0], 20, ""
    rest = argv[1:]
    if "--session" in rest:
        i = rest.index("--session")
        session = rest[i + 1]
        rest = rest[:i] + rest[i + 2:]
    if rest:
        n = int(rest[0])
    agent = {"id": session, "name": "bench"} if session else None
    for name, cmd in OPS:
        wall, split = [], {"queued": [], "page": [], "back": []}
        errors = 0
        for _ in range(n):
            c = dict(cmd, tab=tab, timeout=10)
            if agent:
                c["agent"] = agent
            t0 = time.perf_counter()
            r = bb.send(c)
            wall.append((time.perf_counter() - t0) * 1000)
            if not r.get("ok"):
                errors += 1
                if errors == 1:
                    print(f"  {name}: {str(r.get('error'))[:160]}")
            for k in split:
                if isinstance(r.get("t"), dict) and k in r["t"]:
                    split[k].append(r["t"][k])
        line = f"{name:6} n={n} med={statistics.median(wall):6.0f} ms  p95={pct(wall, .95):6.0f}  max={max(wall):6.0f}"
        if errors:
            line += f"  errors={errors}"
        if split["page"]:
            line += "  | " + "  ".join(f"{k} med {statistics.median(v):.0f}" for k, v in split.items() if v)
        print(line)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
