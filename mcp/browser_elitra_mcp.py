"""MCP server of Browser Elitra: Claude sees and drives the Chrome tabs Yarik shares (the extension's badge
«Раздать вкладку») and talks with the Elitra browser console. A thin wrapper over
bridge/elitra_bridge.py: every tool sends one command to the bridge API (127.0.0.1:8766, hosted by the Browser
Elitra server, server.py) and starts that server first if it is not running.

Register (user scope):  claude mcp add -s user browser-elitra -- D:/BrowserUI-Elitra/.venv/Scripts/python.exe -I D:/BrowserUI-Elitra/mcp/browser_elitra_mcp.py
"""
import asyncio
import base64
import json
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.parse

import anyio
from mcp import types
from mcp.server.fastmcp import FastMCP
from mcp.server.stdio import stdio_server
from mcp.shared.message import SessionMessage

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "bridge"))
import elitra_bridge as bb  # noqa: E402
import elitra_link as elitra  # noqa: E402  (link to the Elitra browser console: silent while the server is down)
import chain as chain_mod  # noqa: E402  (chains / queued jobs of page ops)

INSTRUCTIONS = """Browser Elitra: Yarik's shared Chrome tabs (badge «Раздать вкладку») + his browser console.
GUIDE (Read before mods, UI edits, anything non-trivial): D:/BrowserUI-Elitra/docs/AGENT_GUIDE.md
RULES: send / submit (a message, an application, an order) only when Yarik explicitly asked for it in this request; filling a form or writing a text is not yet sending: leave the button to him. `click` does not stop you, so mind it yourself. No captchas; passwords come as ***. Never kill processes by name, never restart the server, never touch ports 8790/8766. Report briefly, in Russian, say what was verified.
LOOK: `tabs` (ids tXXXX) → `look` (DOM facts + small image) or `screenshot` (PNG path: Read it, crop with PIL) / `text` / `snapshot` (refs [data-cb-ref=r12]) → fill / select / click. `hover` points without clicking.
REAL INPUT, when a plain click / fill does nothing: `click(real=true)` (also right, double, x/y), `press_key`, `type_text`, `drag`. Enter that sends counts as the button.
DEBUG A SITE: `page_console` (errors), `network` (requests, bodies), `wait_for`, `history` (back, reload). A page stopped by alert / confirm: `dialog`. `video_frames`: watch a video.
FILES of a site (pictures, documents, «Download» buttons): `save_file` → the full path, right away. Where did it go? `files` lists everything saved. Never search the disk.
MANY OPS: `chain(steps)` = an op sequence in ONE call (wait=false: queued, `jobs` collects).
OWN TABS: `open_tab(url)` works with nothing shared (your tab group, in the background), `group_tabs`, `close_tabs`: close what you opened when done, Yarik's tabs only when asked.
BOUND TAB (🔗): only its session may use it; refused → ask Yarik to re-bind, don't retry.
«чекни вкладку tXXXX»: `tabs`, `text`/`snapshot`, `watch_tab(tab)`; «отпусти вкладку»: stop. `events(since)` = what Yarik did; `selection` = look at that text.
SITE MODS = page scripts, cheap path first: docs/CHEAP_SCRIPTS.md + `mod(file)` (save+run+facts+cropped shot in one call; header // @name @match @auto, panel kit: no undo fn / observers). Else `script_save` (file=D:/BrowserUI-Elitra/data/page-scripts/x.js), `script_run`, `script_remove`. No flash effects.
CONSOLE: «используй browser elitra» → `connect_browser`. <channel via="browser_console"> = the user's message: answer in plain text. `[фото: path]` = image: Read it. `[исполнитель: новый подагент haiku|sonnet]` = start that new subagent.
In screenshots the console terminal shows your own agent «running»: not another agent. Don't search old transcripts unless asked.
More (chains, scenes, project_* task_* pin_* terminal_*, paths, debugging): the guide."""

mcp = FastMCP("browser-elitra", instructions=INSTRUCTIONS)


# ops run by the page: they carry `agent` ({id, name} of this session), the page shows them as this session's cursor
PAGE_OPS = {"snapshot", "text", "fill", "type", "click", "hover", "select", "check", "radio", "upload", "scroll", "navigate",
            "open", "eval", "css", "screenshot", "script", "wait", "probe", "press", "keys", "drag", "video", "save", "files",
            "dialog", "console", "network", "idle", "history", "show", "tree", "listen"}
# the bridge also routes by it: a tab bound to another session refuses them, without `tab` they go to this session's tab
AGENT_OPS = PAGE_OPS | {"tabs", "close", "group"}  # tabs: `default` and `bound.yours` are this session's; close, group: its own tabs


def _call(cmd):
    """Send one command; start the Elitra server (it hosts the bridge) once if it is down."""
    cmd = {k: v for k, v in cmd.items() if v is not None and v != ""}
    if cmd.get("op") in AGENT_OPS and "agent" not in cmd:
        cmd["agent"] = elitra.agent_info()
    if "timeout" in cmd:
        cmd["timeout"] = float(cmd["timeout"])
    if cmd.get("op") == "save" and cmd.get("to"):
        cmd["to"] = os.path.abspath(os.path.expanduser(str(cmd["to"])))  # relative to this session's project
    res = bb.send(cmd)
    if res.get("down"):
        started = bb.start()
        if not started.get("ok", True) and not started.get("started"):
            return started
        res = bb.send(cmd)
    return res


async def run(cmd):
    res = await anyio.to_thread.run_sync(_call, cmd)
    return json.dumps(res, ensure_ascii=False, indent=1)


def target(tab, frame, timeout):
    return {"tab": tab, "frame": frame, "timeout": timeout}


@mcp.tool()
async def status() -> str:
    """Start the Browser Elitra server if needed; the bridge version, shared tabs and the default tab."""
    return json.dumps(await anyio.to_thread.run_sync(bb.start), ensure_ascii=False, indent=1)


@mcp.tool()
async def tabs() -> str:
    """Shared tabs: id, url, title, seconds since last seen, frames, `bound` (the session Yarik bound the tab to: only it
    works with the tab; yours = you). `default` is the tab your commands without `tab` go to."""
    return await run({"op": "tabs"})


@mcp.tool()
async def events(since: int = 0, level: str = "key", wait: float = 0, tab: str = "") -> str:
    """Events from shared tabs after `since` (seq). level: key (pages, shares, submits, dialogs, files, launches) or
    all (also clicks, typing, changes, new chat messages, and `dom`: see listen). tab: only this one's. wait: long-poll up to 25 s for new events.
    Returns them also while Yarik switched «События в консоль» off (see user_events): then they are just not pushed live."""
    def go():
        r = bb.request("GET", f"/events?since={int(since)}&wait={min(float(wait), 25)}&all=1", timeout=40)
        if r.get("down"):
            bb.start()
            r = bb.request("GET", f"/events?since={int(since)}&wait=0&all=1", timeout=10)
        if level == "key" and "events" in r:
            r["events"] = [e for e in r["events"] if e.get("type") in bb.KEY_TYPES]
        if tab and "events" in r:
            r["events"] = [e for e in r["events"] if e.get("tab") == tab]
        return r
    return json.dumps(await anyio.to_thread.run_sync(go), ensure_ascii=False, indent=1)


@mcp.tool()
async def snapshot(tree: bool = False, grep: str = "", selector: str = "", depth: int = 0, tab: str = "", frame: str = "",
                   timeout: float = 20) -> str:
    """Form elements with refs (use selector `[data-cb-ref=r12]`), dialogs, frames (with their elements) and the
    start of the page text. tree=True: the accessibility tree of the whole page with its frames instead (roles, names, states;
    what can be used has [ref=a12]: selector `[data-cb-ref=a12]`); for it grep: only lines matching this regex
    (e.g. `button|link "Sign`), selector: only this part of the page, depth: levels."""
    if not (tree or grep or selector or depth):
        return await run({"op": "snapshot", **target(tab, frame, timeout)})
    r = await anyio.to_thread.run_sync(_call, {"op": "tree", "grep": grep, "selector": selector, "depth": depth or None, "tab": tab, "timeout": max(timeout, 45)})
    d = r.get("data") or {}
    return f"{r.get('tab')} {d.get('url')}\n{d.get('title')}\n{d.get('tree') or '(nothing)'}" if r.get("ok") else json.dumps(r, ensure_ascii=False)


@mcp.tool()
async def text(selector: str = "", max: int = 20000, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Visible text of the page or of one element."""
    return await run({"op": "text", "selector": selector, "max": max, **target(tab, frame, timeout)})


@mcp.tool()
async def fill(selector: str, value: str, instant: bool = False, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Set an input / textarea / React-controlled field / contenteditable editor (LinkedIn) to `value`.
    The page shows it being typed letter by letter (~60 chars/s, at most ~1.5 s a field; the field scrolls into view
    first), then the final value is set the usual way, so React / Knockout / rich editors get exactly what an instant
    fill gives. instant=true (or the badge's «подсветка» off, reduced motion, a background tab) inserts it at once."""
    cmd = {"op": "fill", "selector": selector, "value": value, **target(tab, frame, timeout)}
    if instant:
        cmd["instant"] = True
    return await run(cmd)


@mcp.tool()
async def click(selector_or_text: str = "", real: bool = False, button: str = "", double: bool = False, modifiers: list[str] | None = None,
                x: float | None = None, y: float | None = None, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Click an element by CSS selector or by its visible text. A send / submit button: only when Yarik explicitly
    asked to send.
    real=True: with a real mouse (trusted: menus, players, canvas, sites that ignore a plain click); says so when something
    covers the element. Also real: button right | middle, double, modifiers [Control, Shift, Alt], x / y instead of the
    selector (CSS px of the window: a screenshot's px divided by its scale)."""
    return await run({"op": "click", "selector": selector_or_text, "real": real or None, "button": button, "double": double or None,
                      "modifiers": modifiers, "x": x, "y": y, **target(tab, frame, timeout)})


@mcp.tool()
async def press_key(key: str, selector: str = "", tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Press a real key: Enter, Escape, Tab, ArrowDown, F5, a, Control+a, Shift+Tab …, in `selector` or where the focus is."""
    return await run({"op": "press", "key": key, "selector": selector, **target(tab, frame, timeout)})


@mcp.tool()
async def type_text(text: str, selector: str = "", slowly: bool = False, submit: bool = False, tab: str = "", frame: str = "",
                    timeout: float = 60) -> str:
    """Type with a real keyboard, after what is in the field already (`fill` replaces it). slowly: key by key (suggestions,
    games); submit: Enter at the end (a search; a message or an application only when Yarik explicitly asked to
    send it)."""
    return await run({"op": "keys", "selector": selector, "text": text, "slowly": slowly, "submit": submit, **target(tab, frame, timeout)})


@mcp.tool()
async def drag(source: str, target_selector: str = "", dx: float = 0, dy: float = 0, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Drag `source` with a real mouse onto `target_selector` (both selectors or texts), or by dx / dy px (sliders). Both must fit in the window."""
    return await run({"op": "drag", "from": source, "to": target_selector, "dx": dx, "dy": dy, **target(tab, frame, timeout)})


@mcp.tool()
async def dialog(accept: bool = True, text: str | None = None, tab: str = "") -> str:
    """Answer the alert / confirm / prompt (text) / «leave the page?» the page waits with. An op that opened one returns `dialog`.
    Yarik can answer in Chrome as well. A question that decides something for him (delete, pay, send): ask him first."""
    return await run({"op": "dialog", "accept": accept, "text": text, "tab": tab})


@mcp.tool()
async def page_console(level: str = "", limit: int = 100, clear: bool = False, tab: str = "", timeout: float = 20) -> str:
    """The page's console since it was loaded: messages, uncaught errors, failed loads. level: error | warn | info | log | debug."""
    r = await anyio.to_thread.run_sync(_call, {"op": "console", "level": level, "limit": limit, "clear": clear, "tab": tab, "timeout": timeout})
    if not r.get("ok"):
        return json.dumps(r, ensure_ascii=False)
    e = r["data"]["entries"]
    return f"{r['tab']}: {len(e)} of {r['data']['total']}\n" + "\n".join(f"{x['time']} {x['level']}: {x['text']}" + (f"  ({x['at']})" if x["at"] else "") for x in e)


@mcp.tool()
async def network(filter: str = "", id: str = "", reload: bool = False, all: bool = False, limit: int = 100, clear: bool = False,
                  off: bool = False, tab: str = "", timeout: float = 45) -> str:
    """The tab's requests: #id method status type ms url. The first call starts the record (kept until 10 min after the last call);
    reload=True loads the page again with it on. id: the answer's body (text, ≤100 KB). filter: part of the URL; all: images, fonts,
    styles too; off: stop. Tokens and passwords come as ***."""
    r = await anyio.to_thread.run_sync(_call, {"op": "network", "filter": filter, "request": id, "reload": reload or None, "all": all or None, "limit": limit,
                                               "clear": clear or None, "off": off or None, "tab": tab, "timeout": timeout})
    d = r.get("data") or {}
    if not r.get("ok") or "requests" not in d:
        return json.dumps(d if r.get("ok") else r, ensure_ascii=False, indent=1)

    def line(e):
        return " ".join(str(x) for x in (f"#{e['id']}" if "id" in e else "-", e.get("method"), e.get("failure") or e.get("status") or ("…" if e.get("pending") else "?"),
                                         e.get("type"), f"{e['ms']}ms" if "ms" in e else None, e["url"]) if x)
    lines = [line(e) for e in d["requests"]]
    if d.get("earlier"):
        lines += ["", d["note"], *[line(e) for e in d["earlier"]]]
    return f"{r['tab']}: {len(d['requests'])} requests\n" + "\n".join(lines)


@mcp.tool()
async def wait_for(selector: str = "", text: str = "", gone: bool = False, network_idle: bool = False, timeout: float = 10, tab: str = "", frame: str = "") -> str:
    """Wait until `selector` (with `text` in it) or `text` is on the page (gone: no longer), or the page is loaded and its requests are done."""
    if selector or text:
        ok, value, _, _ = await anyio.to_thread.run_sync(CHAIN.wait_for, {"selector": selector, "text": text, "gone": gone, "timeout": timeout, "tab": tab, "frame": frame})
        if not ok or not network_idle:
            return ("ok: " if ok else "ERROR: ") + value
    return await run({"op": "idle", "tab": tab, "timeout": timeout})


@mcp.tool()
async def listen(events: list[str] | None = None, selector: str = "", off: bool = False, tab: str = "") -> str:
    """Record further DOM events of the tab (default click input change submit keydown; also dblclick, keyup, focus, blur, pointerdown,
    scroll, drop, paste, play …), only inside `selector` if given, also on its next pages, until off=True. Read them with
    `events(level="all", tab=…)`: type `dom`. Letters typed into fields come as •."""
    return await run({"op": "listen", "events": events, "selector": selector, "off": off or None, "tab": tab})


@mcp.tool()
async def history(go: str = "reload", tab: str = "", timeout: float = 20) -> str:
    """The tab's back | forward | reload; answers with the page it arrived at."""
    return await run({"op": "history", "go": go, "tab": tab, "timeout": timeout})


@mcp.tool()
async def show_tab(tab: str = "") -> str:
    """Bring a tab to the front of Yarik's screen (only when he asks to see it: everything else works in the background)."""
    return await run({"op": "show", "tab": tab})


@mcp.tool()
async def video_frames(frames: int = 10, interval_ms: int = 500, selector: str = "", tab: str = "", frame: str = "") -> types.CallToolResult:
    """Watch a video: `frames` (≤30) pictures of the playing <video> (or of `selector`, or of the window), one per interval_ms, each
    with its time. No sound. Protected films come out black."""
    r = await anyio.to_thread.run_sync(_call, {"op": "video", "frames": frames, "interval": interval_ms, "selector": selector,
                                               **target(tab, frame, 30 + frames * (interval_ms / 1000 + 1))})
    if not r.get("ok") or "frames" not in (r.get("data") or {}):
        return _result([json.dumps(r, ensure_ascii=False)], None)
    out = [types.TextContent(type="text", text=f"{r.get('tab')}: {r['data']['source']}")]
    for i, f in enumerate(r["data"]["frames"], 1):
        out += [types.TextContent(type="text", text=f"{i}" + (f" @ {f['time']}" if f["time"] else "")), types.ImageContent(type="image", data=f["jpeg"], mimeType="image/jpeg")]
    return types.CallToolResult(content=out)


@mcp.tool()
async def hover(selector: str, note: str = "", events: bool = True, hold: float = 4, tab: str = "", frame: str = "",
                timeout: float = 20) -> str:
    """Point at an element without clicking it: your cursor flies there and frames it with `note` (a short caption for
    Yarik, e.g. «вот эта кнопка»; default «наведение») for `hold` seconds (0..30), scrolling only if it is off screen.
    selector: like click ([data-cb-ref=r12] from snapshot, CSS, or the visible text of a button / link).
    events=True also moves a virtual mouse onto it (pointerover, pointerenter, mouseover, mouseenter, pointermove,
    mousemove) so JS hover menus / tooltips open; it stays there until your next op on another element, which sends the
    leave events. CSS :hover and native title tooltips cannot be triggered from JS. Never clicks, focuses or types.
    Returns hovered {tag, text, rect, title?}, `changed` (the page changed within ~1 s) and `appeared` (new visible text)."""
    return await run({"op": "hover", "selector": selector, "note": note, "events": events, "hold": hold,
                      **target(tab, frame, timeout)})


@mcp.tool()
async def select(selector: str, text: str = "", free: bool = False, values: list[str] | None = None, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Choose an option whose text equals (or starts with / contains) `text`.

    Works on a native <select> and on comboboxes (react-select, Oracle picklists, MUI Autocomplete, [role=combobox]):
    `selector` is the combobox input or its container; the text is typed, the list awaited and the option clicked.
    free=True: only an option with exactly this text is picked; otherwise the typed text is kept as the value
    (for skills / schools missing from the list: «Python» stays «Python», not «Python in Azure»).
    values: several options of a <select multiple>, by value or text; the others are cleared.
    """
    return await run({"op": "select", "selector": selector, "text": text, "free": free, "values": values, **target(tab, frame, timeout)})


@mcp.tool()
async def check(selector: str, checked: bool = True, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Check or uncheck a checkbox."""
    return await run({"op": "check", "selector": selector, "checked": checked, **target(tab, frame, timeout)})


@mcp.tool()
async def radio(name: str, text: str, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Pick the radio button in group `name` whose label equals (or starts with) `text`."""
    return await run({"op": "radio", "name": name, "text": text, **target(tab, frame, timeout)})


@mcp.tool()
async def upload(path: str = "", selector: str = "", paths: list[str] | None = None, tab: str = "", frame: str = "", timeout: float = 45) -> str:
    """Attach a file: one under cv/ (cv/CV.pdf) or any by its full path, `paths` for several. selector: the file input or the button
    that opens the chooser; without it the CV-looking input. Only files Yarik meant for this site; keys and passwords are refused."""
    return await run({"op": "upload", "path": path, "paths": paths, "selector": selector, **target(tab, frame, timeout)})


@mcp.tool()
async def save_file(what: str | list[str], all: bool = False, to: str = "", name: str = "", tab: str = "", frame: str = "", timeout: float = 120) -> str:
    """Save files of the site to the disk and get their full paths. what: a URL, or a selector / visible text of a picture, video, canvas,
    svg, link to a file, or of the button that downloads (it is pressed, the download is caught); a list for several; all=True:
    every match of the selector (a gallery, ≤ 100). With the site's cookies, also in a background tab.
    to: a folder or a file name, relative to your project (e.g. `assets/`); default D:/BrowserUI-Elitra/uploads/files/<your session>/.
    An existing file is never overwritten: «name (2)»."""
    lines, bad = [], 0
    for w in [what] if isinstance(what, str) else what:
        key = "url" if re.match(r"(https?|data|blob):", w, re.I) else "selector"
        r = await anyio.to_thread.run_sync(_call, {"op": "save", key: w, "all": all or None, "to": to, "name": name, **target(tab, frame, timeout)})
        d = r.get("data") or {}
        if not r.get("ok"):
            bad += 1
            lines.append(f"ERROR {w[:120]}: {r.get('error')}")
        lines += [f"{f['path']}  ({f.get('size')} bytes, {f.get('type') or '?'})" + (f"  ERROR {f['error']}" if f.get("error") else "") if "path" in f
                  else f"{f.get('coming')}: {f.get('note')}" for f in d.get("files", [])]
        lines += [f"not saved: {e}" for e in d.get("errors", [])]
        if d.get("left"):
            lines.append(f"{d['left']} more matches left out (100 at a time)")
    return "\n".join(lines)


@mcp.tool()
async def files(limit: int = 20, everyone: bool = False, wait: float = 0) -> str:
    """Where things were saved: full paths of your files from sites (save_file, downloads your clicks started, Yarik's downloads in your
    tabs, screenshots), newest first. everyone: of all sessions. wait: up to so many seconds for downloads still on their way."""
    r = await anyio.to_thread.run_sync(_call, {"op": "files", "limit": limit, "all": everyone, "wait": wait})
    if not r.get("ok"):
        return json.dumps(r, ensure_ascii=False)
    lines = [f"{f['ts'][5:16]} {f['kind']}  {f['path']}  ({f.get('size')} bytes)" + (f" {f['label']}" if f.get("label") else "") for f in r["files"]]
    return "\n".join([*(f"on its way: {n}" for n in r.get("coming", [])), *(lines or ["nothing saved yet"]), f"folder: {r['folder']}"])


@mcp.tool()
async def scroll(selector: str = "", dy: float | None = None, dx: float | None = None, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Scroll an element (or the page) into view; with dy / dx (px, + = down / right) scroll the page or the list `selector` is in."""
    return await run({"op": "scroll", "selector": selector, "dx": dx, "dy": dy, **target(tab, frame, timeout)})


@mcp.tool()
async def navigate(url: str, tab: str = "", timeout: float = 20) -> str:
    """Load `url` in the shared tab (answers first, then leaves). Never repeat a navigate that timed out: check tabs."""
    return await run({"op": "navigate", "url": url, "tab": tab, "timeout": timeout})


@mcp.tool()
async def open_tab(url: str, active: bool = False, group: str = "", timeout: float = 30) -> str:
    """Open `url` (full address) in a new Chrome tab, also when nothing is shared. It is bound to you and joins the tab group
    named after your session. Answers {tab, url, title, group} once the page is there. active: bring it to the front (default:
    it opens in the background and does not disturb Yarik). group: a further group of yours, titled «session: <group>»."""
    return await run({"op": "open", "url": url, "active": active, "group": group, "timeout": timeout})


@mcp.tool()
async def close_tabs(tabs: list[str], timeout: float = 20) -> str:
    """Close tabs bound to you (ids tXXXX). Close the ones you opened when you no longer need them; a tab Yarik bound to you only
    when asked to. `left`: the page asks whether to leave it, Yarik answers in Chrome."""
    return await run({"op": "close", "tabs": tabs, "timeout": timeout})


@mcp.tool()
async def group_tabs(tabs: list[str] | None = None, group: str = "", timeout: float = 20) -> str:
    """Sort tabs bound to you into Chrome tab groups. All of them are always in the group named after your session; `group` puts `tabs`
    (ids) into a further one, titled «session: <group>», and "" back into the main one. Without arguments: which tabs are in it."""
    return await run({"op": "group", "tabs": tabs, "group": group, "timeout": timeout})


@mcp.tool()
async def eval_js(js: str, selector: str = "", tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Run JavaScript in the page and return its value (an expression, or `(() => {...})()`). selector: js is a function of that element, `el => el.value`."""
    if selector:
        js = f"(({js}))(document.querySelector({json.dumps(selector)}))"
    return await run({"op": "eval", "js": js, **target(tab, frame, timeout)})


@mcp.tool()
async def css(css: str, persist: bool = False, tab: str = "", timeout: float = 20) -> str:
    """Add CSS to the page; persist keeps it for this site on every load ("" with persist clears it)."""
    return await run({"op": "css", "css": css, "persist": persist, "tab": tab, "timeout": timeout})


@mcp.tool()
async def screenshot(tab: str = "", full_page: bool = False, timeout: float = 45) -> str:
    """PNG of a shared tab, also when it is in the background or behind other windows (Yarik need not show it).
    Saved as D:/BrowserUI-Elitra/uploads/shots/<tab>-<YYYYmmdd-HHMMSS>.png; returns {path, width, height, method}:
    Read the path to look at it. full_page: the whole page, cut at 16384 px (`truncated`). Needs the Chrome extension
    BrowserUI Elitra 1.1.0+ (extension/); a background capture briefly shows Chrome's «started debugging» bar.
    A minimized Chrome window may fail (the error then asks to restore it)."""
    return await run({"op": "screenshot", "fullPage": full_page, "tab": tab, "timeout": timeout})


@mcp.tool()
async def command(json_cmd: str) -> str:
    """Any bridge op as JSON, e.g. {"op":"wait","ms":1500} or {"op":"text","selector":"main","tab":"tabc12"}."""
    try:
        cmd = json.loads(json_cmd)
    except ValueError as e:
        return json.dumps({"ok": False, "error": f"bad json: {e}"})
    return await run(cmd)


@mcp.tool()
async def scripts(host: str = "") -> str:
    """Page scripts saved for sites (without code): id, name, match (hosts), auto, file. host: only those for it."""
    return await run({"op": "scripts", "host": host})


@mcp.tool()
async def script_get(id: str) -> str:
    """One page script with its code."""
    return await run({"op": "script_get", "id": id})


@mcp.tool()
async def script_save(name: str = "", match: str = "", code: str = "", file: str = "", auto: bool | None = None,
                      id: str = "", widgets: list | None = None, css: str | None = None, scene: bool | None = None) -> str:
    """Save a page script for sites; their pages show its widgets on the badge (default: «▶ name» and «авто»).
    match: hosts, comma separated (github.com covers its subdomains; * = every site); kept as is when updating.
    code (or file: path to a .js file): the body of `async function (panel)` run in the page; it may return a
    function that stops it (the ■ button calls it). Checked with `node --check` before saving.
    auto: run on every page load (None: keep the current value; a new script starts with False).
    widgets: its controls on the badge, left to right (None: keep; []: back to the default), like Explorer Panels:
      {type: run} ▶/■ · {type: auto} · {type: button, label, do} (do: run|stop|toggle|auto or the script's action,
      panel.on(do, fn)) · {type: toggle, value, label, default} · {type: slider, value, min, max, step, default,
      label, width, unit} · {type: select, value, options, label, default} · {type: text, text: "wind {wind}"} ·
      {type: status, value, label} (running/ok green, starting yellow, failed red) · {type: slot, name} (the script
      fills panel.slot(name) with any HTML) · {type: separator}. Any widget: tooltip, when: running|stopped.
      In the script: panel.get(name), panel.on(name, fn(value)), panel.set(name, value), panel.slot(name),
      panel.flash(text). Settings (slider / toggle / select) are kept per script across reloads.
    css: static CSS of the script (None: keep; "": remove). While the script is «авто» the extension injects it
      before the first paint (document-start, from its stored copy), so the page never shows its default look
      between navigations; put the look there and keep only the logic in code. Removed when the script stops.
    scene: True for a scene (restyles the whole page: a hall around the player, a theme...). One scene per tab:
      starting another replaces it seamlessly (the old look stays until the new one is drawn), no stop needed.
      None keeps the current value. Read D:/BrowserUI-Elitra/docs/SCENES.md before writing one: `panel.scene.from`
      (swapped in: skip the intro), `panel.scene.shared`, `panel.keep(name, factory)` (survives hot swaps),
      return {dispose, update} or an undo function.
    id: defaults to a slug of name; the same id replaces the script. Pages already open where it runs pick up the new
    code at once (hot swap: stop + start, scenes keep their look and panel.keep objects); widgets update at once.
    A `// @name / @match / @auto / @id / @scene / @widgets` header and a `/* @css ... */` block in the code fill the
    parameters not given (id: else the file's name), see docs/CHEAP_SCRIPTS.md; `mod` = save + run + look in one call."""
    if file:
        try:
            code = pathlib.Path(file).read_text(encoding="utf-8-sig")
        except OSError as e:
            return json.dumps({"ok": False, "error": f"file: {e}"}, ensure_ascii=False)
    head = bb.parse_header(code)
    id = id or head.get("id") or (pathlib.Path(file).stem if file and head else "")
    name, match = name or head.get("name", ""), match or head.get("match", "")
    css = head.get("css") if css is None else css
    scene = head.get("scene") if scene is None else scene
    if widgets is None and head.get("widgets"):
        widgets = head["widgets"]
    if auto is None and "auto" in head:
        auto = await anyio.to_thread.run_sync(_auto_if_new, id or bb.slug(name), head["auto"])
    cmd = {"op": "script_save", "name": name, "match": match, "code": code, "id": id}
    if auto is not None:
        cmd["auto"] = auto
    if isinstance(widgets, str):
        cmd["widgets"] = widgets  # JSON from a header line: the bridge validates it
    elif widgets is not None:
        cmd["widgets"] = widgets if widgets else ""
    if css is not None:
        cmd["css"] = css
    if scene is not None:
        cmd["scene"] = scene
    return await run(cmd)


@mcp.tool()
async def script_auto(id: str, auto: bool = True) -> str:
    """Turn a page script's auto-run (on every load of its sites) on or off; the badge's «авто» does the same."""
    return await run({"op": "script_auto", "id": id, "auto": auto})


@mcp.tool()
async def script_remove(id: str) -> str:
    """Delete a page script (its file and its badge buttons)."""
    return await run({"op": "script_remove", "id": id})


@mcp.tool()
async def script_run(id: str, action: str = "run", tab: str = "", timeout: float = 20, wait: float = 8) -> str:
    """Run (action=run) or stop (action=stop) a page script in a shared tab, like its «▶» / «■» button.
    wait: seconds to wait for the script's setup to finish (default 8); 0 returns as soon as it has started. The
    answer's state is running | done | stopped | error, or starting when the setup is still going (it goes on in the
    page; `scripts`/the badge show its state). Other scripts and page ops are never held up by it."""
    return await run({"op": "script", "script": id, "action": action, "tab": tab, "frame": "top", "timeout": timeout,
                      "wait": wait})


# ------------------------------------------------------------------ cheap scripts: mod / look (docs/CHEAP_SCRIPTS.md)
SHOT_MAX = 800   # device px: the long side of a `mod` / `look` crop (an image costs about w*h/750 tokens)
STALE_RE = re.compile(r"stale|not on this page yet|reload", re.I)


def _auto_if_new(sid, auto):
    """A header's @auto counts only for a new script (later the badge's «авто» decides): None for a known one."""
    r = _call({"op": "scripts"})
    return None if any(d.get("id") == sid for d in r.get("scripts") or []) else auto


def _facts(pr):
    """probe result -> short lines of text."""
    out = []
    for it in pr.get("items") or []:
        if it.get("error") or not it.get("n"):
            out.append(f"{it['sel']}: {it.get('error') or 'NOT FOUND'}")
            continue
        x, y, w, h = it["rect"]
        line = f"{it['sel']}: {it['n']}× · {w}×{h} at {x},{y}" + ("" if it.get("shown") else " · HIDDEN") \
            + ("" if it.get("inView") else " · off-screen")
        if it.get("css"):
            line += " · " + "; ".join(f"{k}: {v}" for k, v in it["css"].items())
        if it.get("text"):
            line += f" · «{it['text']}»"
        out.append(line)
    sc = pr.get("script")
    if sc and (sc.get("error") or sc.get("notes")):
        out.append("script notes: " + " | ".join(([sc["error"]] if sc.get("error") else []) + (sc.get("notes") or [])))
    return out


def _look(tab, check, shot, sid=""):
    """probe the selectors (+ the shot's), then a screenshot cropped to the shot element (or the viewport, halved).
    -> (lines, png bytes | None)"""
    lines, png = [], None
    sels = list(check or [])
    if shot and shot not in ("viewport", "page") and shot not in sels:
        sels.append(shot)
    cmd = {"op": "probe", "selectors": sels, "tab": tab, "timeout": 15}
    if sid:
        cmd["script"] = sid
    if shot and shot not in ("viewport", "page"):
        cmd["into"] = shot
    pr = _call(cmd)
    if not pr.get("ok"):
        err = str(pr.get("error") or "")
        lines.append("probe: " + (err))
        return lines, None
    d = pr.get("data") or {}
    lines += _facts(d)
    if not shot:
        return lines, None
    dpr = float(d.get("dpr") or 1)
    if shot in ("viewport", "page"):
        (sx, sy), (vw, vh) = d["scroll"], d["view"]
        clip = {"x": sx, "y": sy, "width": vw, "height": vh}
    else:
        it = next((i for i in d.get("items") or [] if i.get("sel") == shot), None)
        if not it or not it.get("n") or not it["rect"][2] or not it["rect"][3]:
            lines.append(f"shot: {shot} has no box on the page")
            return lines, None
        pad = 8
        x, y = it["doc"]
        clip = {"x": max(0, x - pad), "y": max(0, y - pad), "width": it["rect"][2] + 2 * pad, "height": it["rect"][3] + 2 * pad}
    clip["scale"] = round(min(1.0, SHOT_MAX / (max(clip["width"], clip["height"]) * dpr)), 3)
    sr = _call({"op": "screenshot", "clip": clip, "tab": tab, "timeout": 45})
    path = (sr.get("data") or {}).get("path") if sr.get("ok") else None
    if not path:
        lines.append("shot: " + str(sr.get("error") or "no image"))
        return lines, None
    try:
        png = pathlib.Path(path).read_bytes()
    except OSError as e:
        lines.append(f"shot: {e}")
        return lines, None
    sz = bb.png_size(png) or (0, 0)
    lines.append(f"shot: {path} ({sz[0]}×{sz[1]})")
    return lines, png


def _result(lines, png):
    content = [types.TextContent(type="text", text="\n".join(lines))]
    if png:
        content.append(types.ImageContent(type="image", data=base64.b64encode(png).decode(), mimeType="image/png"))
    return types.CallToolResult(content=content)


def _save_file(file):
    """Save a page script from its file (the header fills the parameters) -> (lines, script id or None on failure)."""
    path = pathlib.Path(file)
    try:
        code = path.read_text(encoding="utf-8-sig")
    except OSError as e:
        return [f"file: {e}"], None
    head = bb.parse_header(code)
    sid = str(head.get("id") or path.stem).lower()
    cmd = {"op": "script_save", "id": sid, "name": head.get("name", ""), "match": head.get("match", ""), "code": code}
    for k in ("css", "scene", "widgets"):
        if k in head:
            cmd[k] = head[k]
    if "auto" in head and _auto_if_new(sid, head["auto"]) is not None:
        cmd["auto"] = head["auto"]
    r = _call(cmd)
    if not r.get("ok"):
        return [f"save {sid}: {r.get('error')}"], None
    s = r["script"]
    return [f"saved {sid} · {', '.join(s['match'])}" + (" · auto" if s.get("auto") else "") + (" · scene" if s.get("scene") else "")], sid


def _mod(file, tab, shot, check, run_it):
    lines, sid = _save_file(file)
    if not sid:
        return lines, None
    if run_it:
        run = {"op": "script", "script": sid, "action": "run", "tab": tab, "frame": "top", "timeout": 25, "wait": 8}
        rr = _call(run)
        if not rr.get("ok") and STALE_RE.search(str(rr.get("error") or "")) and rr.get("tab"):
            tab = rr["tab"]  # the page ignores new code until it is reloaded (GitHub, Gmail): reload it and run again
            url = ((_call({"op": "tabs"}).get("tabs") or {}).get(tab) or {}).get("url")
            if url:
                _call({"op": "navigate", "url": url, "reload": True, "tab": tab, "timeout": 20})
                time.sleep(2.5)
                rr = _call({**run, "tab": tab, "timeout": 40})
                lines.append("the page was reloaded (it takes new script code only on a load)")
        tab = rr.get("tab") or tab
        if rr.get("ok"):
            dd = rr.get("data") or {}
            lines.append(f"run: {dd.get('state')} {dd.get('ms', '')}ms in {tab}")
        else:
            lines.append(f"run: ERROR {rr.get('error')}")
        time.sleep(0.5)  # a frame or two: loops, mounts, the CSS
    more, png = _look(tab, check, shot, sid)
    return lines + more, png


@mcp.tool()
async def mod(file: str, shot: str = "", check: list[str] | None = None, run: bool = True, tab: str = "") -> types.CallToolResult:
    """Save + run + check a page script in ONE call (read D:/BrowserUI-Elitra/docs/CHEAP_SCRIPTS.md first).
    file: the .js (D:/BrowserUI-Elitra/data/page-scripts/<id>.js) with its header (// @name, // @match, // @auto,
    /* @css */; id = file name). Runs it in your tab (reloads the page when it ignores new code: GitHub, Gmail).
    check: CSS selectors -> count, size, position, shown, text as text. shot: a selector -> a cropped image of that
    element comes back inline (`viewport` = the visible page, scaled down). Remove a test script with script_remove."""
    return _result(*await anyio.to_thread.run_sync(_mod, file, tab, shot, check, run))


@mcp.tool()
async def look(check: list[str] | None = None, shot: str = "", tab: str = "") -> types.CallToolResult:
    """Cheap look at the page: check = CSS selectors -> count, size,
    position, shown, text; shot = a selector (cropped image of it, inline) or `viewport` (scaled down)."""
    return _result(*await anyio.to_thread.run_sync(_look, tab, check, shot if (shot or check) else "viewport"))


# ------------------------------------------------------------------ chains and queued jobs (docs/CHEAP_SCRIPTS.md «Chains»)
def _chain_look(s):
    check, shot = s.get("check"), s.get("shot") or ""
    return _look(s.get("tab", ""), check, shot if (shot or check) else "viewport")


def _chain_save(s):
    lines, sid = _save_file(s.get("file", ""))
    return (lines if sid else [f"ERROR {x}" for x in lines]), None


CHAIN = chain_mod.Runner(_call, {"look": _chain_look, "script_save": _chain_save,
                                 "mod": lambda s: _mod(s.get("file", ""), s.get("tab", ""), s.get("shot") or "", s.get("check"),
                                                       s.get("run", True))})
JOBS = chain_mod.Jobs(CHAIN)


def _text_images(lines, images):
    return _result(lines, None) if not images else types.CallToolResult(content=[
        types.TextContent(type="text", text="\n".join(lines)),
        *[types.ImageContent(type="image", data=base64.b64encode(p).decode(), mimeType="image/png") for p in images]])


@mcp.tool()
async def chain(steps: list[dict], tab: str = "", on_error: str = "stop", wait: bool = True) -> types.CallToolResult:
    """Run many page ops in ONE call, in order, without a round trip each. steps: [{op, ...that tool's params}]; ops:
    navigate click fill select check radio hover scroll text snapshot eval probe screenshot script css upload open,
    press {key} keys {text} drag {from, to} dialog console network idle history {go} tree,
    wait_for {selector|text, gone, timeout}, sleep {ms}, look, mod, script_save {file}. Per step: timeout, optional,
    max (value chars, 200), full. "{{2.value}}" = a field of step 2's result. Stops at an error (on_error=continue
    goes on) and always at a refusal; a chain never presses send / submit (asked to send: `click`). Returns one short line per step.
    wait=false: queue it (per tab, in order) and get a job id at once; `jobs` collects. Docs: CHEAP_SCRIPTS.md «Chains»."""
    if not wait:
        jid, ahead = JOBS.submit(steps, tab, on_error)
        return _result([f"{jid} queued" + (f" after {ahead} job(s) of this tab" if ahead else "") + ": jobs() collects"], None)
    lines, images, _ok = await anyio.to_thread.run_sync(CHAIN.run, steps, tab, on_error)
    return _text_images(lines, images)


@mcp.tool()
async def jobs(job: str = "", wait: float = 0, cancel: str = "") -> types.CallToolResult:
    """Queued chains (chain wait=false): finished ones not shown yet + the state of the others; job: only that one;
    wait: up to that many s (<=120) for it / any to finish; cancel: a job id (stops before its next step)."""
    if cancel:
        return _result([f"{cancel}: " + ("cancelling" if JOBS.cancel(cancel) else "no such job")], None)
    lines, images = await anyio.to_thread.run_sync(JOBS.collect, job, wait)
    return _text_images(lines, images)


@mcp.tool()
async def launchers() -> str:
    """Folders bound to the badge's «▸ Claude» button."""
    return await run({"op": "launchers"})


@mcp.tool()
async def bind_folder(folder: str = "", label: str = "") -> str:
    """Bind a project folder to the badge's «▸ Claude» button: pressing it (or Alt+Shift+C) shares the tab and
    starts `claude --continue "чекни вкладку ..."` in that folder as a terminal session of the console (no window).
    Default folder: this Claude session's folder."""
    return await run({"op": "bind", "folder": folder or os.getcwd(), "label": label})


@mcp.tool()
async def unbind_folder(id_or_folder: str) -> str:
    """Remove a bound folder (by launcher id or folder path)."""
    return await run({"op": "unbind", "id": id_or_folder})


@mcp.tool()
async def connect_browser() -> str:
    """Connect this session to the Elitra browser console («используй browser elitra», «подключись к браузеру»): the user
    then continues the chat with this session from the browser. Returns what to do next."""
    return await anyio.to_thread.run_sync(elitra.set_chat, True)


@mcp.tool()
async def watch_tab(tab: str) -> str:
    """Get the live events (clicks, page loads, selections, dialogs, form submits, new tabs) of a shared tab, and of the tabs
    opened from it, as channel events `#tab <id> HH:MM:SS <what>` (via=tab_event). Use it when you were asked «чекни вкладку tXXXX»
    in the terminal; from the browser console that message subscribes you automatically. Without the channel flag it returns
    the Monitor command to run instead."""
    return await anyio.to_thread.run_sync(elitra.watch_tab, tab, True)


@mcp.tool()
async def unwatch_tab(tab: str) -> str:
    """Stop the live events of a tab given to watch_tab."""
    return await anyio.to_thread.run_sync(elitra.watch_tab, tab, False)


@mcp.tool()
async def disconnect_browser() -> str:
    """Remove this session from the Elitra browser console's chat list (undo connect_browser)."""
    return await anyio.to_thread.run_sync(elitra.set_chat, False)


@mcp.tool()
async def console_status() -> str:
    """Is the Elitra browser console reachable, and under which session id this session is registered."""
    return json.dumps(elitra.status(), ensure_ascii=False)


def _api(method, path, body=None, timeout=90):
    """One call to the Elitra console HTTP API; errors come back as {ok: false, error}."""
    try:
        return elitra.http(method, path, body, timeout)
    except urllib.error.HTTPError as e:
        try:  # the server's own {error} (400: bad input) says more than the code
            body = json.loads(e.read().decode("utf-8"))
            if isinstance(body, dict) and body.get("error"):
                return {**body, "ok": False}
        except (OSError, ValueError):
            pass
        return {"ok": False, "error": f"HTTP {e.code} {path}" + (" (endpoint missing: server not restarted?)" if e.code == 404 else "")}
    except (OSError, ValueError) as e:
        return {"ok": False, "error": f"Elitra console not reachable ({elitra.BASE}): {e}"}


async def api(method, path, body=None, timeout=90):
    res = await anyio.to_thread.run_sync(_api, method, path, body, timeout)
    return json.dumps(res, ensure_ascii=False, indent=1)


# ---- projects, background tasks, pinned links: same functions as the ⋮ menu and Explorer Panels (docs/PARITY.md)

@mcp.tool()
async def project_list() -> str:
    """Registered projects (the browser's ProjectsBar): id, name, path, has_session, listening."""
    return await api("GET", "/api/projects")


@mcp.tool()
async def project_add(path: str, name: str = "", dry_run: bool = False) -> str:
    """Register a folder as a project and start a Claude session there, in the console's own terminal (termhost, no
    window; dry_run: register only, no session). The host unavailable: ok false + error (the project stays registered)."""
    return await api("POST", "/api/projects/add", {"path": path, **({"name": name} if name else {}), **({"dry_run": True} if dry_run else {})})


@mcp.tool()
async def project_remove(id: str) -> str:
    """Unregister a project by id (the elitra project cannot be removed)."""
    return await api("POST", "/api/projects/remove", {"id": id})


# ---- terminal sessions: Claude Code in the hidden terminals of the termhost (127.0.0.1:8791), shown by the console (docs/PARITY.md)

def _term(method, path, body=None, timeout=15.0):
    mod = bb.termhost_mod()
    if not mod:
        return {"ok": False, "error": "no termhost/ next to the bridge"}
    code, r = mod.call(method, path, body, timeout=timeout)
    if not code:
        return {"ok": False, "error": f"the terminal host (127.0.0.1:{mod.port()}) does not answer: {r.get('error')}"}
    return r


TERM_FIELDS = ("id", "folder", "title", "state", "waitingFor", "startPrompt", "claudeSessionId", "lost", "exitCode", "mode", "created")


@mcp.tool()
async def terminal_list() -> str:
    """Claude Code sessions in the Elitra console's own terminals (termhost: no terminal windows): id, folder, title, state
    (starting | busy | idle | waiting = needs Yarik: a permission prompt, a question | dead), waitingFor, startPrompt
    (channels | trust: a start question waiting for Yarik's Enter), claudeSessionId, lost (it ended with the previous host:
    terminal_new(mode="resume") continues it)."""
    r = await anyio.to_thread.run_sync(_term, "GET", "/api/sessions")
    if isinstance(r.get("sessions"), list):
        r = {"ok": True, "sessions": [{k: s.get(k) for k in TERM_FIELDS} for s in r["sessions"]]}
    return json.dumps(r, ensure_ascii=False, indent=1)


@mcp.tool()
async def terminal_new(folder: str, mode: str = "new", resume: str = "", prompt: str = "", title: str = "") -> str:
    """Start Claude Code in `folder` as a terminal session of the console (no window; Yarik sees it as a session tab with
    the Elitra channel). mode: new | continue | resume (resume = a Claude session id, e.g. claudeSessionId from
    terminal_list). prompt: its first message (optional). It stops at its start question until Yarik presses Enter."""
    if resume and mode == "new":
        mode = "resume"
    if mode not in ("new", "continue", "resume"):
        return json.dumps({"ok": False, "error": "mode must be new | continue | resume"})
    mod = bb.termhost_mod()
    if not mod:
        return json.dumps({"ok": False, "error": "no termhost/ next to the bridge"})
    r = await anyio.to_thread.run_sync(lambda: mod.launch(folder, mode=mode, prompt=prompt, title=title, resume=resume or None))
    if r.get("ok"):
        r = {"ok": True, "session": {k: r["session"].get(k) for k in TERM_FIELDS}}
    return json.dumps(r, ensure_ascii=False, indent=1)


@mcp.tool()
async def terminal_kill(id: str, remove: bool = False) -> str:
    """End a terminal session (id from terminal_list); remove=True drops an ended one from the list instead."""
    r = await anyio.to_thread.run_sync(_term, "POST", f"/api/sessions/{urllib.parse.quote(id)}/{'remove' if remove else 'kill'}", {})
    return json.dumps(r, ensure_ascii=False, indent=1)


@mcp.tool()
async def task_list(project: str = "elitra") -> str:
    """Running background commands / monitors / agents of a project's session (the ⋮ menu «Задачи»)."""
    res = await anyio.to_thread.run_sync(_api, "GET", "/api/console?project=" + urllib.parse.quote(project), None, 30)
    if isinstance(res, dict) and "tasks" in res:
        res = {"ok": True, "tasks": res["tasks"]}
    return json.dumps(res, ensure_ascii=False, indent=1)


@mcp.tool()
async def task_control(id: str, action: str, project: str = "elitra") -> str:
    """Ask a project's Claude session to `stop` or `restart` a background command / monitor (id from task_list)."""
    if action not in ("stop", "restart"):
        return json.dumps({"ok": False, "error": "action must be stop | restart"})
    return await api("POST", "/api/task", {"id": id, "action": action, "project": project})


@mcp.tool()
async def pin_list(project: str = "elitra") -> str:
    """Pinned links of a project's console (the ⋮ menu chips)."""
    res = await anyio.to_thread.run_sync(_api, "GET", "/api/console?project=" + urllib.parse.quote(project), None, 30)
    ui = res.get("ui") if isinstance(res, dict) else None
    return json.dumps({"ok": True, "pinned": (ui or {}).get("pinned", [])} if ui is not None else res, ensure_ascii=False, indent=1)


@mcp.tool()
async def pin_add(href: str, label: str = "", project: str = "elitra") -> str:
    """Pin a link (http/https) to a project's console menu."""
    return await api("POST", "/api/pin", {"href": href, "label": label, "project": project})


@mcp.tool()
async def pin_remove(href: str, project: str = "elitra") -> str:
    """Unpin a link."""
    return await api("POST", "/api/unpin", {"href": href, "project": project})


# ---- looks: same as the ⋮ menu «Тема» and the panel menu «Консоль» → «Тема: …» (docs/PARITY.md)

@mcp.tool()
async def theme_list() -> str:
    """Console themes: the active one ("" = the base Claude look) and the names of ui/themes/*.css. Light: winxp = Windows XP,
    autumn98 = Осень 98, xp-zephyr = XP Зефир (pink / blue), xp-sky = XP Небо (sky blue + blush). Dark pastel XP (film grain):
    xp-cottoncandy = XP Сахарная вата (pink → baby blue), xp-sakura = XP Сакура, xp-sunset = XP Закат, xp-y2k = XP Y2K,
    xp-lavender = XP Лаванда, xp-peach = XP Персик, xp-bronze = XP Бронза,
    xp-copper = XP Медь, xp-rosegold = XP Розовое золото, xp-garnet = XP Гранат (bronze → dark bordeaux), xp-mint = XP Мята, xp-powder = XP Пудра."""
    return await api("GET", "/api/theme")


@mcp.tool()
async def theme_set(theme: str) -> str:
    """Switch the console's look: a name from theme_list, or "" / "claude" for the base Claude look. Open pages restyle live."""
    name = "" if theme.strip().lower() in ("", "claude", "none") else theme.strip()
    return await api("POST", "/api/theme", {"theme": name})


# ---- «События в консоль»: same as the ⋮ menu tile and the panel menu «Консоль» → «События юзера: вкл / выкл» (docs/PARITY.md)

@mcp.tool()
async def user_events(on: bool | None = None, tab: str | None = None) -> str:
    """Get (on omitted) or set the switch «События в консоль»: whether Yarik's actions in shared tabs (pages, clicks,
    selections, dialogs, submits…) are pushed live to Claude sessions and the console as `#tab …` lines. Off: nothing is pushed
    to any session; the `events` tool still returns the log on request. Without `tab`: the global switch (all tabs and sessions);
    with `tab` (tXXXX): that one tab's switch (the 🔔 button next to the tab's binding in the console), -> tab_on = its events
    are pushed (its switch and the global one are on). Kept by the server."""
    q = f"?tab={urllib.parse.quote(tab)}" if tab else ""
    if on is None:
        return await api("GET", "/api/user_events" + q)
    return await api("POST", "/api/user_events", dict({"on": bool(on)}, **({"tab": tab} if tab else {})))


# ---- session tab names: same as a double click / F2 on a console tab and the panel item «Переименовать вкладку» (docs/PARITY.md)

@mcp.tool()
async def tab_list() -> str:
    """The console's session tabs: origins (running sessions; default = the main one) and projects, with folder, path,
    title and `label` (the name Yarik gave the tab; "" = the folder name is shown)."""
    return await api("GET", "/api/tabs")


@mcp.tool()
async def tab_rename(id_or_folder: str, label: str = "") -> str:
    """Rename a console session tab (max 40 chars; "" = back to the folder name). id_or_folder: a session id (or its
    first 8+ chars, or o-xxxxxxxx), a project id, a folder path or folder name, or the tab's current name. The name is
    kept by the server and also follows the next session in that folder (a restart or /clear changes the session id)."""
    return await api("POST", "/api/tabs/rename", {"target": id_or_folder, "label": label})


async def serve():
    """FastMCP's stdio loop, plus the experimental `claude/channel` capability and channel notifications."""
    server = mcp._mcp_server
    loop = asyncio.get_running_loop()
    opts = server.create_initialization_options(experimental_capabilities={"claude/channel": {}})
    handler = server.request_handlers[types.ListToolsRequest]

    async def list_tools(req):  # the client lists tools right after initialization: channel pushes are safe from here on
        elitra.READY.set()
        return await handler(req)
    server.request_handlers[types.ListToolsRequest] = list_tools

    async with stdio_server() as (read, write):
        async def notify(item):
            meta = item.get("meta") or {"via": "browser_console", "msg_id": str(item.get("id", "")), "ts": str(item.get("ts", ""))}
            note = types.JSONRPCNotification(jsonrpc="2.0", method="notifications/claude/channel",
                                             params={"content": item["text"], "meta": meta})
            await write.send(SessionMessage(types.JSONRPCMessage(note)))
        elitra.start(lambda item: asyncio.run_coroutine_threadsafe(notify(item), loop).result(10))
        try:
            await server.run(read, write, opts)
        finally:
            await anyio.to_thread.run_sync(elitra.shutdown)


if __name__ == "__main__":
    anyio.run(serve)
