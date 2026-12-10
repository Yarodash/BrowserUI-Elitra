"""Run under Claude Code's Monitor: prints each message typed in the browser console as one line
`[HH:MM:SS] text` (newlines shown as ⏎). Polls server.py once a second and marks the messages delivered.

Also (unless --no-tabs) the browser bridge's events, one line each: `#tab <id> HH:MM:SS <what>` — clicks, page
loads, selections, dialogs, submits, shares. The main console gets every shared tab's events (as the bridge's own
`watch` did); an --origin session only the tabs given to it: «чекни вкладку tXXXX» in its inbox (the badge's
«Консоль ▾» sends that) or --tab, and the tabs opened from those. Typing is not reported (only that a form was
submitted), nor anything inside the Elitra console itself."""
import json
import os
import re
import sys
import threading
import time
import urllib.parse
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")  # Windows pipes default to the ANSI code page
import argparse
ap = argparse.ArgumentParser()
ap.add_argument("after", nargs="?", type=int, default=-1)
ap.add_argument("--project", default="elitra", help="project id (default: elitra); its own inbox")
ap.add_argument("--origin", default="", help="session id of an origin (instead of a project)")
ap.add_argument("--tab", action="append", default=[], help="also report this shared tab's events (repeatable)")
ap.add_argument("--no-tabs", action="store_true", help="only the console's messages, no tab events")
args = ap.parse_args()
PORT = os.environ.get("ELITRA_PORT", "8790")
URL = f"http://127.0.0.1:{PORT}/api/inbox?" + (f"origin={args.origin}" if args.origin else f"project={args.project}") + "&after="
BRIDGE = f"http://127.0.0.1:{os.environ.get('ELITRA_BRIDGE_PORT') or 8766}"
CHECK = re.compile(r"чекни вкладку (t[0-9a-z]{4,12})", re.I)
OUT = threading.Lock()
TABS = set(args.tab) if (args.origin or args.tab) else None  # the tabs whose events this session gets; None = all
LOADED = {}  # tab -> when its page last loaded: the notices a page shows while loading are not news
OWN_UI = ("Автозапись голоса", "Эта сессия (главная)", "Скрипты сайта", "Меню браузера")  # Elitra's own panels


def say(line):
    with OUT:
        print(line, flush=True)


def clip(s, n=120):
    s = " ".join(str(s or "").split())
    return s if len(s) <= n else s[:n - 1] + "…"


def describe(e):
    """One short line for a bridge event, or None for the noise (typing, mutations, focus changes)."""
    t = e.get("type")
    if t == "click":
        el = e.get("el") or {}
        if "ec-" in (el.get("path") or "") or "ecm" in (el.get("path") or ""):
            return None  # clicks inside the Elitra console itself
        return f"клик {el.get('tag', '')} «{clip(el.get('text'), 80)}»" + (f" → {el['href']}" if el.get("href") else "")
    if t == "page":
        if e.get("reason") == "frame" or e.get("frame", "top") != "top":
            return None  # a frame inside the page (ads, preloaders): not a page Yarik opened
        return f"страница ({e.get('reason', '')}): {clip(e.get('title'), 80)} {e.get('url', '')}"
    if t == "selection":
        return f"выделил: «{clip(e.get('text'), 300)}»"
    if t == "dialog":
        if any(k in (e.get("text") or "") for k in OWN_UI) or re.match(r"C Claude \d", e.get("text") or ""):
            return None  # Elitra's own panels and its message toasts («C Claude 13:00 …»)
        return f"диалог {e.get('kind', '')}: «{clip(e.get('text'), 160)}»"
    if t == "submit":
        return f"отправил форму {(e.get('form') or {}).get('name') or (e.get('form') or {}).get('path', '')}"
    if t == "share":
        return f"вкладка подключена ({e.get('reason', '')}): {clip(e.get('title'), 80)} {e.get('url', '')}"
    if t in ("unshare", "gone"):
        return {"unshare": "доступ к вкладке забран", "gone": "вкладка закрыта"}[t]
    if t == "file":
        return f"файл: {clip(e.get('name') or e.get('text'), 120)}"
    return None


def bridge_events():
    since, boot = None, None
    while True:
        try:
            q = "since=0&wait=0" if since is None else f"since={since}&wait=25"
            req = urllib.request.Request(f"{BRIDGE}/events?{q}", headers={"X-Claude-Bridge": "1"})
            r = json.load(urllib.request.urlopen(req, timeout=35))
        except (OSError, ValueError):
            time.sleep(5)
            continue
        if since is None or (boot and r.get("boot") != boot):  # start (or the bridge restarted): only new events
            since, boot = r.get("last", 0), r.get("boot")
            continue
        boot = r.get("boot")
        for e in r.get("events", []):
            if TABS is not None and e.get("type") == "share" and e.get("from") in TABS:
                TABS.add(e.get("tab"))  # a tab opened from a watched tab is watched too
            if e.get("type") == "page":
                LOADED[e.get("tab")] = time.time()
            if e.get("type") == "dialog" and time.time() - LOADED.get(e.get("tab"), 0) < 6:
                continue
            if TABS is None or e.get("tab") in TABS:
                d = describe(e)
                if d:
                    say(f"#tab {e['tab']} {str(e.get('ts', ''))[-8:]} {d}")
        since = max(since, r.get("last", since))


if not args.no_tabs:
    threading.Thread(target=bridge_events, daemon=True).start()

after = args.after
if after < 0:  # start after what is already there: old messages were answered before
    try:
        req = urllib.request.Request(URL + "0", headers={"X-Claude-Page-Script": "inbox-watch"})
        items = json.load(urllib.request.urlopen(req, timeout=5))["items"]
        after = items[-1]["id"] if items else 0
    except OSError:
        after = 0
down = False
while True:
    try:
        req = urllib.request.Request(URL + str(after), headers={"X-Claude-Page-Script": "inbox-watch"})
        for m in json.load(urllib.request.urlopen(req, timeout=5))["items"]:
            text = m["text"]
            if TABS is not None:
                TABS.update(CHECK.findall(text))
            page = m.get("page") or ""
            where = f"({clip(urllib.parse.unquote(page.split('://', 1)[-1]), 90)}) " if page else ""
            say(f"[{m['ts']}] {where}{text.replace(chr(10), ' ⏎ ')}")
            after = m["id"]
        if down:
            say("#status: сервер консоли снова доступен")
        down = False
    except OSError:
        if not down:
            say(f"#status: сервер консоли не отвечает (127.0.0.1:{PORT})")
        down = True
    time.sleep(1)
