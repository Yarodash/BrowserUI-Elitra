# Cursor lab

Plays the extension's agent cursor (the «what is Claude doing in this tab» overlay of `extension/src/cursor.js`)
on 52 lab pages in headless Chromium and measures it. The page loads the real code:
`agent.js` bundled with the extension's modules (all but the badge and the page scripts), `runtime.js` plays the service worker.

```
python tests/cursor_lab/run.py               # all scenarios, real «thinking» gaps (3–80 s), ~10 min with -j 4
python tests/cursor_lab/run.py --quick       # the 8 quick ones (gaps × 0.3); tests/test_cursor_lab.py runs this
python tests/cursor_lab/run.py -k job,modal  # slugs containing one of these
python tests/cursor_lab/run.py --label baseline   # keep the results under a name (the report compares with `baseline`)
python tests/cursor_lab/lab_pages.py         # list the scenarios
```

Needs Python Playwright; Chromium comes from Playwright's cache (any revision). React pages are bundled with the repo's
esbuild. Output (gitignored): `agents/cursor-lab/report.html` (table, before → after), `results-<label>.json`, per
scenario `NN-slug/index.html` (a flip-book of screencast frames).

Files: `lab_pages.py` (pages + scripted steps with realistic gaps), `agent.js` (the extension's part), `runtime.js` (in-page harness and probes),
`react_form.jsx` (a React-controlled form), `run.py` (server on a free port, player, analysis, report).

What a scenario fails on: `smooth` (dropped frames > 10 % or p95 frame > 2.5 refresh intervals around ops), `visible`
(a part of the cursor invisible > 1 s while the agent works, coverage < 95 %), `alive` (nothing moving > 2.5 s),
`done` (still looks busy > 3 s after the turn ended), `checks` (frame not on its element / off-screen marker missing /
covered / blocks pointer), `false-change` («изменилось» for page noise), `tags` (name tags overlap), `dock` (long
thinking not parked top-right), `colour` (cursor hue ≠ the server's), `errors`, `values` (typed values, asserts), `leak`.
The CPU bench (3 pages, no probes) reports the idle particle's extra main-thread time.
