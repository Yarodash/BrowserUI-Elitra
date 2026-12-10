"""MCP server of Browser Elitra: Claude sees and drives the Chrome tabs Yarik shares (Tampermonkey badge
«Elitra: раздать доступ к вкладке») and talks with the Elitra browser console. A thin wrapper over
bridge/elitra_bridge.py: every tool sends one command to the bridge API (127.0.0.1:8766, hosted by the Browser
Elitra server, server.py) and starts that server first if it is not running.

Register (user scope):  claude mcp add -s user browser-elitra -- D:/BrowserUI-Elitra/.venv/Scripts/python.exe -I D:/BrowserUI-Elitra/mcp/browser_elitra_mcp.py
"""
import asyncio
import json
import os
import pathlib
import sys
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

INSTRUCTIONS = """Browser Elitra: the Chrome tabs Yarik shares with you (badge bottom-left «Elitra: раздать доступ к вкладке») and his browser console.
Typical flow: tabs → snapshot (elements with refs like [data-cb-ref=r12]) → fill / select / click by that selector → snapshot again.
Without `tab`, a command goes to the shared tab Yarik used last. `frame`: top | frame id | part of the frame url (default: top, then each frame).
Yarik presses Send / Submit himself: click refuses send / submit buttons; never touch captchas. Passwords come as ***.
`events` returns what Yarik did in shared tabs (pages, clicks, typing, dialogs, selected text); pass `since` = the last `seq` you saw.
A `selection` event means Yarik highlighted that text: usually he wants you to look at it (explain, use or answer it).
If you were started with a prompt like «чекни вкладку tXXXX», call `tabs`, then `snapshot` / `text` for that tab, then
call `watch_tab(tab)` (`unwatch_tab` stops): live events of that tab and of every tab opened from it (see `share` with reason child)
then arrive as <channel source="browser-elitra" via="tab_event" tab="tXXXX"> events with `#tab <id> HH:MM:SS <what>` text. A «чекни вкладку
tXXXX» message from the browser console subscribes you by itself. Only a session started WITHOUT the channel flag needs the Monitor
tool instead (persistent): `python -u -I D:/BrowserUI-Elitra/inbox_watch.py --origin <your session id> --tab tXXXX` (watch_tab returns
the exact line).
`screenshot` saves a PNG of a shared tab (also a background one: no need to ask Yarik to show it) and returns its path: Read it.
`bind_folder` binds a project folder to the badge's «▸ Claude» button (Claude opens there with --continue).
Page scripts: `script_save` stores JavaScript for a site (match: github.com covers its subdomains, * every site); the
badge then shows its widgets on that site, also in unshared tabs: by default «▶ name» (run / ■ stop) and «авто» (run
on every load); a script may declare its own (buttons, toggles, sliders, selects, text, statuses, free slots), like
Explorer Panels (see script_save). The code is the body of `async function (panel)` run in the page; return a
function that undoes it (the ■ button calls it).
`script_run` runs one in a shared tab. Prefer a page script to repeated eval_js: on GitHub and some other sites
Tampermonkey runs only the first script added to a page, so a second eval_js there needs a reload.

Elitra browser console (the user's chat with Claude in a web page). If the user says something like «используй browser
elitra», «подключись к браузеру / к Elitra / к браузерной консоли», "use browser elitra" / "connect to the browser
console", call the tool `connect_browser` right away (no questions) and follow what it returns; `disconnect_browser`
undoes it. Messages typed in that console arrive as <channel source="browser-elitra" via="browser_console" ...> events
when the session was started with --dangerously-load-development-channels server:browser-elitra: treat each as a
message from the user and answer in plain text (the console shows the transcript, no reply tool needed). Lines
'[фото: path]' are images: Read them. '[ПКМ на URL] …' means the user right-clicked that place on a page.

Infra: `route_prompt` sends a prompt to the best session (router), `infra_request(task)` asks the infra session (the main
Elitra session) to do work for another folder, `infra_requests` / `infra_update` list / answer such requests, `cron_*` manage
scheduled prompts (`cron_add` takes free text like «каждый будний день в 9:00 …»).
Agent work for any folder is requested from the infra agent (`infra_request`); the infra agent may restart itself (`infra_restart`) and edit its
base prompt (`infra_prompt_set`). `infra_agent_*`, `infra_prompt_*`, `infra_settings_*` manage it; `project_*` and `task_*` register
projects and control a session's background tasks (same as the browser ⋮ menu and Explorer Panels).
Debugging Elitra (any session): logs data/logs/elitra-server.log, data/logs/bridge-events.jsonl; health GET
http://127.0.0.1:8790/health; tests `.venv/Scripts/python.exe -I bridge/tests/test_elitra_bridge.py` and `-I tests/test_infra.py`
in D:/BrowserUI-Elitra. You may fix Elitra there and commit a focused fix (`git add <files>`, never -A / amend / reset), then call
`infra_request("review commit <sha>: <what/why>")`; the infra session reviews commits periodically. Work for other folders:
`infra_request`. Never kill processes by name or take ports 8790/8766. Details: D:/BrowserUI-Elitra/docs/INFRA.md."""

mcp = FastMCP("browser-elitra", instructions=INSTRUCTIONS)


def _call(cmd):
    """Send one command; start the Elitra server (it hosts the bridge) once if it is down."""
    cmd = {k: v for k, v in cmd.items() if v is not None and v != ""}
    if "timeout" in cmd:
        cmd["timeout"] = float(cmd["timeout"])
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
    """Shared tabs: id, url, title, seconds since last seen, frames. `default` is the tab commands go to."""
    return await run({"op": "tabs"})


@mcp.tool()
async def events(since: int = 0, level: str = "key", wait: float = 0) -> str:
    """Events from shared tabs after `since` (seq). level: key (pages, shares, submits, dialogs, files, launches) or
    all (also clicks, typing, changes, new chat messages). wait: long-poll up to 25 s for new events."""
    def go():
        r = bb.request("GET", f"/events?since={int(since)}&wait={min(float(wait), 25)}", timeout=40)
        if r.get("down"):
            bb.start()
            r = bb.request("GET", f"/events?since={int(since)}&wait=0", timeout=10)
        if level == "key" and "events" in r:
            r["events"] = [e for e in r["events"] if e.get("type") in bb.KEY_TYPES]
        return r
    return json.dumps(await anyio.to_thread.run_sync(go), ensure_ascii=False, indent=1)


@mcp.tool()
async def snapshot(tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Form elements with refs (use selector `[data-cb-ref=r12]`), dialogs, frames (with their elements) and the
    start of the page text."""
    return await run({"op": "snapshot", **target(tab, frame, timeout)})


@mcp.tool()
async def text(selector: str = "", max: int = 20000, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Visible text of the page or of one element."""
    return await run({"op": "text", "selector": selector, "max": max, **target(tab, frame, timeout)})


@mcp.tool()
async def fill(selector: str, value: str, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Set an input / textarea / React-controlled field / contenteditable editor (LinkedIn) to `value`."""
    return await run({"op": "fill", "selector": selector, "value": value, **target(tab, frame, timeout)})


@mcp.tool()
async def click(selector_or_text: str, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Click an element by CSS selector or by its visible text. Refused for send / submit buttons (Yarik presses those)."""
    return await run({"op": "click", "selector": selector_or_text, **target(tab, frame, timeout)})


@mcp.tool()
async def select(selector: str, text: str, free: bool = False, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Choose an option whose text equals (or starts with / contains) `text`.

    Works on a native <select> and on comboboxes (react-select, Oracle picklists, MUI Autocomplete, [role=combobox]):
    `selector` is the combobox input or its container; the text is typed, the list awaited and the option clicked.
    free=True: only an option with exactly this text is picked; otherwise the typed text is kept as the value
    (for skills / schools missing from the list: «Python» stays «Python», not «Python in Azure»).
    """
    return await run({"op": "select", "selector": selector, "text": text, "free": free, **target(tab, frame, timeout)})


@mcp.tool()
async def check(selector: str, checked: bool = True, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Check or uncheck a checkbox."""
    return await run({"op": "check", "selector": selector, "checked": checked, **target(tab, frame, timeout)})


@mcp.tool()
async def radio(name: str, text: str, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Pick the radio button in group `name` whose label equals (or starts with) `text`."""
    return await run({"op": "radio", "name": name, "text": text, **target(tab, frame, timeout)})


@mcp.tool()
async def upload(path: str, selector: str = "", tab: str = "", frame: str = "", timeout: float = 30) -> str:
    """Attach a file under cv/ (e.g. cv/CV.pdf) to a file input; without a selector, the CV-looking one."""
    return await run({"op": "upload", "path": path, "selector": selector, **target(tab, frame, timeout)})


@mcp.tool()
async def scroll(selector: str = "", tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Scroll an element (or the page) into view."""
    return await run({"op": "scroll", "selector": selector, **target(tab, frame, timeout)})


@mcp.tool()
async def navigate(url: str, tab: str = "", timeout: float = 20) -> str:
    """Load `url` in the shared tab (answers first, then leaves). Never repeat a navigate that timed out: check tabs."""
    return await run({"op": "navigate", "url": url, "tab": tab, "timeout": timeout})


@mcp.tool()
async def open_tab(url: str, tab: str = "", timeout: float = 20) -> str:
    """Open `url` in a new tab; it shares itself if it opens on the same host."""
    return await run({"op": "open", "url": url, "tab": tab, "timeout": timeout})


@mcp.tool()
async def eval_js(js: str, tab: str = "", frame: str = "", timeout: float = 20) -> str:
    """Run JavaScript in the page and return its value (an expression, or `(() => {...})()`)."""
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
async def script_save(name: str, match: str = "", code: str = "", file: str = "", auto: bool | None = None,
                      id: str = "", widgets: list | None = None, css: str | None = None) -> str:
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
    css: static CSS of the script (None: keep; "": remove). While the script is «авто» the userscript injects it
      before the first paint (document-start, from its stored copy), so the page never shows its default look
      between navigations; put the look there and keep only the logic in code. Removed when the script stops.
    id: defaults to a slug of name; the same id replaces the script. Pages already open run new code after a reload
    (widgets update at once)."""
    if file:
        try:
            code = pathlib.Path(file).read_text(encoding="utf-8-sig")
        except OSError as e:
            return json.dumps({"ok": False, "error": f"file: {e}"}, ensure_ascii=False)
    cmd = {"op": "script_save", "name": name, "match": match, "code": code, "id": id}
    if auto is not None:
        cmd["auto"] = auto
    if widgets is not None:
        cmd["widgets"] = widgets if widgets else ""
    if css is not None:
        cmd["css"] = css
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
async def script_run(id: str, action: str = "run", tab: str = "", timeout: float = 20) -> str:
    """Run (action=run) or stop (action=stop) a page script in a shared tab, like its «▶» / «■» button."""
    return await run({"op": "script", "script": id, "action": action, "tab": tab, "frame": "top", "timeout": timeout})


@mcp.tool()
async def launchers() -> str:
    """Folders bound to the badge's «▸ Claude» button."""
    return await run({"op": "launchers"})


@mcp.tool()
async def bind_folder(folder: str = "", label: str = "") -> str:
    """Bind a project folder to the badge's «▸ Claude» button: pressing it (or Alt+Shift+C) shares the tab and
    opens `claude --continue "чекни вкладку ..."` in that folder. Default folder: this Claude session's folder."""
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
        return {"ok": False, "error": f"HTTP {e.code} {path}" + (" (endpoint missing: server not restarted?)" if e.code == 404 else "")}
    except (OSError, ValueError) as e:
        return {"ok": False, "error": f"Elitra console not reachable ({elitra.BASE}): {e}"}


async def api(method, path, body=None, timeout=90):
    res = await anyio.to_thread.run_sync(_api, method, path, body, timeout)
    return json.dumps(res, ensure_ascii=False, indent=1)


def _identity():
    sid, _pid, info = elitra.identity()
    return sid, (info.get("cwd") or os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd())


@mcp.tool()
async def route_prompt(prompt: str, tab: str = "") -> str:
    """Router («Открыть Claude» from the browser menu): Sonnet picks where `prompt` goes: a live session, a folder
    (claude --continue / a new session) or the infra session. `tab` (optional, tXXXX) is shared and added to the prompt.
    Returns {ok, decision, delivered_to | spawned_pid}."""
    return await api("POST", "/api/route", {"prompt": prompt, **({"tab": tab} if tab else {})})


@mcp.tool()
async def infra_request(task: str, priority: str = "normal") -> str:
    """Ask the infra session (the main Elitra session, D:\\BrowserUI-Elitra) to do `task` for this session's folder, or
    to review an Elitra fix («review commit <sha>: ...»). priority: normal | urgent. Origin and folder are filled in
    from this session. The answer arrives later as «[infra #id] status: note» in this session."""
    sid, cwd = await anyio.to_thread.run_sync(_identity)
    return await api("POST", "/api/infra/request", {"from_origin": sid, "from_folder": cwd, "task": task, "priority": priority})


@mcp.tool()
async def infra_requests(status: str = "") -> str:
    """List infra requests (new | accepted | in_progress | done | rejected); empty status = all."""
    return await api("GET", "/api/infra/requests" + (f"?status={urllib.parse.quote(status)}" if status else ""))


@mcp.tool()
async def infra_update(id: str, status: str, note: str = "", agent: str = "") -> str:
    """Infra session: set a request's status (accepted | in_progress | done | rejected) with a note and optionally the
    agent id working on it. The requester gets «[infra #id] status: note»."""
    return await api("POST", "/api/infra/update", {"id": id, "status": status, "note": note, **({"agent": agent} if agent else {})})


@mcp.tool()
async def cron_add(text: str) -> str:
    """Create a scheduled job from free text (Haiku parses it once into a 5-field cron, local time), e.g.
    «каждый будний день в 9:00 проверь почту и напиши в сессию job». Returns the stored job."""
    return await api("POST", "/api/cron/add", {"text": text}, 120)


@mcp.tool()
async def cron_list() -> str:
    """All cron jobs: id, cron, title, prompt, target, enabled, last_run, next_run, last_result."""
    return await api("GET", "/api/cron")


@mcp.tool()
async def cron_update(id: str, enabled: bool | None = None, cron: str = "", prompt: str = "", target: str = "") -> str:
    """Change a cron job: enabled, cron (5 fields), prompt, target (JSON like {"kind":"folder","folder":"D:\\x"})."""
    body = {"id": id}
    if enabled is not None:
        body["enabled"] = enabled
    if cron:
        body["cron"] = cron
    if prompt:
        body["prompt"] = prompt
    if target:
        try:
            body["target"] = json.loads(target)
        except ValueError:
            return json.dumps({"ok": False, "error": "target must be JSON"})
    return await api("POST", "/api/cron/update", body)


@mcp.tool()
async def cron_remove(id: str) -> str:
    """Delete a cron job."""
    return await api("POST", "/api/cron/remove", {"id": id})


@mcp.tool()
async def cron_run(id: str) -> str:
    """Run a cron job now (does not change its schedule)."""
    return await api("POST", "/api/cron/run", {"id": id})


# ---- infra agent (docs/INFRA.md §5), projects, background tasks: same functions as the ⋮ menu and Explorer Panels

@mcp.tool()
async def infra_agent_status() -> str:
    """Infra agent (managed Claude process owned by the server): pid, alive, started, mode, model, permission_mode, last output."""
    return await api("GET", "/api/infra/agent")


@mcp.tool()
async def infra_agent_send(text: str) -> str:
    """Write a user turn to the infra agent's stdin."""
    return await api("POST", "/api/infra/agent/send", {"text": text})


@mcp.tool()
async def infra_agents() -> str:
    """Background agents of the infra agent: key, name, model, task, percent, note, updated_ago_s, request, status (running | stuck = live run silent > 5 min | done | stopped | interrupted = launched before the last infra agent restart and not finished | stale). Stream launches are glued to agents/<key>.json, one row per agent."""
    return await api("GET", "/api/infra/agents")


@mcp.tool()
async def infra_agent_message(key: str, text: str) -> str:
    """Relay a message to a background agent (key from infra_agents) through the infra agent."""
    return await api("POST", "/api/infra/agents/message", {"key": key, "text": text})


@mcp.tool()
async def infra_agent_stop(key: str) -> str:
    """Ask the infra agent to stop a background agent (key from infra_agents)."""
    return await api("POST", "/api/infra/agents/stop", {"key": key})


@mcp.tool()
async def infra_restart(mode: str = "continue") -> str:
    """Restart the infra agent: mode `continue` (keep history) or `fresh` (new session). The infra agent may call this on
    itself: the server replies, waits ~2 s, then kills only that PID and starts it again."""
    if mode not in ("continue", "fresh"):
        return json.dumps({"ok": False, "error": "mode must be continue | fresh"})
    return await api("POST", "/api/infra/agent/restart", {"mode": mode})


@mcp.tool()
async def infra_prompt_get() -> str:
    """The infra agent's base prompt (infra/BASE_PROMPT.md)."""
    return await api("GET", "/api/infra/prompt")


@mcp.tool()
async def infra_prompt_set(text: str) -> str:
    """Replace the infra agent's base prompt (the old version goes to data/infra/prompt_history). Takes effect on restart."""
    return await api("POST", "/api/infra/prompt", {"text": text})


@mcp.tool()
async def infra_settings_get() -> str:
    """Infra agent settings: model, permission_mode, autostart, review_every_min."""
    return await api("GET", "/api/infra/settings")


@mcp.tool()
async def infra_settings_set(model: str = "", permission_mode: str = "", autostart: bool | None = None,
                             review_every_min: int | None = None) -> str:
    """Change infra agent settings (only given fields). Model / permission mode apply on the next restart."""
    body = {}
    if model:
        body["model"] = model
    if permission_mode:
        body["permission_mode"] = permission_mode
    if autostart is not None:
        body["autostart"] = autostart
    if review_every_min is not None:
        body["review_every_min"] = review_every_min
    if not body:
        return json.dumps({"ok": False, "error": "nothing to change"})
    return await api("POST", "/api/infra/settings", body)


@mcp.tool()
async def project_list() -> str:
    """Registered projects (the browser's ProjectsBar): id, name, path, has_session, listening."""
    return await api("GET", "/api/projects")


@mcp.tool()
async def project_add(path: str, name: str = "", dry_run: bool = False) -> str:
    """Register a folder as a project and open a Claude session there (dry_run: register only, no session)."""
    return await api("POST", "/api/projects/add", {"path": path, **({"name": name} if name else {}), **({"dry_run": True} if dry_run else {})})


@mcp.tool()
async def project_remove(id: str) -> str:
    """Unregister a project by id (the elitra project cannot be removed)."""
    return await api("POST", "/api/projects/remove", {"id": id})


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
