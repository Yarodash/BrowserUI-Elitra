"""Run under Claude Code's Monitor: prints each message typed in the browser console as one line
`[HH:MM:SS] text` (newlines shown as ⏎). Polls server.py once a second and marks the messages delivered."""
import json
import sys
import time
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")  # Windows pipes default to the ANSI code page
URL = "http://127.0.0.1:8790/api/inbox?after="
after = int(sys.argv[1]) if len(sys.argv) > 1 else -1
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
            print(f"[{m['ts']}] {m['text'].replace(chr(10), ' ⏎ ')}", flush=True)
            after = m["id"]
        if down:
            print("#status: сервер консоли снова доступен", flush=True)
        down = False
    except OSError:
        if not down:
            print("#status: сервер консоли не отвечает (127.0.0.1:8790)", flush=True)
        down = True
    time.sleep(1)
