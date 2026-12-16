"""Real mouse and keys, files, dialogs, the page's console, requests, accessibility tree, history, video frames (extension/bg/input.js, inspect.js).

  python tests/test_devtools.py [-v]"""
import base64
import json
import pathlib
import time
import unittest

from ext_harness import A, B, PlainTest, wait_for

LAB = """<!doctype html><title>lab</title><style>body{margin:10px;font:14px sans-serif} .box{width:90px;height:40px;background:#cde;display:inline-block}
#list{height:60px;width:200px;overflow:auto} #list div{height:400px} #cover{position:absolute;left:0;top:0;width:100%;height:100%}</style>
<pre id=log></pre>
<button id=b>Press</button> <span style="position:relative;display:inline-block"><button id=under>Under</button><i id=cover></i></span>
<input id=in value="ab"> <input id=pw type=password><div id=ed contenteditable style="min-height:20px">old</div>
<form id=apply onsubmit="say('applied');return false"><input id=name><button>Submit application</button></form>
<form id=find onsubmit="say('searched '+q.value);return false"><input id=q type=search><button>Go</button></form>
<button id=ask onclick="say('confirm '+confirm('Delete it?'))">Ask</button> <button id=name2 onclick="say('prompt '+prompt('Name?','x'))">Prompt</button>
<select id=multi multiple><option value=1>One<option value=2>Two<option value=3>Three</select>
<div id=list><div>long</div></div>
<div id=src class=box draggable=true>card</div> <div id=dst class=box>bin</div> <input id=range type=range min=0 max=100 value=0 style="width:200px">
<input id=file type=file multiple> <input id=one type=file> <button id=pick onclick="hid.click()">Choose</button><input id=hid type=file style="display:none">
<x-box id=host></x-box>
<iframe src="http://localhost:%PORT%/inner" width=300 height=120 style="border:3px solid;padding:5px"></iframe>
<iframe src="/small" width=120 height=50></iframe> <a id=blank href="/two" target=_blank rel=noopener>two</a>
<script>
const log = []; function say(x) { log.push(x); document.querySelector('#log').textContent = JSON.stringify(log); }
const $ = (s) => document.querySelector(s);
for (const t of ['click', 'dblclick', 'contextmenu', 'auxclick']) $('#b').addEventListener(t, (e) => { if (t === 'contextmenu') e.preventDefault(); say([t, e.isTrusted, e.ctrlKey, navigator.userActivation.isActive].join()); });
$('#in').addEventListener('keydown', (e) => say(['key', e.key, e.code, e.isTrusted, e.ctrlKey].join()));
$('#src').ondragstart = (e) => e.dataTransfer.setData('text/plain', 'card');
$('#dst').ondragover = (e) => e.preventDefault(); $('#dst').ondrop = (e) => { e.preventDefault(); say('dropped ' + e.dataTransfer.getData('text/plain')); };
$('#range').onchange = (e) => say('range ' + (e.target.value > 20));
for (const f of ['#file', '#one', '#hid']) $(f).onchange = async (e) => say(f + ' ' + (await Promise.all([...e.target.files].map(async (x) => x.name + ':' + await x.text()))).join());
$('#host').attachShadow({ mode: 'open' }).innerHTML = '<button id=deep onclick="say(\\'deep \\'+event.isTrusted)">Deep</button>';
console.log('hello', { a: 1, list: [1, 2] }); console.warn('careful'); setTimeout(() => { throw new Error('boom'); }, 0);
fetch('/api?access_token=SECRET123&q=1').then((r) => r.text()).then(() => say('api'));
</script>"""
INNER = """<!doctype html><title>inner</title><body style="margin:20px"><button id=ib onclick="this.textContent='clicked '+event.isTrusted">Inner</button>
<script>console.error('from the frame')</script>"""
SMALL = "<!doctype html><title>small</title><button id=sb onclick=\"this.textContent='pressed'\">Small</button>"
VIDEO = """<!doctype html><title>video</title><canvas id=c width=320 height=180 hidden></canvas><video id=v muted autoplay width=320 height=180></video>
<script>const x = document.querySelector('#c').getContext('2d'); let n = 0; setInterval(() => { x.fillStyle = n++ % 2 ? '#f00' : '#00f'; x.fillRect(0, 0, 320, 180); }, 40);
document.querySelector('#v').srcObject = document.querySelector('#c').captureStream(25);</script>"""


PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==")
FILES = """<!doctype html><title>files</title><img id=one src="/pic.png" width=50 height=50><div class=g><img src="/pic.png?2" width=20><img src="/pic.png?3" width=20><img src="/pic.png?2" width=20></div>
<div id=back style="width:40px;height:40px;background:url(/pic.png?back)"></div><canvas id=draw width=30 height=30></canvas><svg id=vec width=20 height=20><circle r=5 /></svg>
<a id=doc href="/report?token=SECRET">report</a> <a id=page href="/two">a page</a> <a id=onetime href="/once">once</a>
<button id=blob>Export CSV</button> <button id=gone>Export gone</button> <form onsubmit="return false"><button id=send>Submit</button></form> <button id=later>Later</button> <button id=none>Download nothing</button>
<script>const $ = (s) => document.querySelector(s); $('#draw').getContext('2d').fillRect(0, 0, 9, 9);
const down = (revoke, name = 'таблица.csv') => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['a,b'])); a.download = name; a.click(); if (revoke) URL.revokeObjectURL(a.href); };
$('#blob').onclick = () => down(false); $('#gone').onclick = () => down(true); $('#later').onclick = () => setTimeout(down, 9500, false, 'later.csv');</script>"""
once = []


def one_time(port):  # a one-time address: the second request gets a page
    once.append(1)
    return ({"Content-Type": "application/zip", "Content-Disposition": "attachment; filename=once.zip"}, b"ZIP") if len(once) == 1 else "<p>expired"


class DevTools(PlainTest):
    PAGES = {"/lab": lambda port: LAB.replace("%PORT%", str(port)), "/inner": INNER, "/small": SMALL, "/files": FILES, "/pic.png": ({"Content-Type": "image/png"}, PNG), "/once": one_time, "/fake.jpg": ({"Content-Type": "image/png"}, PNG),
             "/report": ({"Content-Type": "application/pdf", "Content-Disposition": "attachment; filename*=UTF-8''%D0%BE%D1%82%D1%87%D1%91%D1%82.pdf"}, b"%PDF-1"), "/video": VIDEO, "/two": "<!doctype html><title>two</title><p id=vis></p><script>setInterval(() => { vis.textContent = document.visibilityState; }, 50)</script>",
             "/api": json.dumps({"ok": True, "access_token": "SECRET456", "items": ["one"]}), "/leave": "<!doctype html><title>leave</title><button id=b>x</button><script>onbeforeunload = (e) => e.preventDefault()</script>"}

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        first = cls().spawn("/two")  # the first bound tab also finds out whether Chrome shows its debugging bar: only then they are kept awake
        wait_for(lambda: cls.cmd(agent=A, op="text", selector="#vis", tab=first)["data"]["text"] == "visible", 30)
        time.sleep(0.5)

    @classmethod
    def launch(cls):  # «ask where to save each file», as Yarik has it: a download Chrome handles itself ends in a window nobody answers
        prefs = cls.work / "profile" / "Default" / "Preferences"
        prefs.parent.mkdir(parents=True, exist_ok=True)
        prefs.write_text(json.dumps({"download": {"prompt_for_download": True}}))
        super().launch()

    def setUp(self):
        self.tab = self.spawn("/lab")

    def tearDown(self):
        self.cmd(agent=A, op="close", tabs=[self.tab])

    def do(self, op, **kw):
        r = self.cmd(agent=A, op=op, tab=self.tab, **{"timeout": 30, **kw})
        self.assertTrue(r["ok"], (op, kw, r))
        return r["data"]

    def bad(self, op, want, **kw):
        r = self.cmd(agent=A, op=op, tab=self.tab, **{"timeout": 30, **kw})
        self.assertFalse(r["ok"], (op, kw, r))
        self.assertIn(want, r["error"])

    def log(self, want):
        ok = wait_for(lambda: want in json.loads(self.do("text", selector="#log")["text"] or "[]"), 5)
        self.assertTrue(ok, (want, self.do("text", selector="#log")))

    def test_mouse(self):
        self.do("click", selector="#b")
        self.log("click,false,false,false")  # the plain click stays what it was
        self.do("click", selector="#b", real=True)
        self.log("click,true,false,true")
        self.do("click", selector="#b", double=True)
        self.log("dblclick,true,false,true")
        self.do("click", selector="#b", modifiers=["Control"])
        self.log("click,true,true,true")
        self.do("click", selector="#b", button="right")
        self.log("contextmenu,true,false,true")
        n = len(self.tabs())
        self.do("click", selector="#blank", button="middle")  # a new tab behind this one, bound like it
        self.assertTrue(wait_for(lambda: len(self.tabs()) == n + 1, 5))
        self.bad("click", "covered", selector="#under", real=True)
        self.do("click", selector="#deep", real=True)  # in an open shadow root
        self.log("deep true")
        wait_for(lambda: self.cmd(agent=A, op="text", selector="#ib", tab=self.tab)["ok"], 10)
        self.assertEqual(self.do("click", selector="#ib", real=True)["clicked"], "Inner")  # in a frame of another site
        self.assertEqual(self.do("text", selector="#ib")["text"], "clicked true")
        r = self.cmd(agent=B, op="click", selector="#b", real=True, tab=self.tab)  # someone else's tab
        self.assertFalse(r["ok"], r)

    def test_keys(self):
        self.do("keys", selector="#in", text="cd")
        self.assertIn("abcd", json.dumps(self.do("snapshot")))
        self.do("keys", selector="#in", text="e!", slowly=True)
        self.log("key,!,Digit1,true,false")
        self.do("press", key="Control+a", selector="#in")
        self.log("key,a,KeyA,true,true")
        self.do("press", key="Backspace")
        self.assertEqual(self.do("keys", selector="#in", text="Привіт")["value"], "Привіт")
        self.assertNotIn("value", self.do("keys", selector="#pw", text="hunter2"))
        self.do("keys", selector="#ed", text=" new")
        self.assertEqual(self.do("text", selector="#ed")["text"], "old new")
        self.do("keys", selector="#q", text="cats", submit=True, nosend=True)  # a search is no sending
        self.log("searched cats")
        self.bad("press", "refused", selector="#name", key="Enter", nosend=True)
        self.bad("keys", "refused", selector="#name", text="x", submit=True, nosend=True)
        self.bad("click", "refused", selector="#apply button", real=True, nosend=True)
        self.assertNotIn("applied", self.do("text", selector="#log")["text"])
        self.bad("press", "нет клавиши", key="Foo")

    def test_drag_select_scroll(self):
        self.assertTrue(self.do("drag", **{"from": "#src", "to": "#dst"})["html5"])
        self.log("dropped card")
        self.assertFalse(self.do("drag", **{"from": "#range", "dx": 60, "dy": 0})["html5"])
        self.log("range true")
        self.assertEqual(self.do("select", selector="#multi", values=["1", "Three"])["selected"], ["One", "Three"])
        self.bad("select", "option not found", selector="#multi", values=["9"])
        self.assertEqual(self.do("scroll", selector="#list", dy=100)["y"], 100)

    def test_files(self):
        a, b = self.work / "a.txt", self.work / "b.txt"
        a.write_text("AAA"), b.write_text("BBB")
        (self.work / ".env").write_text("KEY=1")
        self.do("upload", selector="#file", paths=[str(a), str(b)])
        self.log("#file a.txt:AAA,b.txt:BBB")
        self.do("upload", selector="#pick", path=str(a))  # the button that opens the chooser
        self.log("#hid a.txt:AAA")
        self.bad("upload", "один файл", selector="#one", paths=[str(a), str(b)])
        self.bad("upload", "keys or passwords", selector="#one", path=str(self.work / ".env"))
        self.bad("upload", "no such file", selector="#one", path=str(self.work / "none.txt"))
        self.bad("upload", "full path", selector="#one", path="a.txt")

    def test_dialogs(self):
        r = self.do("click", selector="#ask")  # a plain click that the confirm() holds
        self.assertEqual(r["dialog"], {"kind": "confirm", "text": "Delete it?"})
        self.bad("text", "op dialog", selector="#log")
        self.assertTrue(wait_for(lambda: any(e["type"] == "dialog" and e.get("text") == "Delete it?" for e in self.events()), 5))
        self.assertEqual(self.do("dialog", accept=False)["answered"], "dismiss")
        self.log("confirm false")
        self.assertIn("dialog", self.do("click", selector="#name2", real=True))
        self.do("dialog", accept=True, text="Ann")
        self.log("prompt Ann")
        self.bad("dialog", "no dialog")

    def test_leave_page(self):
        self.do("navigate", url=self.site_url("/leave"))
        self.assertTrue(wait_for(lambda: self.tabs()[self.tab]["title"] == "leave", 10))
        self.do("click", selector="#b", real=True)  # Chrome asks only after an action of the user
        r = self.do("history", go="reload")
        self.assertEqual(r["dialog"]["kind"], "beforeunload")
        self.do("dialog", accept=True)
        self.assertTrue(wait_for(lambda: self.cmd(agent=A, op="text", tab=self.tab)["ok"], 10))

    def test_console(self):
        r = self.do("console")
        text = "\n".join(f"{e['level']}: {e['text']}" for e in r["entries"])
        for want in ('log: hello {"a":1,"list":[1,2]}', "warn: careful", "error: Error: boom", "error: from the frame"):
            self.assertIn(want, text)
        self.assertTrue(all(e["level"] == "error" for e in self.do("console", level="error")["entries"]))
        self.do("console", clear=True)
        self.assertEqual(self.do("console")["entries"], [])

    def test_network(self):
        self.log("api")
        first = self.do("network")
        self.assertTrue(any("/api" in e["url"] for e in first["earlier"]), first)  # before the record: what the page remembers
        r = self.do("network", reload=True, filter="/api")
        self.assertEqual([(e["method"], e["status"]) for e in r["requests"]], [("GET", 200)], r)
        self.assertNotIn("SECRET", json.dumps([first, r]))
        b = self.do("network", request=r["requests"][0]["id"])
        self.assertEqual(json.loads(b["body"]), {"ok": True, "access_token": "***", "items": ["one"]})
        self.assertTrue(self.do("idle", timeout=10)["idle"])
        self.assertTrue(any("/inner" in e["url"] for e in self.do("network", all=True)["requests"]))
        self.assertEqual(self.do("network", off=True), {"recording": False})

    def test_tree(self):
        t = self.do("tree")["tree"]
        self.assertRegex(t, r'- button "Press" \[ref=a\d+\]')
        self.assertRegex(t, r'- button "Deep" \[ref=a\d+\]')
        ref = self.do("tree", grep='button "Press"')["tree"].split("ref=")[1].split("]")[0]
        self.do("click", selector=f"[data-cb-ref={ref}]", real=True)
        self.log("click,true,false,true")
        inner = self.do("tree", grep='button "Inner"')["tree"].split("ref=")[1].split("]")[0]
        self.do("click", selector=f"[data-cb-ref={inner}]")
        self.assertEqual(self.do("text", selector="#ib")["text"], "clicked false")
        small = self.do("tree", grep='button "Small"')["tree"].split("ref=")[1].split("]")[0]
        self.do("click", selector=f"[data-cb-ref={small}]", real=True)
        self.assertEqual(self.do("text", selector="#sb")["text"], "pressed")
        self.assertNotIn("Claude", t)  # Elitra's own buttons
        part = self.do("tree", selector="#find")["tree"]
        self.assertTrue("Go" in part and "Press" not in part, part)
        self.bad("tree", "not found", selector="#none")

    def test_history(self):
        self.do("navigate", url=self.site_url("/two"))
        self.assertTrue(wait_for(lambda: self.tabs()[self.tab]["title"] == "two", 10))
        self.assertEqual(self.do("history", go="back")["title"], "lab")
        self.assertEqual(self.do("history", go="forward")["title"], "two")
        self.assertEqual(self.do("history", go="reload")["title"], "two")
        self.assertTrue(self.do("show")["shown"])

    def test_listen(self):
        self.assertEqual(self.do("listen", events=["keydown", "dblclick"])["listening"], ["keydown", "dblclick"])
        self.do("keys", selector="#in", text="zq", slowly=True)
        self.do("press", key="Escape", selector="#in")
        self.do("click", selector="#b", double=True)
        dom = lambda: [(e["event"], e.get("key")) for e in self.events() if e["type"] == "dom" and e["tab"] == self.tab]
        self.assertTrue(wait_for(lambda: ("dblclick", None) in dom(), 5), dom())
        self.assertIn(("keydown", "Escape"), dom())
        self.assertFalse([x for x in dom() if x[1] in ("z", "q")])  # letters typed into a field stay there
        self.do("navigate", url=self.site_url("/leave"))
        self.assertTrue(wait_for(lambda: self.tabs()[self.tab]["title"] == "leave", 10))
        n = len(dom())
        self.do("click", selector="#b", double=True)  # on the next page, too
        self.assertTrue(wait_for(lambda: len(dom()) > n, 5))
        self.assertEqual(self.do("listen", off=True)["listening"], [])
        self.bad("listen", "no such event", events=["mousemove"])

    def saved(self, **kw):
        files = self.do("save", **kw)["files"]
        for f in files:
            self.assertTrue(pathlib.Path(f["path"]).is_file(), f)
        return [pathlib.Path(f["path"]) for f in files]

    def test_save(self):
        self.do("navigate", url=self.site_url("/files"))
        self.assertTrue(wait_for(lambda: self.tabs()[self.tab]["title"] == "files", 10))
        [p] = self.saved(selector="#one")
        self.assertEqual((p.name, p.read_bytes(), p.parent.parent.name), ("pic.png", PNG, "files"))
        self.assertEqual(self.saved(selector="#one")[0].name, "pic (2).png")  # nothing is overwritten
        self.assertEqual(len(self.saved(selector=".g img", all=True)), 2)  # the same picture once
        self.assertEqual(self.saved(selector="#back")[0].read_bytes(), PNG)
        self.assertTrue(self.saved(selector="#draw")[0].read_bytes().startswith(b"\x89PNG"))
        self.assertIn("<circle", self.saved(selector="#vec")[0].read_text())
        self.assertEqual(self.saved(url="/pic.png", name="../../evil:name.png")[0].name, "_.._evil_name.png")  # no way out of the folder
        self.assertEqual(self.saved(url="/fake.jpg")[0].name, "fake.png")  # named after what it is
        [p] = self.saved(selector="#doc")
        self.assertEqual((p.name[:5], p.suffix, p.read_bytes()), ("отчёт", ".pdf", b"%PDF-1"))
        proj = self.work / "proj-a" / "assets"
        self.assertEqual(self.saved(selector="#one", to=str(proj)), [proj / "pic.png"])
        self.assertEqual(self.saved(selector="#one", to=str(proj / "logo.png")), [proj / "logo.png"])
        self.bad("save", "full path", selector="#one", to="assets")
        self.bad("save", "refused", selector="#send")
        self.bad("save", "no download began", selector="#none")
        r = self.cmd(agent=A, op="files", limit=50)
        self.assertEqual(r["files"][0]["path"], str(proj / "logo.png"))
        self.assertTrue(all(pathlib.Path(f["path"]).is_file() for f in r["files"]))
        self.assertNotIn("SECRET", json.dumps(r))
        self.assertEqual(self.cmd(agent=B, op="files")["files"], [])  # another session sees its own

    def test_downloads(self):
        """What a click of Claude downloads lands in the known folder although Chrome is set to ask; the path comes by itself."""
        self.do("navigate", url=self.site_url("/files"))
        self.assertTrue(wait_for(lambda: self.tabs()[self.tab]["title"] == "files", 10))
        [p] = self.saved(selector="#blob")  # a button: pressed, its download caught
        self.assertEqual((p.name, p.read_text()), ("таблица.csv", "a,b"))
        self.do("click", selector="#blob", real=True)  # a click (without a real one Chrome asks whether the site may download several files)
        got = wait_for(lambda: self.cmd(agent=A, op="text", selector="title", tab=self.tab).get("saved"), 10, 0.5)
        self.assertEqual((pathlib.Path(got[0]["path"]).name, got[0]["kind"]), ("таблица (2).csv", "download"))
        self.do("click", selector="#doc", real=True)  # a link the server answers with an attachment
        self.assertTrue(wait_for(lambda: "отчёт" in json.dumps(self.cmd(agent=A, op="files", wait=5)["files"][0], ensure_ascii=False), 10, 0.5))
        self.assertTrue([e for e in self.events() if e["type"] == "download" and e["state"] == "complete" and e["path"].endswith(".csv")])
        # what cannot be fetched a second time stays Chrome's: Yarik's window asks where to (here nobody is there, it is cancelled)
        self.bad("save", "USER_CANCELED", selector="#gone", timeout=40)
        self.assertEqual(self.saved(selector="#onetime")[0].name, "once.zip")  # a link is fetched once, not pressed as well
        # a download nobody of us started: Chrome's alone, although a click of Claude was there some seconds before
        self.do("click", selector="#later", real=True)
        mine = len(self.cmd(agent=A, op="files", limit=50)["files"])
        self.assertTrue(wait_for(lambda: [e for e in self.events() if e["type"] == "download" and e.get("path") == "later.csv" and e["state"] == "interrupted"], 25, 0.5))
        self.assertEqual(len(self.cmd(agent=A, op="files", limit=50)["files"]), mine)

    def test_video(self):
        self.do("navigate", url=self.site_url("/video"))
        self.assertTrue(wait_for(lambda: self.tabs()[self.tab]["title"] == "video", 10))
        time.sleep(1)
        r = self.do("video", frames=4, interval=200)
        self.assertEqual(r["source"], "<video#v>")
        pics = [base64.b64decode(f["jpeg"]) for f in r["frames"]]
        self.assertTrue(len(pics) == 4 and all(p[:2] == b"\xff\xd8" for p in pics))
        times = [float(f["time"].split("/")[0]) for f in r["frames"]]
        self.assertGreater(times[-1], times[0])


if __name__ == "__main__":
    unittest.main()
