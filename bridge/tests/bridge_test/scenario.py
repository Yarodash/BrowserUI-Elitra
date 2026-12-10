"""End-to-end check of the bridge with the local test site (bridge/tests/bridge_test/serve_test.py) open in one shared tab.

  1. start a test bridge on port 8770 and the test site (see serve_test.py),
  2. open http://127.0.0.1:8767/app/start in a browser and press «раздать доступ к вкладке»,
  3. ELITRA_BRIDGE_PORT=8770 python -I bridge/tests/bridge_test/scenario.py
  (badge only: add --badge; start the bridge with serve_bridge.py instead of a plain one)

Checks the generic ops (React inputs, contenteditable, select, radio, checkbox, file upload, frames, refusal to
click Send) and a series of navigations (normal, link click, pushState, cross-origin, reload, back) with a command
sent right after each one.
"""
import pathlib
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))
import elitra_bridge as bb  # noqa: E402

failures = []


def check(name, cond, info=""):
    print(("ok   " if cond else "FAIL ") + name + ("" if cond else f"  -> {info}"), flush=True)
    if not cond:
        failures.append(name)


def cmd(**kw):
    kw.setdefault("timeout", 10)
    return bb.send(kw)


def text(sel):
    r = cmd(op="text", selector=sel, frame="top")
    return r.get("data", {}).get("text", "") if r.get("ok") else f"<{r.get('error')}>"


def ops():
    cmd(op="navigate", url="http://127.0.0.1:8767/app/start")
    time.sleep(0.5)
    r = cmd(op="fill", selector="#rname", value="Yaroslav Lukianets")
    check("React input fill", r.get("ok") and "Yaroslav Lukianets" in text("#rname-state"), r)
    cmd(op="fill", selector="#rcover", value="Line one\nLine two")
    check("React textarea fill", "state:17" in text("#rcover-state"), text("#rcover-state"))
    r = cmd(op="select", selector="#rlang", text="English")
    check("React select", r.get("ok") and "state:en" in text("#rlang-state"), r)
    r = cmd(op="fill", selector="#ce", value="Hello Anna,\nthanks for the reply!")
    check("contenteditable fill", "thanks for the reply" in text("#ce-mirror"), (r, text("#ce-mirror")))
    r = cmd(op="radio", name="lvl", text="B2")
    check("radio", r.get("ok") and r["data"]["checked"], r)
    r = cmd(op="check", selector="#agree")
    check("checkbox", r.get("ok") and r["data"]["checked"], r)
    r = cmd(op="upload", selector="#cvfile", path="cv/Yaroslav_Lukianets_CV.pdf")
    check("file upload (DataTransfer)", r.get("ok") and "Yaroslav_Lukianets_CV.pdf" in text("#cvname"), r)
    r = cmd(op="upload", path="FACTS.md")
    check("upload outside cv/ refused", not r.get("ok"), r)
    r = cmd(op="click", selector="#send")
    check("Send button refused", not r.get("ok") and "refused" in r.get("error", "") and text("#sent") == "0", r)
    r = cmd(op="fill", selector="#fname", value="Yaroslav")
    check("fill inside cross-origin iframe (frame search)", r.get("ok") and r.get("frame", "top") != "top", r)
    r = cmd(op="upload", selector="#ffile", path="cv/Yaroslav_Lukianets_CV.pdf")
    check("upload inside iframe", r.get("ok") and r.get("frame") != "top", r)
    r = cmd(op="click", text="Submit application")
    check("Submit in iframe refused", not r.get("ok") and "refused" in r.get("error", ""), r)
    r = cmd(op="text", frame="localhost")
    check("frame by URL part", r.get("ok") and "First name" in r["data"]["text"], r)
    r = cmd(op="snapshot")
    check("snapshot includes frames", r.get("ok") and r["data"].get("frames") and r["data"]["frames"][0].get("elements"), r.get("error"))
    r = cmd(op="eval", js="document.title")
    check("eval", r.get("ok") and r["data"]["value"] == "Bridge test", r)
    forms()
    notices()


def forms():
    r = cmd(op="fill", selector="#ko", value="Backend Engineer")
    check("Knockout field: model updated on keyup, kept after blur",
          r.get("ok") and text("#ko-state") == "Backend Engineer" and r["data"]["value"] == "Backend Engineer", (r, text("#ko-state")))
    r = cmd(op="select", selector="#combo", text="Maz")
    check("react-select combobox by container", r.get("ok") and text("#combo-value") == "Mazovia", (r, text("#combo-value")))
    r = cmd(op="select", selector="#react-select-9-input", text="Lower Silesia")
    check("react-select combobox by input", r.get("ok") and text("#combo-value") == "Lower Silesia", (r, text("#combo-value")))
    r = cmd(op="select", selector="#combo", text="Atlantis")
    check("combobox: missing option is an error listing the options", not r.get("ok") and "option not found" in r.get("error", ""), r)
    r = cmd(op="select", selector="#skills", text="FastAPI")
    check("Oracle picklist option", r.get("ok") and text("#skills-state") == "FastAPI", (r, text("#skills-state")))
    r = cmd(op="select", selector="#skills", text="Python", free=True)
    check("Oracle picklist free text, no partial match", r.get("ok") and text("#skills-state") == "free:Python", (r, text("#skills-state")))
    r = cmd(op="select", selector="#skills", text="Kafka", free=True)
    check("Oracle picklist free text, nothing listed", r.get("ok") and text("#skills-state") == "free:Kafka", (r, text("#skills-state")))
    cmd(op="fill", selector="#skill", value="SQL")
    r = cmd(op="click", text="ADD SKILL")
    check("«ADD SKILL» submit button allowed", r.get("ok") and "SQL;" in text("#skills-added"), (r, text("#skills-added")))
    r = cmd(op="click", selector="#send")
    check("Send still refused", not r.get("ok") and "refused" in r.get("error", ""), r)


def notices():
    last = bb.request("GET", "/events?since=0&wait=0").get("last", 0)
    js = """
      document.querySelector('#noisy-wrap header').append(' Всего 0 уведомлений');
      document.getElementById('vjs-live').textContent = 'Unmute';
      document.getElementById('vjs-modal').textContent = 'This is a modal window. Caption settings';
      const h = document.createElement('div'); h.setAttribute('role', 'dialog'); h.style.display = 'none';
      h.textContent = 'Hidden dialog text'; document.getElementById('toast-zone').append(h);
      setTimeout(() => {
        document.getElementById('noisy-live').textContent = 'Message saved';
        const t = document.createElement('div'); t.setAttribute('role', 'alert'); t.textContent = 'Visible toast: profile updated';
        document.getElementById('toast-zone').append(t);
      }, 100);
      1"""
    cmd(op="eval", js=js)
    time.sleep(4.5)
    evs = [e for e in bb.request("GET", f"/events?since={last}&wait=0").get("events", []) if e.get("type") == "dialog"]
    texts = " || ".join(e.get("text", "") for e in evs)
    check("notices: page-wrapper 'alert' not reported", "Nav: Home" not in texts and "Lorem ipsum" not in texts, texts)
    check("notices: media player not reported", "Unmute" not in texts and "Caption settings" not in texts, texts)
    check("notices: hidden dialog not reported", "Hidden dialog" not in texts, texts)
    check("notices: real live region and toast reported", "Message saved" in texts and "profile updated" in texts, texts)


def js(code):
    r = cmd(op="eval", js=code, frame="top")
    return r["data"].get("value") if r.get("ok") else f"<{r.get('error')}>"


def badge():
    """One dock for everything: while the page has [data-cb-badge-dock] (or the older [data-cb-scripts-dock]) the
    bottom-left badge is hidden and the dock holds the share toggle and the page scripts' controls (not the Elitra
    console's); without a dock the badge shows (after 4 s) with «Консоль ▾»; slots follow; the tab id and share state
    are on <html>; cb-connect needs a real click. Needs serve_bridge.py, the test tab shared and its scripts synced."""
    cmd(op="navigate", url="http://127.0.0.1:8767/app/start")
    time.sleep(1.5)
    hidden = js("getComputedStyle(document.querySelector('[data-cb-badge]')).display")
    check("badge hidden while the page has a dock", hidden == "none", hidden)
    dock = js("document.querySelector('#panel [data-cb-scripts]').shadowRoot.textContent")
    check("dock holds the share state (Забрать) and the page script", "Забрать" in dock and "Badge test" in dock, dock)
    check("Elitra console has no controls anywhere", "Elitra console" not in dock and "Elitra console" not in js("window.__cbRoots[0].textContent"))
    st = js("[document.documentElement.getAttribute('data-cb-shared'), !!document.documentElement.getAttribute('data-cb-tab')]")
    check("<html data-cb-shared=1 data-cb-tab=…> published", st == ["1", True], st)
    js("(() => { const p = document.getElementById('panel'); p.removeAttribute('data-cb-scripts-dock'); p.setAttribute('data-cb-badge-dock', ''); 1 })()")
    time.sleep(1.5)
    check("[data-cb-badge-dock] works as the dock too", js("getComputedStyle(document.querySelector('[data-cb-badge]')).display") == "none")
    cmd(op="script", script="badge-test", action="run")
    time.sleep(1)
    check("slot element lives in the dock host", js("!!document.querySelector('[data-cb-scripts] > [slot=cb-badge-test-x]')") is True)
    # page JS cannot make the tab connect to a console: no real click, no answer ok, nothing sent
    js("(() => { window.__cr = null; window.addEventListener('cb-connect-result', (e) => { window.__cr = e.detail; }); window.dispatchEvent(new CustomEvent('cb-connect', { detail: JSON.stringify({ id: 'o1', label: 'x' }) })); 1 })()")
    time.sleep(0.5)
    cr = js("window.__cr")
    check("cb-connect without a real click is refused", cr and '"ok":false' in cr, cr)
    js("(() => { window.__d = document.getElementById('panel'); window.__p = window.__d.parentNode; window.__d.remove(); 1 })()")
    time.sleep(1.5)
    check("dock gone for < 4 s: the badge is still hidden", js("getComputedStyle(document.querySelector('[data-cb-badge]')).display") == "none")
    ok, dt = wait_js("getComputedStyle(document.querySelector('[data-cb-badge]')).display", "block", 8)
    pos = js("(() => { const b = document.querySelector('[data-cb-badge]').getBoundingClientRect(); return b.left < 40 && innerHeight - b.bottom < 40; })()")
    check(f"no dock: the badge appears bottom left after ~4 s ({dt} s)", ok and pos is True, pos)
    names = js("window.__cbRoots[0].textContent")
    check("badge has «Консоль ▾» and the page script, no launcher / «▸ Claude»", "Консоль" in names and "Badge test" in names and "▸ Claude" not in names, names)
    check("slot moved to the badge with its group", js("!document.querySelector('[data-cb-scripts]') && !!document.querySelector('[data-cb-badge] > [slot=cb-badge-test-x]')") is True)
    js("(() => { window.__p.insertBefore(window.__d, window.__p.firstChild); 1 })()")
    time.sleep(1.6)
    check("dock back: scripts return to it", js("!!document.querySelector('#panel [data-cb-scripts] > [slot=cb-badge-test-x]')") is True)
    check("dock back: the badge hides again", js("getComputedStyle(document.querySelector('[data-cb-badge]')).display") == "none")
    sent = js("fetch('/elitra/last').then((r) => r.text())")
    check("nothing was sent to a console by page JS", sent in ("[]", "[]\n"), sent)


def wait_js(code, want, timeout=15):
    """Poll an expression in the page until it equals want; returns (ok, seconds)."""
    t0 = time.time()
    while time.time() - t0 < timeout:
        if js(code) == want:
            return True, round(time.time() - t0, 1)
        time.sleep(0.4)
    return False, round(time.time() - t0, 1)


def early_css():
    """A page script's static css is injected from the stored copy, first thing the userscript does, while it is «авто», from the
    userscript's stored copy; a change on the server updates it in place; it goes when the script stops and is not
    «авто». Needs the test tab shared (so it follows the server's script revisions)."""
    RUN_CODE = "document.documentElement.setAttribute('data-early-shared', String(document.documentElement.getAttribute('data-cb-shared'))); document.documentElement.setAttribute('data-early-run', '1'); return () => document.documentElement.removeAttribute('data-early-run');"
    css1, css2 = "#h { color: rgb(1, 2, 3) !important; }", "#h { color: rgb(4, 5, 6) !important; }"
    r = cmd(op="script_save", name="Early css", match="127.0.0.1", id="early-css", code=RUN_CODE, css=css1, auto=True)
    check("script_save with css (stored, auto)", r.get("ok"), r)
    r = cmd(op="script_get", id="early-css")
    check("script_get returns css", r.get("ok") and r["script"].get("css") == css1, r)
    ok, dt = wait_js("JSON.parse(localStorage.getItem('gm_cbScripts')).scripts.some((s) => s.id === 'early-css' && !!s.css)", True)
    check(f"css reaches the userscript's stored copy ({dt} s)", ok)
    cmd(op="navigate", url="http://127.0.0.1:8767/app/start")
    time.sleep(2.5)
    e = js("window.__early")
    check("css applied at DOMContentLoaded", e and e.get("dcl") == "rgb(1, 2, 3)", e)
    check("data-cb-shared is already set when an auto script starts",
          js("document.documentElement.getAttribute('data-early-shared')") == "1")
    check("auto script started from the stored copy", js("document.documentElement.getAttribute('data-early-run')") == "1")
    js("window.__marker = 42; 1")
    cmd(op="script_save", id="early-css", code=RUN_CODE, css=css2)
    ok, dt = wait_js("getComputedStyle(document.getElementById('h')).color", "rgb(4, 5, 6)")
    check(f"css changed on the server: updated in place ({dt} s), page not reloaded", ok and js("window.__marker") == 42)
    cmd(op="script_save", id="early-css", code=RUN_CODE.replace("'1'", "'2'"), css=css2)
    ok, dt = wait_js("document.documentElement.getAttribute('data-early-run')", "2")
    check(f"code changed on the server: running script restarted in place ({dt} s)", ok and js("window.__marker") == 42)
    cmd(op="script_auto", id="early-css", auto=False)
    time.sleep(3)
    check("«авто» off but still running: css kept", js("getComputedStyle(document.getElementById('h')).color") == "rgb(4, 5, 6)")
    cmd(op="script", script="early-css", action="stop")
    ok, dt = wait_js("getComputedStyle(document.getElementById('h')).color", "rgb(0, 0, 0)", 5)
    check("script stopped and not «авто»: css removed", ok)
    cmd(op="script_remove", id="early-css")


def where():
    r = cmd(op="eval", js="location.href", frame="top")
    return r["data"]["value"] if r.get("ok") else f"<{r.get('error')}>"


def nav(name, expect, **kw):
    t0 = time.time()
    r = cmd(**kw)
    first_ok = r.get("ok")
    url = where()  # sent immediately: must reach the new page
    dt = time.time() - t0
    check(f"{name}: next command reaches the new page ({dt:.1f} s)", first_ok and expect in url, (r, url))


def navigation(rounds=2):
    for i in range(rounds):
        nav("navigate", "/app/page2", op="navigate", url="http://127.0.0.1:8767/app/page2")
        nav("click pushState button", "/app/spa/", op="click", selector="#spa")
        nav("navigate cross-origin", "localhost:8767/app/cross", op="navigate", url="http://localhost:8767/app/cross")
        nav("click a link (full page load)", "/app/page2", op="click", selector="#page2")
        nav("reload", "/app/page2", op="eval", js="setTimeout(() => location.reload(), 50); 1")
        nav("history.back", "/app/cross", op="eval", js="setTimeout(() => history.back(), 50); 1")
        nav("navigate back to 127.0.0.1", "127.0.0.1:8767/app/start", op="navigate", url="http://127.0.0.1:8767/app/start")


if __name__ == "__main__":
    if not bb.ping():
        sys.exit(f"no bridge on port {bb.PORT}")
    if "--early" in sys.argv:
        early_css()
        print("FAILED: " + ", ".join(failures) if failures else "ALL OK")
        sys.exit(1 if failures else 0)
    if "--badge" in sys.argv:
        badge()
        print("FAILED: " + ", ".join(failures) if failures else "ALL OK")
        sys.exit(1 if failures else 0)
    ops()
    navigation()
    print("FAILED: " + ", ".join(failures) if failures else "ALL OK")
    sys.exit(1 if failures else 0)
