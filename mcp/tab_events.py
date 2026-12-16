"""Which shared-tab events a Claude session gets, and how they read: one `#tab <id> HH:MM:SS <what>` line per bridge event.
Used by mcp/elitra_link.py (pushes the lines as channel events: the normal path) and by inbox_watch.py (Monitor fallback for
sessions started without the channel flag). Stdlib only.

Selection: the main console (tabs=None) gets every tab except those bound to another session (Yarik gave them to that
one: the bridge's `tabs` when it starts, then the `bind` events); a session only its tabs: «чекни вкладку tXXXX» in its messages and tabs
added by hand (watch_tab / --tab); «отпусти вкладку tXXXX» in its messages (the tab was bound to another session or unbound in
the browser) drops the tab again, like unwatch_tab. The bridge's `bind` events do the same: a tab bound to this
session is watched (also one it opened itself with the `open` op from its bound tab), one bound to another session is dropped.
A tab Yarik opens from a watched tab is NOT followed (Yarik routes the tabs to consoles himself);
its `share` line still tells the session that it was opened. Typing is not reported (only that
a form was submitted), nor anything inside Elitra's own console / panels, nor the notices a page shows while it loads."""
import json
import re
import threading
import time
import urllib.parse
import urllib.request

CHECK = re.compile(r"чекни вкладку (t[0-9a-z]{4,12})", re.I)
RELEASE = re.compile(r"отпусти вкладку (t[0-9a-z]{4,12})", re.I)
OWN_UI = ("Автозапись голоса", "Эта сессия (главная)", "Скрипты сайта", "Меню браузера")  # Elitra's own panels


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
    if t == "download":
        return f"скачивание ({e.get('state', '')}): {e.get('path', '')} ← {clip(e.get('url'), 160)}"
    if t == "file":
        return f"файл: {clip(e.get('name') or e.get('text'), 120)}"
    return None


class Watch:
    """The tab selection of one session. tabs=None: every tab (the main console)."""

    def __init__(self, tabs=()):
        self.tabs = None if tabs is None else set(tabs)
        self.foreign = set()  # main console only: tabs bound to another session (that session's alone, not ours)
        self.loaded = {}  # tab -> when its page last loaded
        self.lock = threading.Lock()

    def seed(self, tab_list, me):
        """The bindings that existed before this watch started (the bridge's `tabs`: {tab: {bound: {session}}})."""
        if self.tabs is not None or not isinstance(tab_list, dict):
            return
        with self.lock:
            self.foreign = {t for t, v in tab_list.items()
                            if isinstance(v, dict) and (v.get("bound") or {}).get("session") not in (None, "", me)}

    def add(self, *tabs):
        with self.lock:
            if self.tabs is not None:
                self.tabs.update(tabs)

    def remove(self, tab):
        with self.lock:
            if self.tabs is not None:
                self.tabs.discard(tab)

    def add_from_text(self, text):
        """«чекни вкладку tX» adds tX, «отпусти вкладку tX» removes it (the extension sends these when a tab is bound /
        released); -> the tabs added."""
        found = CHECK.findall(text or "")
        self.add(*found)
        for tab in RELEASE.findall(text or ""):
            if tab not in found:
                self.remove(tab)
        return found

    def listed(self):
        with self.lock:
            return None if self.tabs is None else sorted(self.tabs)

    def bound(self, e, me):
        """A `bind` event: the tab bound to this session (`me`, its id) is watched from now on, a tab bound to another
        session is dropped (only that one works with it); unbinding ('') leaves the selection as it is. The main console
        (tabs=None) gets every tab except those bound to another session."""
        if e.get("type") != "bind" or not e.get("tab"):
            return
        if self.tabs is None:
            with self.lock:
                if e.get("session") and e["session"] != me:
                    self.foreign.add(e["tab"])
                else:
                    self.foreign.discard(e["tab"])
            return
        if not me:
            return
        if e.get("session") == me:
            self.add(e["tab"])
        elif e.get("session"):
            self.remove(e["tab"])

    def feed(self, e):
        """-> (tab id, '#tab ...' line) for a bridge event this session should see, else None."""
        with self.lock:
            if e.get("type") == "page":
                self.loaded[e.get("tab")] = time.time()
            if e.get("type") == "dialog" and time.time() - self.loaded.get(e.get("tab"), 0) < 6:
                return None
            if self.tabs is None and e.get("tab") in self.foreign:
                return None  # bound to another session: Yarik gave it to that one
            opened_here = e.get("type") == "share" and self.tabs is not None and e.get("from") in self.tabs
            if self.tabs is not None and e.get("tab") not in self.tabs and not opened_here:
                return None  # only the share line of a tab opened from a watched tab, not its events
        d = describe(e)
        if not d:
            return None
        return e["tab"], f"#tab {e['tab']} {str(e.get('ts', ''))[-8:]} {d}"


def seed_bindings(bridge, watch, me):
    """The main console: which tabs are bound to another session already (the bridge's `tabs` op)."""
    if watch.tabs is not None:
        return
    try:
        req = urllib.request.Request(f"{bridge}/cmd", data=json.dumps({"op": "tabs"}).encode(), method="POST",
                                     headers={"Content-Type": "application/json", "X-Claude-Bridge": "1"})
        watch.seed(json.load(urllib.request.urlopen(req, timeout=5)).get("tabs"), me)
    except (OSError, ValueError, AttributeError):
        pass  # the `bind` events still keep it up to date


def follow(bridge, watch, emit, stop=None, retry=5, who=None, me=None):
    """Long-poll the bridge's /events and call emit(tab, line) for each event `watch` selects. Starts after the events that
    already exist (and after a bridge restart). Runs until `stop` (a threading.Event) is set. who: this session's id (or a
    function giving it): the poll then tells the bridge which tabs it watches, so the page's agent cursor shows the user's
    events flying into this session's cursor. me: this session's id only for the bindings (default: who), for the main
    console, which does not register as a follower."""
    stop = stop or threading.Event()
    since, boot = None, None
    while not stop.is_set():
        try:
            q = "since=0&wait=0" if since is None else f"since={since}&wait=25"
            sid = who() if callable(who) else who
            mine = sid or (me() if callable(me) else me)
            if sid:
                tabs = watch.listed()
                q += "&" + urllib.parse.urlencode({"sid": sid, "tabs": "*" if tabs is None else ",".join(tabs)})
            req = urllib.request.Request(f"{bridge}/events?{q}", headers={"X-Claude-Bridge": "1"})
            r = json.load(urllib.request.urlopen(req, timeout=35))
        except (OSError, ValueError):
            stop.wait(retry)
            continue
        if since is None or (boot and r.get("boot") != boot):
            since, boot = r.get("last", 0), r.get("boot")
            seed_bindings(bridge, watch, mine)
            continue
        boot = r.get("boot")
        for e in r.get("events", []):
            watch.bound(e, mine)
            res = watch.feed(e)
            if res:
                emit(*res)
        since = max(since, r.get("last", since))
