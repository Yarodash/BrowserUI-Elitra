# Cheap page scripts

Write only the intent: one file, one tool call. The runtime does the anchoring, SPA re-renders, cleanup, CSS,
canvas/DPR, pausing and reduced motion. Old scripts (returning an undo function) work as before.

## Flow (2-3 calls)
1. `ToolSearch select:mcp__browser-elitra__mod,mcp__browser-elitra__look` (once per session).
2. `look(check=["nav react-partial"], shot="viewport")`: does the anchor exist, where is it (text facts + a small image).
   It reads the DOM from the userscript, so it works on GitHub / Gmail where `eval_js` does not.
3. Write `D:/BrowserUI-Elitra/data/page-scripts/<id>.js`, then `mod(file, shot="#my-widget", check=[...])`:
   save (header below) + run in your tab + facts + a cropped image of the element inline (no Read, no PIL).
   A page that ignores new code (GitHub, Gmail) is reloaded and the script run again by itself.
   Fix → `Edit` the file → `mod` again. A temporary test script: `script_remove(id)` afterwards.

## The file
```js
// @name GitHub: crab            (badge label; default: the id)
// @match github.com              (hosts, comma separated; * = every site; needed for a new script)
// @auto                          (run on every load: counts for a NEW script only, later the badge decides)
/* @css
#my-crab { position: absolute; left: 100px; }
*/
panel.mount('<div id="my-crab">🦀</div>', '#elitra-aquarium');
```
- id = the file name. Optional: `// @id x`, `// @scene` (docs/SCENES.md), `// @widgets [{"type":"run"}]` (one JSON line).
- `/* @css ... */`: the script's CSS, injected before the first paint while «авто», on while it runs. No `/* */`
  comments inside it. No block = the stored CSS is kept; an empty block removes it.
- The body is `async function (panel)`. **No undo function needed**: whatever it made through `panel.*` is undone on ■,
  re-run and hot swap, and a script that used the kit counts as running.

## panel kit
| call | does |
|---|---|
| `panel.$(sel, root?)`, `panel.$$(sel, root?)` | querySelector / querySelectorAll (array) |
| `panel.find(text \| /re/, sel?)` | element whose trimmed text is `text`; with `sel` the innermost match among `sel` |
| `panel.el(html \| tag, props?)` | an element; props: `text`, `html`, `style` (string), `onclick: fn`, attributes; Trusted Types ok (Gmail) |
| `panel.mount(el \| html, anchor?, where?)` | put at anchor (selector / element / `() => element`; none = body), where = `append` `prepend` `before` `after`; **put back after every re-render**; removed on stop. Returns el |
| `panel.css\`...\`` / `panel.css(str)` | stylesheet (constructed: page CSP does not block it); returns it (`.replaceSync(css)`) |
| `panel.hide(sel)` | `sel {display:none!important}` |
| `panel.watch(sel, el => undo?)` | fn once per matching element, now and as they appear (each element's error stays its own) |
| `panel.watch(() => {...})` | fn now and after every DOM change (throttled to a frame; make it idempotent) |
| `panel.wait(sel \| fn, ms=10000)` | promise of the element once it exists |
| `panel.patch(el \| sel, {style: {color: 'red !important'}, attr: {x: '1' \| null}, class: '+a -b', text})` | change a page element, restored on stop |
| `panel.move(el, ref, where='after')` | move a page element (true if moved); put back home on stop |
| `panel.listen(target, type, fn, opt?)` | addEventListener (target: element / window / selector) |
| `panel.every(ms, fn)`, `panel.after(ms, fn)` | timers |
| `panel.canvas(w, h, {ctx})` | canvas w×h CSS px with a DPR backing store: `c.g` (2d, already scaled), `c.w`, `c.h`, `c.dpr` |
| `panel.loop((dt, t) => {}, el?)` | rAF loop (seconds) only while the tab is visible and `el` on screen; reduced motion: one still frame `fn(0, 0)` |
| `panel.motion` | false when the user prefers reduced motion |
| `panel.cleanup(fn)` | anything else to undo on stop |
All return a stop / undo function unless noted. A throwing callback is reported once (badge note, and `mod`/`look`
show it as `script notes:`) and the rest goes on. Also there: `panel.get/set/on/slot/flash/fetch/keep/scene` (BRIDGE.md, SCENES.md).

## Examples
Hide and restyle (CSS only):
```js
// @name Reddit: no promoted
// @match reddit.com
// @auto
/* @css
shreddit-ad-post, [data-promoted] { display: none !important; }
*/
```
A button in every row of an SPA list, that survives re-renders:
```js
// @name GitHub: copy issue link
// @match github.com
panel.watch('[data-testid="issue-pr-title-link"]', (a) => {
  const b = panel.el('<button class="btn-sm">⧉</button>', { onclick: () => navigator.clipboard.writeText(a.href) });
  a.after(b);
  return () => b.remove();
});
```
An animated canvas widget under a sidebar block (aquarium-style):
```js
// @name GitHub: fire
// @match github.com
const c = panel.canvas(200, 80);
panel.mount(c, () => panel.find('Show more', 'nav button')?.closest('react-partial'), 'after');
panel.loop((dt, t) => { const g = c.g; g.clearRect(0, 0, c.w, c.h); g.fillStyle = `hsl(${20 + 20 * Math.sin(t * 3)} 90% 55%)`; g.fillRect(0, 40, c.w, 40); }, c);
```
Reorder rows by text (Gmail-style):
```js
panel.watch(() => panel.move(panel.find(/HelloFresh/, 'tr.zA'), panel.find(/Akamai/, 'tr.zA'), 'after'));
```
More: bridge/page_scripts/cheap/ (the aquarium, its crab and gmail-row-order rewritten; originals in `before/`).

## Notes
- `look` / `mod` need the userscript 3.34+; the cropped image needs the Chrome extension (as `screenshot`). Crops are
  at most 800 px on the long side (~100-800 tokens instead of ~1800 for a full shot).
- `look`/`mod` `check` facts per selector: count, `w×h at x,y` (viewport px), `HIDDEN`, `off-screen`, text start.
- `script_save(file=...)` also reads the header; `mod` is that plus run + look.
