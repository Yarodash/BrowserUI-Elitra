# Page-script scenes: seamless switching and hot updates (userscript 3.21)

A **scene** is a page script that restyles the whole page (the kinogo halls: «Замок», «Плеер в центр (взрыв)»,
«Командный зал»). One scene per tab: pressing another scene's button switches straight to it, no ■ first, and the
original page never shows in between. A scene that is re-saved (`script_save`) while it runs is hot-swapped in the tab
at once, keeping what it marked as persistent. The idea comes from the VR scene host in `D:/vr_something`
(`web/src/scene-host.js`, `docs/agents/scene-lifecycle.md`): a long-lived host owns the slot, the old frame stays
until the new scene has drawn, expensive objects survive swaps in a cache, cleanup is deferred until the new scene is
on screen.

Code: `bridge/browser-elitra.user.js`, block `scene-host:begin … scene-host:end` (`cbSceneHost`, runs in the page)
and the runner (`runnerSource`). Test: `python -I tests/test_scenes.py -v`.

## Making a script a scene

- `script_save(..., scene=true)` (index entry `"scene": true`), or a first line `// @scene` in the code (works with
  any bridge version; the kinogo scenes use it).
- A script whose scene is only a part of it (kinogo-scifi: an idle «✦ Магия» button, then the hall) is not flagged;
  it claims the slot itself with `panel.scene.enter(stop)` when its scene goes up and `panel.scene.leave()` when it
  goes down.
- Non-scene scripts are never touched by a swap: they run alongside, any number at once.

## The contract (backward compatible)

The code is still the body of `async function (panel)`. It may return:

| Return | Meaning |
|---|---|
| `() => {…}` (or `async`) | undo, as before; gets `info` (below) as its argument |
| `{ stop(info) }` | as before |
| `{ dispose(info), update(dt, t) }` | `dispose` = undo; `update` is called by the host's single rAF loop (dt in s, ≤ 0.1; t in s). An exception in `update` stops calling it and flashes once |

`info` = `{ swap: <id of the scene replacing this one> | null, hot: <true on a hot update> }`. On a plain stop
(■, `script_run action=stop`) `swap` is null.

### `panel.scene`

| Field | What |
|---|---|
| `from` | id of the scene this run replaces (its own id on a hot update), else `null` |
| `hot` | this run is a hot update of the same scene |
| `quick` | `!!from`: skip the intro, build straight into the final look (the frozen old look covers the first frames) |
| `shared` | one object for all scenes of the tab, survives swaps and hot updates. Convention: `shared.screen = {left, top, width, height}` = where the scene put the player, so the next scene can fly it over from there |
| `defer(fn)` | inside `dispose`: run `fn` once the next scene is on screen (free a WebGL context / big canvases the frozen look still shows); outside a swap it runs at once |
| `enter(stop)` / `leave()` | claim / release the tab's scene slot for a partial scene (see above); `enter` resolves to `{from, quick, hot}` after the previous scene is retired |
| `resume` | true after a hot update of a script that held the slot via `enter`: call your «enter the scene» again at the end of setup (it becomes a swap from itself) |
| `active`, `lastSwap` | id of the scene holding the slot; timings of the last swap |
| `host.root()` | a shared overlay root (fixed, z-index 2147482999, pointer-events none) kept for the tab |
| `host.layer(css)` | a fixed full-page layer of this run inside the root, removed (ghosted) automatically when the run stops |
| `host.canvas(name, attrs)` | a kept `<canvas>`: the same element, hence the same WebGL context and compiled programs, in every run |

### `panel.keep(name, factory, version = factory.toString())`

`factory()` once; later runs of the same script (hot updates, swaps back) get the same value while `version` is
unchanged. A new version rebuilds and the old value's `dispose()` runs after the swap. Kept values are dropped (their
`dispose()` called) when the script is stopped for good (■). Put anything that costs more than a few ms there, keyed by
what it depends on:

```js
const gpu = panel.keep('gl', () => {
  const c = panel.scene.host.canvas('gl');
  const gl = c.getContext('webgl2');
  return { c, gl, progs: new Map(), dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
}, 'gl-v1');
const prog = (src) => gpu.progs.get(src) || gpu.progs.set(src, compile(gpu.gl, src)).get(src);  // only changed shaders recompile
```

## What a swap does

`A → B` (B's button pressed while A runs, or B started by `script_run`):

1. The host takes the slot for B. A's `dispose({swap: 'B'})` runs; just before, the animated look of every element
   is noted (WAAPI keyframe properties), and a MutationObserver records what A's dispose removes from the page.
2. A's removed fixed layers (stage, glass, gates…) are put back, frozen (animated values written as inline styles,
   canvases keep their pixels) in a **ghost** layer `[data-cb-ghost]` on `<html>` at z-index 2147482998, under the
   scenes. Media, styles, scripts and iframes are never put back. Everything between A's dispose and B's first frame
   happens without a paint in between when B's setup is synchronous; an async setup keeps the ghost on screen.
3. B is set up with `panel.scene.from = 'A'`. After its setup resolves and two frames are drawn, B fades in over the
   ghost (`crossfadeMs` 450), the ghost fades out (250 ms) and is removed, then A's `defer` callbacks run.
4. Timings: `[scene] A → B: dispose=…ms (snapshot …) setup=…ms first frame at …ms, ghost N layers gone at …ms` in the
   page console; `__cbScenes.swaps` / `__cbScenes.lastSwap` in the page; `panel.scene.lastSwap` in a script.

A **hot update** is the same swap from a scene to its new code: the tab learns of the change (shared tab: `srev` of
`/next`; any other tab that runs a page script and is visible: `/ping`'s `srev` every 2 s; other tabs: the GM storage
change), injects the new definitions and calls the runner's `hot` action for each running script that changed, each
on its own. Its `panel.keep` values, `panel.scene.shared` and `host.canvas` elements are reused.

A scene that does not opt in still works: its dispose runs, its fixed layers are ghosted, the next scene runs its
normal intro under/over the ghost (the intro may show the page exploding, as on a first start).

## Writing a scene (checklist)

- `const SW = panel.scene && panel.scene.from ? panel.scene : null;` — when `SW`, land in the final look at once
  (`animation.finish()` for finite intro animations, no blast particles, loops start now), fade only your backdrop in
  (`stage.animate([{opacity: 0}, {opacity: 1}], 400)`), and fly the player from `SW.shared.screen` instead of from its
  page position. Set `panel.scene.shared.screen` once you know where your screen is.
- Put the decor in `position: fixed` elements (that is what gets ghosted), remove them in `dispose`; restore every
  page style you changed (the next scene starts from the original page).
- Free GPU contexts and other things the frozen look still shows through `panel.scene.defer(fn)`.
- Long setups (fetching, compiling): fine, they no longer block anything; the ghost stays until the setup is over.
- Keep expensive things in `panel.keep` so a hot update does not redo them.

## Concurrency of page scripts (userscript 3.21)

- Every script runs on its own: run / stop / hot update of one never waits for another; a stop while a script is
  still starting undoes its setup as soon as it finishes. Errors stay with their script.
- States: `starting` (spinner next to its widgets) → `running` | `done` | `error` (red dot, the error as tooltip) |
  `stopped`.
- `script_run(wait=8)`: waits up to `wait` s for the setup, then answers `{state: 'starting'}` (the setup goes on in
  the page); `wait=0` answers as soon as it has started. Ops that follow (click, fill, text…) are never held up by a
  script's setup.
