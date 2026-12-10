"""A throw-away test bridge for scenario.py: another port, page scripts in a temp dir (never the real ones).

  python -I bridge/tests/bridge_test/serve_bridge.py [port=8770]

Saves one page script for 127.0.0.1 (id badge-test: a «▶» run button and a slot widget) so scenario.py can check
where the badge draws page-script widgets.
"""
import json
import pathlib
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
import elitra_bridge as bb  # noqa: E402

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8770
tmp = tempfile.TemporaryDirectory()
bb.PAGE_SCRIPTS = pathlib.Path(tmp.name) / "page-scripts"
code = "panel.slot('x').textContent = 'SLOTTED'; return () => {};"
widgets = [{"type": "run"}, {"type": "auto"}, {"type": "slot", "name": "x"}]
r = bb.save_script("Badge test", "127.0.0.1", code, id="badge-test", widgets=json.dumps(widgets))
print(r, flush=True)
# the Elitra console's own switch: it stays on the badge even when the page has a scripts dock
print(bb.save_script("Elitra console", "127.0.0.1", "return () => {};", id="elitra-console"), flush=True)
bb.serve(port)
