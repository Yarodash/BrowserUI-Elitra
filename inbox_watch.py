"""FALLBACK path, only for a Claude session started WITHOUT the channel flag (`--dangerously-load-development-channels
server:browser-elitra`): a session with the flag gets messages and `#tab` events as claude/channel events from mcp/elitra_link.py,
and for it the server answers {channel: true}: this script prints `#status: у сессии есть канал…` and exits (no duplicates).
Run under Claude Code's Monitor: prints each message typed in the browser console as one line
`[HH:MM:SS] text` (newlines shown as ⏎). Polls server.py once a second and marks the messages delivered.

Also (unless --no-tabs) the browser bridge's events, one line each: `#tab <id> HH:MM:SS <what>` — clicks, page
loads, selections, dialogs, submits, shares. The main console gets every shared tab's events (as the bridge's own
`watch` did) except the tabs bound (🔗) to another session; an --origin session only the tabs given to it: «чекни вкладку tXXXX» in its inbox (the badge's
«Консоль ▾» sends that) or --tab, and the tabs opened from those. Typing is not reported (only that a form was
submitted), nor anything inside the Elitra console itself."""
import json
import os
import sys
import threading
import time
import urllib.parse
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")  # Windows pipes default to the ANSI code page
import argparse
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "mcp"))  # -I does not add the script dir
import tab_events
clip = tab_events.clip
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
OUT = threading.Lock()
WATCH = tab_events.Watch(set(args.tab) if (args.origin or args.tab) else None)  # the tabs whose events this session gets; None = all


def say(line):
    with OUT:
        print(line, flush=True)


def has_channel(r):
    """The server says this origin gets everything through its claude/channel: this Monitor is not needed."""
    if r.get("channel"):
        say("#status: у сессии есть канал (claude/channel), этот монитор не нужен — выхожу")
        os._exit(0)


after = args.after
if after < 0:  # start after what is already there: old messages were answered before
    try:
        req = urllib.request.Request(URL + "0", headers={"X-Claude-Page-Script": "inbox-watch"})
        r0 = json.load(urllib.request.urlopen(req, timeout=5))
        has_channel(r0)
        items = r0["items"]
        after = items[-1]["id"] if items else 0
    except OSError:
        after = 0
if not args.no_tabs:  # only now: a session with a channel has already exited above
    # the main console (--project) skips the tabs bound to another session; its own session id (Claude Code exports it to
    # the commands it runs) keeps a tab bound to this session in
    threading.Thread(target=tab_events.follow, args=(BRIDGE, WATCH, lambda tab, line: say(line)),
                     kwargs={"who": args.origin or None, "me": args.origin or os.environ.get("CLAUDE_CODE_SESSION_ID") or None},
                     daemon=True).start()
down = False
while True:
    try:
        req = urllib.request.Request(URL + str(after), headers={"X-Claude-Page-Script": "inbox-watch"})
        resp = json.load(urllib.request.urlopen(req, timeout=5))
        has_channel(resp)
        for m in resp["items"]:
            text = m["text"]
            WATCH.add_from_text(text)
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
