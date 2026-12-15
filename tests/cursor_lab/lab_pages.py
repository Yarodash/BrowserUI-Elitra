"""Cursor lab: the pages and scenarios (the ops an agent sends, with realistic «thinking» gaps between them).

Each scenario: {id, slug, title, theme, vp: (w, h), dsf, reduced, pages: {name: html}, steps: [...], quick: bool}.
Steps (gap = seconds of «thinking» before the step, like an LLM between tool calls):
  ("op", gap, agent, cmd)              a bridge command for the page (cmd.expect: lab-only expectations, e.g. {"change": False})
  ("fop", gap, agent, frame_sel, cmd)  the same inside a same-origin iframe
  ("js", gap, code)                    the page / the user does something (not the agent)
  ("reload", gap)                      the user reloads the page
  ("turn", gap, agent, "done")         the session's turn ended (what the bridge reads from the transcript)
  ("assert", gap, js, label)           a JS expression that must be true (typed values, React state, …)
Agents: "A", "B", "C" (see AGENTS). Pages load /lab/runtime.js, which runs the real cursor code of the extension.
"""
import json
import random

AGENTS = {
    "A": {"id": "0c39462d-3162-4b31-932c-2fe0014d940b", "name": "job-search", "hue": 200},     # hue: what the server gave
    "B": {"id": "7f046415-1111-4222-8333-944455556666", "name": "BrowserUI-Elitra", "hue": 32},  # (its console tab's colour)
    "C": {"id": "fe569403-7e52-470a-a2c5-08c7be6902d6", "name": "kinogo"},
}

THEMES = {  # bg, fg, card, muted, accent, font, radius, gap
    "github": ("#f6f8fa", "#1f2328", "#ffffff", "#57606a", "#1f883d", "system-ui, -apple-system, Segoe UI, sans-serif", 8, 16),
    "dark": ("#0d1117", "#e6edf3", "#161b22", "#8b949e", "#2f81f7", "system-ui, Segoe UI, sans-serif", 8, 16),
    "paper": ("#fbf7ef", "#2b2118", "#fffdf8", "#7a6a58", "#b4532a", "Georgia, 'Times New Roman', serif", 2, 22),
    "mint": ("#ecfdf5", "#064e3b", "#ffffff", "#047857", "#059669", "Verdana, sans-serif", 14, 14),
    "corp": ("#eef2f7", "#1e293b", "#ffffff", "#64748b", "#4f46e5", "Arial, sans-serif", 4, 12),
    "neon": ("#120724", "#f5e9ff", "#1f0f3a", "#b89ad9", "#ff3ea5", "'Trebuchet MS', sans-serif", 12, 14),
    "dense": ("#ffffff", "#111111", "#fafafa", "#666666", "#0057b8", "Tahoma, Arial, sans-serif", 0, 4),
    "sand": ("#f3eadb", "#3b2f22", "#fff8ec", "#8a7660", "#c27c0e", "'Segoe UI', sans-serif", 18, 18),
    "slate": ("#1e293b", "#e2e8f0", "#273449", "#94a3b8", "#38bdf8", "Consolas, 'Courier New', monospace", 6, 12),
    "rose": ("#fff1f2", "#4c0519", "#ffffff", "#9f1239", "#e11d48", "system-ui, sans-serif", 10, 16),
    "ocean": ("#e0f2fe", "#0c4a6e", "#f8fdff", "#0369a1", "#0284c7", "'Segoe UI', sans-serif", 6, 16),
    "mono": ("#fafafa", "#000000", "#ffffff", "#555555", "#000000", "'Courier New', monospace", 0, 14),
}

BASE_CSS = """
*{box-sizing:border-box} html,body{margin:0}
body{background:var(--bg);color:var(--fg);font:14px/1.5 var(--font)}
.wrap{max-width:1100px;margin:0 auto;padding:var(--gap)}
.card{background:var(--card);border:1px solid color-mix(in srgb,var(--fg) 14%,transparent);border-radius:var(--rad);padding:calc(var(--gap) + 4px);margin-bottom:var(--gap)}
h1,h2,h3{margin:.2em 0 .6em} h1{font-size:24px} h2{font-size:19px} .mut{color:var(--mut)}
.f{display:block;margin:0 0 12px} .f>span{display:block;font-size:12px;color:var(--mut);margin-bottom:3px}
input,select,textarea{font:inherit;color:inherit;background:var(--bg);border:1px solid color-mix(in srgb,var(--fg) 25%,transparent);border-radius:calc(var(--rad) / 2);padding:7px 9px;width:100%}
input[type=checkbox],input[type=radio]{width:auto} .row{display:flex;gap:8px;align-items:center;margin:6px 0}
.btn{font:inherit;padding:8px 16px;border-radius:var(--rad);border:1px solid var(--acc);background:var(--acc);color:#fff;cursor:pointer;margin:4px 6px 4px 0}
.btn.ghost{background:transparent;color:var(--acc)} .grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:var(--gap)} nav a{color:var(--acc);margin-right:14px;text-decoration:none}
header.top{background:var(--card);border-bottom:1px solid color-mix(in srgb,var(--fg) 14%,transparent);padding:10px var(--gap);display:flex;gap:16px;align-items:center}
table{border-collapse:collapse;width:100%} td,th{padding:6px 8px;border-bottom:1px solid color-mix(in srgb,var(--fg) 10%,transparent);text-align:left}
pre#state{font-size:11px;white-space:pre-wrap;color:var(--mut)}
"""

R = random.Random(7)
WORDS = ("lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna "
         "aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute "
         "irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident").split()


def words(n, seed=None):
    r = random.Random(seed if seed is not None else n)
    return " ".join(r.choice(WORDS) for _ in range(n)).capitalize() + "."


def page(title, body, theme="github", css="", js="", lang="en", dir_="ltr", head=""):
    bg, fg, card, mut, acc, font, rad, gap = THEMES[theme]
    vars_ = f":root{{--bg:{bg};--fg:{fg};--card:{card};--mut:{mut};--acc:{acc};--font:{font};--rad:{rad}px;--gap:{gap}px}}"
    return (f'<!doctype html><html lang="{lang}" dir="{dir_}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            f"<title>{title}</title><style>{vars_}{BASE_CSS}{css}</style>{head}<script src=\"/lab/runtime.js\"></script></head>"
            f"<body>{body}<script>{js}</script></body></html>")


def fld(label, id_, type_="text", ph=""):
    return f'<label class="f"><span>{label}</span><input id="{id_}" name="{id_}" type="{type_}" placeholder="{ph}"></label>'


def area(label, id_, rows=4):
    return f'<label class="f"><span>{label}</span><textarea id="{id_}" name="{id_}" rows="{rows}"></textarea></label>'


def sel(label, id_, opts):
    o = "".join(f"<option>{x}</option>" for x in ["—"] + list(opts))
    return f'<label class="f"><span>{label}</span><select id="{id_}" name="{id_}">{o}</select></label>'


def radios(name, opts):
    return "".join(f'<label class="row"><input type="radio" name="{name}" id="{name}-{i}" value="{o}"> {o}</label>' for i, o in enumerate(opts))


def checks(prefix, opts):
    return "".join(f'<label class="row"><input type="checkbox" id="{prefix}-{i}"> {o}</label>' for i, o in enumerate(opts))


# ---- step helpers
def op(gap, agent, op_, sel_=None, **kw):
    cmd = {"op": op_}
    if sel_ is not None:
        cmd["selector"] = sel_
    cmd.update(kw)
    return ("op", gap, agent, cmd)


def fill(gap, agent, sel_, value, **kw):
    return op(gap, agent, "fill", sel_, value=value, **kw)


def js(gap, code):
    return ("js", gap, code)


def done(gap, *agents):
    return [("turn", gap if i == 0 else 0, a, "done") for i, a in enumerate(agents or ["A"])]


def check_value(sel_, value, label=None):
    return ("assert", 0.3, f"(document.querySelector({json.dumps(sel_)}).value === {json.dumps(value)})", label or f"value of {sel_}")


SCENARIOS = []


def scenario(slug, title, theme, pages, steps, vp=(1280, 800), dsf=1, reduced=False, quick=False, note=""):
    SCENARIOS.append({"id": len(SCENARIOS) + 1, "slug": slug, "title": title, "theme": theme,
                      "pages": pages if isinstance(pages, dict) else {"": pages}, "steps": steps, "vp": vp, "dsf": dsf,
                      "reduced": reduced, "quick": quick, "note": note})


# ------------------------------------------------------------------------------------------ 1-6 job applications / forms
def job_form_body(prefix="", long=True):
    b = ('<header class="top"><b>Careers</b><nav><a href="#">Jobs</a><a href="#">Teams</a><a href="#">Life</a></nav></header>'
         '<div class="wrap"><div class="card"><h1>Senior Frontend Engineer</h1><p class="mut">Warsaw · Hybrid · Full-time</p>'
         + words(60, 1) + '</div><form class="card" id="app" onsubmit="return false"><h2>Personal information</h2>'
         '<div class="grid2">' + fld("First name *", "first") + fld("Last name *", "last") + '</div>'
         + fld("Email *", "email", "email", "you@example.com") + fld("Phone *", "phone", "tel")
         + fld("LinkedIn profile", "linkedin", "url") + fld("Portfolio / GitHub", "github", "url")
         + sel("Country", "country", ["Poland", "Ukraine", "Germany", "Netherlands"])
         + '<h2>Resume</h2><label class="f"><span>CV (PDF)</span><input type="file" id="cv"></label>')
    if long:
        b += ('<h2>Questions</h2>' + sel("Years of React experience", "years", ["<1", "1-3", "3-5", "5+"])
              + '<div class="f"><span class="mut">Work authorization</span>' + radios("auth", ["EU citizen", "Work permit", "Need sponsorship"]) + '</div>'
              + fld("Expected salary (PLN / month)", "salary", "number") + fld("Notice period", "notice")
              + area("Cover letter", "cover", 8)
              + '<div class="f"><span class="mut">Skills</span><div id="tags" class="row"></div>'
              + '<input id="skill" role="combobox" aria-controls="skill-list" placeholder="Type a skill…" autocomplete="off">'
              + '<ul id="skill-list" role="listbox" hidden style="list-style:none;padding:4px;margin:4px 0;border:1px solid #ccc;border-radius:6px"></ul></div>'
              + checks("agree", ["I agree to the processing of my personal data", "Send me future openings"])
              + area("Anything else?", "extra", 3))
    b += '<button class="btn" id="next" type="button">Next step</button><button class="btn" type="submit">Submit application</button></form></div>'
    return b


SKILL_JS = """
const SK=['React','Redux','TypeScript','Testing Library','Node.js','GraphQL','Playwright','CSS Grid','Webpack','Vite'];
const inp=document.getElementById('skill'), list=document.getElementById('skill-list');
if(inp){inp.addEventListener('input',()=>{const q=inp.value.toLowerCase();list.innerHTML='';
 SK.filter(s=>q&&s.toLowerCase().includes(q)).forEach((s,i)=>{const li=document.createElement('li');li.setAttribute('role','option');li.id='skill-option-'+i;li.textContent=s;li.style.padding='3px 6px';li.style.cursor='pointer';
 li.addEventListener('click',()=>{const t=document.createElement('span');t.className='btn ghost';t.textContent=s+' ×';document.getElementById('tags').appendChild(t);inp.value='';list.hidden=true;});list.appendChild(li);});
 list.hidden=!list.children.length;});}
window.__inputs={};document.addEventListener('input',e=>{const k=e.target.id;window.__inputs[k]=(window.__inputs[k]||0)+1;},true);
"""

job_steps = [
    op(0, "A", "snapshot"),
    fill(6, "A", "#first", "Yaroslav"), fill(2.2, "A", "#last", "Lukianets"),
    fill(2.0, "A", "#email", "yaroslav.l@example.com"), fill(2.1, "A", "#phone", "+48 512 345 678"),
    fill(3.5, "A", "#linkedin", "https://www.linkedin.com/in/yaroslav-lukianets"),
    op(2.5, "A", "select", "#country", text="Poland"),
    op(4, "A", "select", "#years", text="5+"),
    op(2, "A", "radio", name="auth", text="Work permit"),
    fill(3, "A", "#salary", "24000"),
    fill(25, "A", "#cover", "Dear hiring team,\n\nI have built React applications for seven years, most recently a design system used by "
         "40 product teams. I care about accessibility, performance budgets and tests that read like specifications. "
         "I would love to bring that to your frontend platform team.\n\nBest regards,\nYaroslav"),
    op(5, "A", "select", "#skill", text="TypeScript"),
    op(2.5, "A", "check", "#agree-0", checked=True),
    fill(2, "A", "#extra", "Available from February."),
    op(8, "A", "hover", "button[type=submit]", note="готово — отправка за тобой", hold=4),
]
scenario("job-ats-long", "ATS job application (long form, typing, skills combobox)", "github",
         page("Apply — Senior Frontend", job_form_body(), "github", js=SKILL_JS),
         job_steps + [check_value("#first", "Yaroslav"), check_value("#email", "yaroslav.l@example.com"),
                      ("assert", 0.1, "document.querySelector('#cover').value.startsWith('Dear hiring team')", "cover letter typed"),
                      ("assert", 0.1, "document.querySelector('#tags').textContent.includes('TypeScript')", "skill tag added")] + done(6))

scenario("job-react-controlled", "React-controlled application form (native setter + InputEvent per char)", "corp",
         page("Apply (React)", '<div class="wrap"><div id="react-root"></div></div>', "corp", head='<script src="/lab/react_form.js" defer></script>'),
         [op(0, "A", "snapshot"), fill(4, "A", "#r-first", "Yaroslav"), fill(1.8, "A", "#r-last", "Lukianets"),
          fill(1.8, "A", "#r-email", "y.lukianets@example.com"), fill(2.2, "A", "#r-phone", "+48 512 345 678"),
          fill(2.4, "A", "#r-linkedin", "https://linkedin.com/in/ylukianets"), fill(1.9, "A", "#r-city", "Warsaw"),
          op(3, "A", "select", "#r-exp", text="5-8"),
          fill(9, "A", "#r-cover", "Hello! I am a frontend engineer with a passion for fast, accessible interfaces. " * 3),
          op(2, "A", "check", "#r-remote", checked=True),
          ("assert", 0.6, "window.__reactState.first==='Yaroslav' && window.__reactState.email==='y.lukianets@example.com' && window.__reactState.city==='Warsaw'", "React state has the typed values"),
          ("assert", 0.1, "window.__reactState.phone==='+48 512 345 678'", "React phone (filtered by onChange) right"),
          ("assert", 0.1, "window.__reactState.cover.startsWith('Hello! I am') && window.__reactState.remote===true && window.__reactState.exp==='5-8'", "React cover / checkbox / select"),
          ] + done(5), quick=True)

KO_JS = """
// a Knockout-like model: reads the value on keyup and on change only (Oracle Recruiting style)
window.__ko={};for(const el of document.querySelectorAll('#ko input,#ko textarea')){
 const upd=()=>{window.__ko[el.id]=el.value;document.getElementById('ko-state').textContent=JSON.stringify(window.__ko)};
 el.addEventListener('keyup',upd);el.addEventListener('change',upd);}
"""
scenario("job-knockout-multistep", "Oracle-style multi-step form (keyup/change model), dark", "dark",
         page("Oracle Recruiting", '<div class="wrap"><div class="card"><div class="row"><b>Step <span id="stepn">1</span> of 3</b>'
              '<div style="flex:1;height:6px;background:#30363d;border-radius:3px"><div id="bar" style="width:33%;height:6px;background:var(--acc);border-radius:3px;transition:width .4s"></div></div></div></div>'
              '<form id="ko" class="card" onsubmit="return false"><section id="s1">' + fld("Full name", "k-name") + fld("Email", "k-email", "email")
              + fld("Phone", "k-phone", "tel") + '</section><section id="s2" hidden>' + fld("Current employer", "k-emp") + fld("Job title", "k-title")
              + area("Why us?", "k-why", 5) + '</section><section id="s3" hidden>' + checks("k-c", ["Terms", "Privacy"]) + '</section>'
              '<button type="button" class="btn" id="k-next">Continue</button><pre id="ko-state"></pre></form></div>', "dark",
              js=KO_JS + "let st=1;document.getElementById('k-next').onclick=()=>{document.getElementById('s'+st).hidden=true;st=Math.min(3,st+1);"
                 "document.getElementById('s'+st).hidden=false;document.getElementById('stepn').textContent=st;document.getElementById('bar').style.width=(st*33)+'%';};"),
         [op(0, "A", "snapshot"), fill(5, "A", "#k-name", "Yaroslav Lukianets"), fill(2, "A", "#k-email", "yl@example.com"),
          fill(2, "A", "#k-phone", "+48 600 100 200"), op(3, "A", "click", "#k-next", expect={"change": True}),
          op(4, "A", "snapshot"), fill(5, "A", "#k-emp", "Acme Software"), fill(2, "A", "#k-title", "Frontend Lead"),
          fill(6, "A", "#k-why", "Your product is used by millions and the frontend team ships weekly; I want to help it scale."),
          op(3, "A", "click", "#k-next", expect={"change": True}), op(3, "A", "check", "#k-c-0", checked=True),
          ("assert", 0.5, "window.__ko['k-name']==='Yaroslav Lukianets' && window.__ko['k-why'].startsWith('Your product')", "keyup/change model got the values")]
         + done(5))

scenario("job-greenhouse-scroll", "Greenhouse-like long page: fields far below the fold (scroll to each)", "paper",
         page("Job board", job_form_body() + '<div style="height:600px"></div>', "paper", js=SKILL_JS),
         [op(0, "A", "snapshot"), fill(5, "A", "#first", "Yaroslav"), fill(2, "A", "#email", "y@example.com"),
          fill(4, "A", "#salary", "26000"), fill(3, "A", "#notice", "1 month"), fill(5, "A", "#extra", "Thanks!"),
          fill(3, "A", "#first", "Yaroslav"), op(4, "A", "check", "#agree-1", checked=True)] + done(5))

scenario("job-contenteditable", "Lever-like form with a rich-text (contenteditable) cover letter, neon theme", "neon",
         page("Apply — Lever", '<div class="wrap"><form class="card" onsubmit="return false"><h1>Product Designer</h1>' + fld("Full name", "name")
              + fld("Email", "email", "email") + '<div class="f"><span>Cover letter</span><div id="rich" contenteditable="true" '
              'style="min-height:140px;border:1px solid #6b4b9a;border-radius:8px;padding:10px;background:#160a2c"></div></div>'
              + fld("Website", "site", "url") + '</form></div>', "neon"),
         [op(0, "A", "snapshot"), fill(4, "A", "#name", "Yaroslav Lukianets"), fill(2, "A", "#email", "y@example.com"),
          fill(7, "A", "#rich", "I design systems that scale: tokens, components and docs that engineers actually enjoy using."),
          fill(3, "A", "#site", "https://example.com"),
          ("assert", 0.5, "document.querySelector('#rich').innerText.trim().startsWith('I design systems')", "rich text typed")] + done(5))

scenario("job-password-signup", "Job board sign-up with password + confirmation", "mint",
         page("Create account", '<div class="wrap" style="max-width:460px"><form class="card" onsubmit="return false"><h1>Create your account</h1>'
              + fld("Email", "su-email", "email") + fld("Password", "su-pass", "password") + fld("Repeat password", "su-pass2", "password")
              + checks("su", ["I accept the terms"]) + '<button class="btn" type="button" id="su-go">Create account</button></form></div>', "mint"),
         [op(0, "A", "snapshot"), fill(4, "A", "#su-email", "yaroslav@example.com"), fill(2, "A", "#su-pass", "S3cret-pass-2026!"),
          fill(1.6, "A", "#su-pass2", "S3cret-pass-2026!"), op(2, "A", "check", "#su-0", checked=True),
          check_value("#su-pass", "S3cret-pass-2026!", "password typed"),
          ("assert", 0.1, "!document.documentElement.outerHTML.includes('S3cret')", "password never in the DOM")] + done(4), quick=True)

# ------------------------------------------------------------------------------------------ 7 login
scenario("login", "Login form (small card, centred)", "ocean",
         page("Sign in", '<div style="display:grid;place-items:center;height:100vh"><form class="card" style="width:340px" onsubmit="return false">'
              '<h2>Sign in</h2>' + fld("Email", "lg-email", "email") + fld("Password", "lg-pass", "password")
              + '<button class="btn" id="lg-next" type="button">Next</button><a href="#" id="lg-forgot" class="mut">Forgot password?</a></form></div>', "ocean",
              js="document.getElementById('lg-next').onclick=()=>{const p=document.createElement('p');p.className='mut';p.textContent='Checking…';document.forms[0].appendChild(p)};"),
         [op(0, "A", "snapshot"), fill(5, "A", "#lg-email", "y@example.com"), ("realclick", 0.3, "#lg-email"), fill(2, "A", "#lg-pass", "hunter2-long-pass"),
          op(3, "A", "click", "#lg-next", expect={"change": True}), ("tip", 8, "A")] + done(1), quick=True)

# ------------------------------------------------------------------------------------------ 8 checkout
scenario("checkout-multistep", "Checkout: cart → address → shipping → payment (SPA steps)", "sand",
         page("Checkout", '<div class="wrap"><div class="grid2"><div><div class="card" id="step"></div></div><div class="card"><h2>Order</h2>'
              '<table><tr><td>Coffee beans 1 kg</td><td>89 zł</td></tr><tr><td>Grinder</td><td>420 zł</td></tr><tr><th>Total</th><th id="tot">509 zł</th></tr></table></div></div></div>', "sand",
              js="""const S=[`<h2>Address</h2>${'<label class=f><span>Street</span><input id=street></label><label class=f><span>City</span><input id=city></label><label class=f><span>ZIP</span><input id=zip></label>'}`,
`<h2>Shipping</h2><label class=row><input type=radio name=ship id=ship-0> Courier 15 zł</label><label class=row><input type=radio name=ship id=ship-1> Parcel locker 9 zł</label>`,
`<h2>Payment</h2><label class=f><span>Card holder</span><input id=holder></label><p class=mut>Card details are entered by the human.</p>`];
let i=0;function show(){document.getElementById('step').innerHTML=S[i]+'<button class="btn" id="go" type="button">Continue</button>';document.getElementById('go').onclick=()=>{i=Math.min(2,i+1);show();if(i===1)document.getElementById('tot').textContent='518 zł'}}show();"""),
         [op(0, "A", "snapshot"), fill(4, "A", "#street", "ul. Marszałkowska 10"), fill(2, "A", "#city", "Warszawa"), fill(2, "A", "#zip", "00-001"),
          op(3, "A", "click", "#go", expect={"change": True}), op(3, "A", "radio", name="ship", text="Parcel locker 9 zł"),
          op(2.5, "A", "click", "#go", expect={"change": True}), fill(4, "A", "#holder", "YAROSLAV LUKIANETS")] + done(5))

# ------------------------------------------------------------------------------------------ 9 data table
rows = "".join(f"<tr><td>{1000 + i}</td><td>{R.choice(['Anna','Piotr','Olena','Marek','Iryna','Tomasz'])} {R.choice(['K.','N.','W.','Z.'])}</td>"
               f"<td>{R.choice(['Warsaw','Kraków','Lviv','Gdańsk'])}</td><td>{R.randint(100, 9000)}</td></tr>" for i in range(60))
scenario("data-table", "Data table: sort, filter, paginate", "corp",
         page("Orders", '<div class="wrap"><div class="card"><div class="row"><input id="q" placeholder="Filter…" style="max-width:260px">'
              '<button class="btn ghost" id="prev">‹ Prev</button><span id="pg">1 / 4</span><button class="btn ghost" id="nextp">Next ›</button></div>'
              '<table id="t"><thead><tr><th id="h-id">#</th><th id="h-name">Name</th><th id="h-city">City</th><th id="h-sum">Sum ▾</th></tr></thead><tbody>'
              + rows + '</tbody></table></div></div>', "corp",
              js="""const tb=document.querySelector('#t tbody');const all=[...tb.rows];let page=0,q='',key=0,dir=1;
function draw(){const f=all.filter(r=>r.innerText.toLowerCase().includes(q));f.sort((a,b)=>{const x=a.cells[key].innerText,y=b.cells[key].innerText;return (isNaN(x)?x.localeCompare(y):x-y)*dir});
tb.replaceChildren(...f.slice(page*15,page*15+15));document.getElementById('pg').textContent=(page+1)+' / '+Math.max(1,Math.ceil(f.length/15))}
['h-id','h-name','h-city','h-sum'].forEach((h,i)=>document.getElementById(h).onclick=()=>{dir=key===i?-dir:1;key=i;draw()});
document.getElementById('nextp').onclick=()=>{page=Math.min(3,page+1);draw()};document.getElementById('prev').onclick=()=>{page=Math.max(0,page-1);draw()};
document.getElementById('q').addEventListener('input',e=>{q=e.target.value.toLowerCase();page=0;draw()});draw();"""),
         [op(0, "A", "snapshot"), op(5, "A", "click", "#h-sum", expect={"change": True}), op(3, "A", "text", "#t"),
          op(6, "A", "click", "#nextp", expect={"change": True}), fill(4, "A", "#q", "warsaw"), op(3, "A", "text", "#t"),
          op(3, "A", "click", "#h-name", expect={"change": True})] + done(6))

# ------------------------------------------------------------------------------------------ 10 long article
art = "".join(f"<h2 id='s{i}'>Section {i + 1}</h2><p>{words(120, i)}</p><p>{words(90, i + 100)}</p>" for i in range(14))
scenario("long-article", "Long article: read, scroll through, one 80 s think (keeps showing «busy»)", "paper",
         page("Article", f'<article class="wrap" style="max-width:720px"><h1>How to hire frontend engineers</h1>{art}</article>', "paper"),
         [op(0, "A", "text"), op(9, "A", "scroll", "#s4"), op(6, "A", "text", "#s4"), op(12, "A", "scroll", "#s9"),
          op(5, "A", "text", "#s9"), op(80, "A", "scroll", "#s13"), op(4, "A", "text", "#s13")] + done(5),
         note="the 80 s gap: past the old 75 s fade")

# ------------------------------------------------------------------------------------------ 11 infinite feed
scenario("infinite-feed", "Infinite feed: items appended on scroll + a live «new posts» counter", "rose",
         page("Feed", '<div class="wrap" style="max-width:640px"><div class="card row"><b>Feed</b><span class="mut" id="newc">0 new</span></div><div id="feed"></div><div id="sentinel" style="height:40px"></div></div>', "rose",
              js="""let n=0;const feed=document.getElementById('feed');function more(k){for(let i=0;i<k;i++){const d=document.createElement('div');d.className='card';d.id='post'+n;d.innerHTML='<b>User '+(n%17)+'</b><p>'+('Post number '+n+'. ').repeat(4)+'</p><button class="btn ghost" id="like'+n+'">Like</button>';feed.appendChild(d);n++}}more(8);
new IntersectionObserver(e=>{if(e[0].isIntersecting)more(5)}).observe(document.getElementById('sentinel'));let c=0;setInterval(()=>{document.getElementById('newc').textContent=(++c)+' new'},2000);
document.addEventListener('click',e=>{if(e.target.id&&e.target.id.startsWith('like'))e.target.textContent='Liked ♥'});"""),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#like1", expect={"change": False}), op(5, "A", "scroll", "#post7"),
          op(4, "A", "click", "#like9", expect={"change": False}), op(6, "A", "scroll", "#post12"), op(3, "A", "text", "#post12")] + done(5),
         note="a counter ticks every 2 s: never «изменилось»")

# ------------------------------------------------------------------------------------------ 12 SPA routes
scenario("spa-routes", "SPA: pushState route changes replace the whole content", "slate",
         page("SPA", '<header class="top"><b>App</b><nav><a href="/home" id="r-home">Home</a><a href="/jobs" id="r-jobs">Jobs</a><a href="/settings" id="r-set">Settings</a></nav></header><main class="wrap" id="view"></main>', "slate",
              js="""const V={'/home':'<div class=card><h1>Home</h1><p>'+'Welcome back. '.repeat(30)+'</p></div>','/jobs':'<div class=grid3>'+Array.from({length:9},(_,i)=>'<div class=card><h3>Job '+i+'</h3><button class="btn" id="job'+i+'">Open</button></div>').join('')+'</div>','/settings':'<div class=card><label class=f><span>Display name</span><input id=dn></label><label class=row><input type=checkbox id=dark> Dark mode</label></div>'};
function go(p){document.getElementById('view').innerHTML=V[p]||V['/home'];}document.querySelectorAll('nav a').forEach(a=>a.onclick=e=>{e.preventDefault();history.pushState({},'',a.getAttribute('href')+location.search);go(a.getAttribute('href'))});go('/home');"""),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#r-jobs", expect={"change": True}), op(4, "A", "snapshot"),
          op(5, "A", "click", "#job4", expect={"change": False}), op(3, "A", "click", "#r-set", expect={"change": True}),
          fill(4, "A", "#dn", "Yarik"), op(2, "A", "check", "#dark", checked=True)] + done(5))

# ------------------------------------------------------------------------------------------ 13 modal (top layer)
scenario("modal-dialog", "<dialog> showModal (top layer) over the page; ops inside it", "github",
         page("Modal", '<div class="wrap"><div class="card"><h1>Settings</h1><button class="btn" id="open">Edit profile</button>' + words(80) + '</div>'
              '<dialog id="dlg" style="border:none;border-radius:12px;padding:20px;width:420px"><h2>Edit profile</h2>' + fld("Headline", "headline") + area("About", "about", 4)
              + '<button class="btn" id="dlg-close" type="button">Close</button></dialog></div>', "github",
              js="document.getElementById('open').onclick=()=>document.getElementById('dlg').showModal();document.getElementById('dlg-close').onclick=()=>document.getElementById('dlg').close();"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#open", expect={"change": True}), fill(4, "A", "#headline", "Frontend engineer, React & TypeScript"),
          fill(3, "A", "#about", "Seven years of building web apps."), op(3, "A", "click", "#dlg-close", expect={"change": True})] + done(5), quick=True)

# ------------------------------------------------------------------------------------------ 14 drawer
scenario("drawer", "Side drawer slides in (transform transition), filter inside", "mint",
         page("Drawer", '<div class="wrap"><button class="btn" id="filters">Filters</button><div class="grid3">' + "".join(f'<div class="card"><h3>Item {i}</h3><p>{words(20, i)}</p></div>' for i in range(9)) + '</div></div>'
              '<aside id="drawer" style="position:fixed;top:0;right:0;width:340px;height:100vh;background:var(--card);box-shadow:-8px 0 24px rgba(0,0,0,.2);padding:20px;transform:translateX(100%);transition:transform .35s ease">'
              '<h2>Filters</h2>' + sel("Category", "cat", ["Books", "Music", "Garden"]) + checks("fc", ["In stock", "On sale"]) + '<button class="btn" id="apply" type="button">Apply</button></aside>', "mint",
              js="document.getElementById('filters').onclick=()=>document.getElementById('drawer').style.transform='none';document.getElementById('apply').onclick=()=>document.getElementById('drawer').style.transform='translateX(100%)';"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#filters", expect={"change": True}), op(1.5, "A", "select", "#cat", text="Garden"),
          op(2, "A", "check", "#fc-1", checked=True), op(2, "A", "click", "#apply", expect={"change": True})] + done(5))

# ------------------------------------------------------------------------------------------ 15 hover menus
scenario("hover-menus", "Dropdown + JS hover menu (op hover with note), mega menu", "corp",
         page("Menus", '<header class="top"><b>Shop</b><div class="menu" id="m1" style="position:relative"><button class="btn ghost" id="cat">Catalog ▾</button>'
              '<div id="mega" hidden style="position:absolute;top:100%;left:0;width:520px;background:var(--card);border:1px solid #ccc;border-radius:8px;padding:12px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;z-index:5">'
              + "".join(f'<a href="#" id="mi{i}">Category {i}</a>' for i in range(12)) + '</div></div><select id="sort"><option>Popular</option><option>Cheapest</option><option>Newest</option></select></header>'
              '<div class="wrap grid3">' + "".join(f'<div class="card"><h3>Product {i}</h3><p>{words(16, i)}</p></div>' for i in range(9)) + '</div>', "corp",
              js="const m=document.getElementById('m1');m.addEventListener('mouseenter',()=>document.getElementById('mega').hidden=false);m.addEventListener('mouseleave',()=>document.getElementById('mega').hidden=true);"),
         [op(0, "A", "snapshot"), op(4, "A", "hover", "#cat", note="тут каталог", hold=3), op(3, "A", "click", "#mi7", expect={"change": False}),
          op(4, "A", "select", "#sort", text="Cheapest"), op(5, "A", "hover", ".card:nth-child(5)", note="вот этот товар", hold=5)] + done(6))

# ------------------------------------------------------------------------------------------ 16 tabs / accordion
scenario("tabs-accordion", "Tabs + accordion (content swaps, height animation)", "ocean",
         page("Tabs", '<div class="wrap"><div class="card"><div class="row" role="tablist">' + "".join(f'<button class="btn ghost" role="tab" id="tab{i}">Tab {i}</button>' for i in range(4))
              + '</div><div id="panel" class="card">' + words(50, 0) + '</div></div><div class="card">' + "".join(f'<details id="acc{i}"><summary id="sum{i}">Question {i}</summary><p>{words(40, i)}</p></details>' for i in range(6)) + '</div></div>', "ocean",
              js="for(let i=0;i<4;i++)document.getElementById('tab'+i).onclick=()=>{document.getElementById('panel').innerHTML='<h3>Tab '+i+'</h3>'+'Content of tab '+i+'. '.repeat(20)};"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#tab2", expect={"change": True}), op(3, "A", "click", "#sum3", expect={"change": True}),
          op(3, "A", "text", "#acc3"), op(3, "A", "click", "#tab3", expect={"change": True})] + done(5))

# ------------------------------------------------------------------------------------------ 17 date picker
scenario("date-picker", "Custom date picker popup + native date input", "rose",
         page("Booking", '<div class="wrap" style="max-width:520px"><div class="card"><h2>Book a call</h2><label class="f"><span>Date</span><input id="dp" readonly placeholder="Pick a date"></label>'
              '<div id="cal" hidden class="card" style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;max-width:330px"></div>' + fld("Native date", "nd", "date") + fld("Time", "tm", "time") + '</div></div>', "rose",
              js="const cal=document.getElementById('cal');for(let d=1;d<=31;d++){const b=document.createElement('button');b.type='button';b.className='btn ghost';b.style.margin='0';b.style.padding='4px';b.id='d'+d;b.textContent=d;b.onclick=()=>{document.getElementById('dp').value='2026-12-'+String(d).padStart(2,'0');cal.hidden=true};cal.appendChild(b)}"
                 "document.getElementById('dp').onclick=()=>{cal.hidden=false;cal.style.display='grid'};"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#dp", expect={"change": True}), op(3, "A", "click", "#d17", expect={"change": True}),
          fill(3, "A", "#nd", "2026-12-18"), fill(2, "A", "#tm", "14:30"), check_value("#nd", "2026-12-18")] + done(5))

# ------------------------------------------------------------------------------------------ 18 autocomplete
scenario("autocomplete", "Autocomplete combobox (role=combobox / listbox, the content script's pickCombo path)", "github",
         page("City", '<div class="wrap" style="max-width:560px"><div class="card"><h2>Where do you live?</h2>'
              '<div class="f"><span class="mut">City</span><input id="city-input" role="combobox" aria-controls="city-lb" autocomplete="off"><ul id="city-lb" role="listbox" hidden style="list-style:none;margin:2px 0;padding:4px;border:1px solid #ccc;border-radius:6px"></ul></div>' + fld("Street", "street") + '</div></div>', "github",
              js="""const C=['Warsaw','Wrocław','Kraków','Gdańsk','Lviv','Kyiv','Berlin','Vienna'];const i=document.getElementById('city-input'),l=document.getElementById('city-lb');
i.addEventListener('input',()=>{setTimeout(()=>{l.innerHTML='';C.filter(c=>c.toLowerCase().startsWith(i.value.toLowerCase())&&i.value).forEach((c,k)=>{const o=document.createElement('li');o.setAttribute('role','option');o.id='city-opt-'+k;o.textContent=c;o.style.padding='4px';o.onclick=()=>{i.value=c;l.hidden=true};l.appendChild(o)});l.hidden=!l.children.length},150)});"""),
         [op(0, "A", "snapshot"), op(4, "A", "select", "#city-input", text="Wrocław"), fill(3, "A", "#street", "Rynek 1"), check_value("#city-input", "Wrocław")] + done(5))

# ------------------------------------------------------------------------------------------ 19 toasts
scenario("toasts", "Toast notifications appear bottom-right after actions («изменилось» expected)", "dark",
         page("Toasts", '<div class="wrap"><div class="card"><h2>Profile</h2>' + fld("Name", "tn") + '<button class="btn" id="save" type="button">Save draft</button><button class="btn ghost" id="copy">Copy link</button></div></div>'
              '<div id="toasts" style="position:fixed;right:16px;bottom:16px;display:flex;flex-direction:column;gap:8px"></div>', "dark",
              js="function toast(t){const d=document.createElement('div');d.className='card';d.style.margin='0';d.style.minWidth='240px';d.textContent=t;document.getElementById('toasts').appendChild(d);setTimeout(()=>d.remove(),3500)}"
                 "document.getElementById('save').onclick=()=>setTimeout(()=>toast('Draft saved ✓'),300);document.getElementById('copy').onclick=()=>toast('Link copied');"),
         [op(0, "A", "snapshot"), fill(4, "A", "#tn", "Yaroslav"), op(2, "A", "click", "#save", expect={"change": True}),
          op(5, "A", "click", "#copy", expect={"change": True})] + done(5))

# ------------------------------------------------------------------------------------------ 20 sticky header / footer
scenario("sticky-header-footer", "Sticky header + sticky footer bar; targets right under them", "sand",
         page("Sticky", '<header class="top" style="position:sticky;top:0;z-index:10;height:64px">Sticky header <input id="search" placeholder="Search" style="max-width:240px"></header><div class="wrap">'
              + "".join(f'<div class="card" id="c{i}"><h3>Card {i}</h3><p>{words(30, i)}</p><button class="btn ghost" id="b{i}">Action {i}</button></div>' for i in range(20))
              + '</div><footer style="position:sticky;bottom:0;background:var(--acc);color:#fff;padding:14px;z-index:10"><button class="btn" id="foot" style="background:#fff;color:#000">Footer button</button></footer>', "sand"),
         [op(0, "A", "snapshot"), fill(4, "A", "#search", "garden"), op(4, "A", "click", "#b8", expect={"change": False}),
          op(4, "A", "click", "#foot", expect={"change": False}), op(4, "A", "click", "#b15", expect={"change": False})] + done(5))

# ------------------------------------------------------------------------------------------ 21 cookie banner (max z-index)
scenario("cookie-banner", "Cookie banner + fixed overlay with z-index 2147483647 over the targets", "github",
         page("Cookies", '<div class="wrap"><div class="card"><h1>News</h1>' + words(200) + '</div>' + fld("Newsletter email", "nl", "email") + '</div>'
              '<div id="cb" style="position:fixed;left:0;right:0;bottom:0;z-index:2147483647;background:#111;color:#fff;padding:18px;display:flex;gap:12px;align-items:center">'
              'We use cookies. <button class="btn" id="accept">Accept all</button><button class="btn ghost" id="settings">Settings</button></div>', "github",
              js="document.getElementById('accept').onclick=()=>setTimeout(()=>document.getElementById('cb').remove(),200);"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#accept", expect={"change": True}), fill(4, "A", "#nl", "y@example.com")] + done(5))

# ------------------------------------------------------------------------------------------ 22-24 noisy pages (false «изменилось»)
scenario("carousel-noise", "Auto-rotating carousel (every 900 ms) next to the form: no false «изменилось»", "rose",
         page("Carousel", '<div class="wrap"><div class="card" style="overflow:hidden;height:220px;position:relative"><div id="track" style="display:flex;transition:transform .5s;height:100%">'
              + "".join(f'<div style="flex:0 0 100%;display:grid;place-items:center;font-size:32px;background:hsl({i * 60} 70% 85%)" id="slide{i}">Slide {i}</div>' for i in range(6))
              + '</div></div><div class="card">' + fld("Email", "ce", "email") + checks("cc", ["Subscribe"]) + '<button class="btn" id="cgo" type="button">Save</button></div></div>', "rose",
              js="let k=0;setInterval(()=>{k=(k+1)%6;document.getElementById('track').style.transform='translateX(-'+k*100+'%)';document.querySelectorAll('#track>div').forEach((d,i)=>d.classList.toggle('on',i===k))},900);"),
         [op(0, "A", "snapshot"), fill(5, "A", "#ce", "y@example.com", expect={"change": False}), op(3, "A", "check", "#cc-0", checked=True, expect={"change": False}),
          op(3, "A", "click", "#cgo", expect={"change": False})] + done(5), quick=True)

scenario("clock-ticker", "Clocks, a stock ticker and a countdown updating every 250-1000 ms", "slate",
         page("Ticker", '<div class="wrap"><div class="grid3"><div class="card"><h3>Time</h3><div id="clock" style="font-size:28px"></div></div><div class="card"><h3>Ticker</h3><div id="tick"></div></div><div class="card"><h3>Sale ends</h3><div id="cd" style="font-size:28px"></div></div></div>'
              '<div class="card">' + fld("Search stocks", "ss") + '<button class="btn" id="sgo" type="button">Search</button><button class="btn ghost" id="fav">★ Watch</button></div></div>', "slate",
              js="setInterval(()=>{document.getElementById('clock').textContent=new Date().toLocaleTimeString()},1000);setInterval(()=>{document.getElementById('tick').innerHTML=['AAPL','MSFT','NVDA','CDR'].map(s=>s+' '+(100+Math.random()*50).toFixed(2)).join('<br>')},250);"
                 "let t=99999;setInterval(()=>{document.getElementById('cd').textContent=(t--)+' s'},500);document.getElementById('fav').onclick=e=>e.target.textContent='★ Watching';"),
         [op(0, "A", "snapshot"), fill(5, "A", "#ss", "NVDA", expect={"change": False}), op(3, "A", "click", "#fav", expect={"change": False}),
          op(4, "A", "click", "#sgo", expect={"change": False})] + done(5))

scenario("animated-noise", "Heavy page animation: canvas particles + CSS spinners + JS-driven transforms", "neon",
         page("Animated", '<canvas id="cv" width="1200" height="300" style="width:100%;height:300px;display:block"></canvas><div class="wrap"><div class="grid3">'
              + "".join(f'<div class="card"><div class="spin" style="width:40px;height:40px;border:4px solid var(--acc);border-top-color:transparent;border-radius:50%;animation:sp {0.6 + i * 0.2}s linear infinite"></div><button class="btn" id="ab{i}">Button {i}</button></div>' for i in range(6))
              + '</div><div class="card"><div id="bob" style="width:60px;height:60px;background:var(--acc);border-radius:50%"></div>' + fld("Message", "msg") + '</div></div>', "neon",
              css="@keyframes sp{to{transform:rotate(360deg)}}",
              js="const c=document.getElementById('cv').getContext('2d');const P=Array.from({length:300},()=>({x:Math.random()*1200,y:Math.random()*300,vx:Math.random()*2-1,vy:Math.random()*2-1}));"
                 "function f(t){c.fillStyle='rgba(18,7,36,.3)';c.fillRect(0,0,1200,300);c.fillStyle='#ff3ea5';for(const p of P){p.x=(p.x+p.vx+1200)%1200;p.y=(p.y+p.vy+300)%300;c.fillRect(p.x,p.y,3,3)}"
                 "document.getElementById('bob').style.transform='translateX('+(Math.sin(t/500)*200+200)+'px)';requestAnimationFrame(f)}requestAnimationFrame(f);"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#ab2", expect={"change": False}), fill(3, "A", "#msg", "hello there", expect={"change": False}),
          op(4, "A", "click", "#ab5", expect={"change": False}), op(3, "A", "hover", "#bob", note="этот шарик двигается", hold=3)] + done(5))

# ------------------------------------------------------------------------------------------ 25 video player
scenario("video-player", "Video player page (canvas «video» playing, controls, comments)", "dark",
         page("Player", '<div class="wrap"><div class="card" style="padding:0;overflow:hidden"><canvas id="vid" width="960" height="400" style="width:100%;display:block;background:#000"></canvas>'
              '<div class="row" style="padding:8px"><button class="btn" id="play">❚❚</button><input type="range" id="seek" style="flex:1"><button class="btn ghost" id="cc">CC</button><button class="btn ghost" id="fs">⛶</button></div></div>'
              '<div class="card">' + area("Comment", "cm", 2) + '<button class="btn" id="post" type="button">Comment</button><div id="cms"></div></div></div>', "dark",
              js="const v=document.getElementById('vid').getContext('2d');let on=true,t0=0;function f(t){if(on){v.fillStyle='hsl('+(t/20%360)+' 60% 30%)';v.fillRect(0,0,960,400);v.fillStyle='#fff';v.font='40px sans-serif';v.fillText((t/1000).toFixed(1)+' s',420,210);document.getElementById('seek').value=(t/300)%100}requestAnimationFrame(f)}requestAnimationFrame(f);"
                 "document.getElementById('play').onclick=e=>{on=!on;e.target.textContent=on?'❚❚':'▶'};document.getElementById('post').onclick=()=>{const p=document.createElement('p');p.textContent=document.getElementById('cm').value;document.getElementById('cms').appendChild(p)};"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#play", expect={"change": False}), op(3, "A", "click", "#cc", expect={"change": False}),
          fill(4, "A", "#cm", "Great episode!"), op(2, "A", "click", "#post", expect={"change": True})] + done(5))  # the new comment

# ------------------------------------------------------------------------------------------ 26 map / canvas
scenario("map-canvas", "Map: a big canvas with zoom / pan buttons and markers", "mint",
         page("Map", '<div style="position:relative;height:100vh"><canvas id="map" style="position:absolute;inset:0;width:100%;height:100%"></canvas>'
              '<div style="position:absolute;top:12px;left:12px;display:flex;flex-direction:column;gap:6px"><button class="btn" id="zin">+</button><button class="btn" id="zout">−</button></div>'
              '<div class="card" style="position:absolute;top:12px;right:12px;width:300px">' + fld("Search place", "place") + '<button class="btn" id="find" type="button">Find</button></div></div>', "mint",
              js="const cv=document.getElementById('map');let z=1;function draw(){cv.width=cv.clientWidth;cv.height=cv.clientHeight;const c=cv.getContext('2d');c.fillStyle='#d9f2e6';c.fillRect(0,0,cv.width,cv.height);c.strokeStyle='#9cc';for(let i=0;i<60;i++){c.beginPath();c.moveTo(i*40*z,0);c.lineTo(i*40*z-300,cv.height);c.stroke()}}draw();"
                 "document.getElementById('zin').onclick=()=>{z*=1.3;draw()};document.getElementById('zout').onclick=()=>{z/=1.3;draw()};"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#zin", expect={"change": False}), op(2, "A", "click", "#zin", expect={"change": False}),
          fill(4, "A", "#place", "Palace of Culture"), op(2, "A", "click", "#find", expect={"change": False})] + done(5))

# ------------------------------------------------------------------------------------------ 27 dashboard
bars = "".join(f'<rect x="{i * 34 + 10}" y="{200 - h}" width="24" height="{h}" fill="var(--acc)"/>' for i, h in enumerate([R.randint(30, 190) for _ in range(16)]))
scenario("dashboard-charts", "Dashboard: SVG charts re-render on a range filter, KPI tiles", "corp",
         page("Dashboard", '<div class="wrap"><div class="row"><select id="range" style="max-width:200px"><option>7 days</option><option>30 days</option><option>90 days</option></select><button class="btn" id="refresh">Refresh</button></div>'
              '<div class="grid3">' + "".join(f'<div class="card"><div class="mut">KPI {i}</div><div style="font-size:28px" id="kpi{i}">{R.randint(100, 999)}</div></div>' for i in range(6))
              + f'</div><div class="grid2"><div class="card"><svg id="chart1" viewBox="0 0 560 200" style="width:100%">{bars}</svg></div><div class="card"><svg id="chart2" viewBox="0 0 560 200" style="width:100%">{bars}</svg></div></div></div>', "corp",
              js="function rnd(){for(const s of ['chart1','chart2'])document.querySelectorAll('#'+s+' rect').forEach(r=>{const h=30+Math.random()*160;r.setAttribute('y',200-h);r.setAttribute('height',h)});for(let i=0;i<6;i++)document.getElementById('kpi'+i).textContent=Math.round(100+Math.random()*900)}"
                 "document.getElementById('range').onchange=()=>setTimeout(rnd,400);document.getElementById('refresh').onclick=()=>setTimeout(rnd,300);"),
         [op(0, "A", "snapshot"), op(5, "A", "select", "#range", text="30 days", expect={"change": True}), op(18, "A", "text", "#chart1"),
          op(4, "A", "click", "#refresh", expect={"change": True}), op(5, "A", "hover", "#kpi4", note="вот этот KPI вырос", hold=4)] + done(5))

# ------------------------------------------------------------------------------------------ 28 chat app
scenario("chat-app", "Chat: streaming replies append, composer fill, Enter-to-send textarea", "ocean",
         page("Chat", '<div style="display:grid;grid-template-columns:240px 1fr;height:100vh"><aside class="card" style="margin:0;border-radius:0">' + "".join(f'<div class="row" id="ch{i}" style="padding:6px;cursor:pointer">💬 Chat {i}</div>' for i in range(10))
              + '</aside><div style="display:flex;flex-direction:column"><div id="msgs" style="flex:1;overflow:auto;padding:16px"></div><div class="row" style="padding:12px"><textarea id="comp" rows="2" placeholder="Message"></textarea><button class="btn" id="sendmsg">➤</button></div></div></div>', "ocean",
              js="const M=document.getElementById('msgs');function add(t,me){const d=document.createElement('div');d.className='card';d.style.maxWidth='70%';if(me)d.style.marginLeft='auto';d.textContent=t;M.appendChild(d);M.scrollTop=1e9;return d}for(let i=0;i<12;i++)add('Earlier message '+i,i%2);"
                 "document.getElementById('comp').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();window.__sentByEnter=(window.__sentByEnter||0)+1}});"
                 "setInterval(()=>{const d=add('',0);let s='Typing a streamed answer, word by word, like a bot. ';let k=0;const iv=setInterval(()=>{d.textContent+=s.split(' ')[k++]+' ';if(k>10)clearInterval(iv)},120)},7000);"
                 "document.querySelectorAll('[id^=ch]').forEach(c=>c.onclick=()=>{M.innerHTML='';for(let i=0;i<8;i++)add(c.textContent+' message '+i,i%2)});"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#ch3", expect={"change": True}), fill(4, "A", "#comp", "Hi! Line one\nLine two of the message"),
          ("assert", 0.3, "!window.__sentByEnter", "typing a newline never sends (no Enter keydown)"), op(4, "A", "text", "#msgs")] + done(5))

# ------------------------------------------------------------------------------------------ 29 email client
scenario("email-client", "Email client: list → reading pane, reply form", "github",
         page("Mail", '<div style="display:grid;grid-template-columns:200px 360px 1fr;height:100vh"><nav class="card" style="margin:0;border-radius:0"><div>Inbox (42)</div><div>Sent</div><div>Drafts</div></nav>'
              '<div style="overflow:auto;border-right:1px solid #ddd" id="list">' + "".join(f'<div class="row" style="padding:10px;border-bottom:1px solid #eee;cursor:pointer;display:block" id="mail{i}"><b>Recruiter {i}</b><div class="mut">{words(8, i)}</div></div>' for i in range(30))
              + '</div><div style="padding:20px;overflow:auto" id="read"><p class="mut">Select a message</p></div></div>', "github",
              js="document.querySelectorAll('[id^=mail]').forEach(m=>m.onclick=()=>{document.getElementById('read').innerHTML='<h2>'+m.querySelector('b').textContent+'</h2><p>'+'Hello, we would like to invite you. '.repeat(12)+'</p><label class=f><span>Reply</span><textarea id=reply rows=6></textarea></label><button class=btn id=rsend>Send</button>'});"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#mail3", expect={"change": True}), op(3, "A", "text", "#read"),
          fill(35, "A", "#reply", "Thank you! I am available on Tuesday or Wednesday afternoon."), op(4, "A", "click", "#mail17", expect={"change": True})] + done(5))

# ------------------------------------------------------------------------------------------ 30 code editor
code_lines = "".join(f"<div><span class='ln'>{i + 1}</span>{'&nbsp;' * (2 * (i % 4))}const value{i} = compute({i}, options);</div>" for i in range(60))
scenario("code-editor", "Code-editor-like page: monospace contenteditable, gutter, minimap", "slate",
         page("Editor", '<div style="display:grid;grid-template-columns:220px 1fr 120px;height:100vh"><div class="card" style="margin:0;border-radius:0">' + "".join(f'<div id="file{i}" style="cursor:pointer">📄 module{i}.ts</div>' for i in range(14))
              + f'</div><div id="ed" contenteditable="true" spellcheck="false" style="overflow:auto;padding:10px;font:13px/1.6 Consolas,monospace;white-space:pre">{code_lines}</div><div style="background:#0f172a"></div></div>', "slate",
              css=".ln{display:inline-block;width:36px;color:#64748b;user-select:none}"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#file5", expect={"change": False}), op(4, "A", "text", "#ed"),
          fill(8, "A", "#ed", "export function add(a, b) {\n  return a + b;\n}\n")] + done(5))

# ------------------------------------------------------------------------------------------ 31 kanban
scenario("kanban", "Kanban board: cards move between columns (removed + re-added)", "sand",
         page("Kanban", '<div class="wrap" style="max-width:none"><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:14px">' + "".join(
             f'<div class="card" id="col{c}"><h3>{n}</h3>' + "".join(f'<div class="card" id="k{c}{i}" style="margin:8px 0;padding:10px">Task {c}{i}<button class="btn ghost" style="float:right;padding:0 6px" id="mv{c}{i}">→</button></div>' for i in range(4)) + '</div>'
             for c, n in enumerate(["Todo", "Doing", "Review", "Done"])) + '</div></div>', "sand",
              js="document.addEventListener('click',e=>{const b=e.target.closest('[id^=mv]');if(!b)return;const card=b.parentElement;const col=+card.parentElement.id.slice(3);const nx=document.getElementById('col'+Math.min(3,col+1));nx.appendChild(card)});"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#mv01", expect={"change": True}), op(3, "A", "click", "#mv01", expect={"change": True}),
          op(3, "A", "click", "#mv12", expect={"change": True}), op(4, "A", "text", "#col3")] + done(5))

# ------------------------------------------------------------------------------------------ 32 iframe
scenario("iframe-embed", "Same-origin iframe with a form (the frame's own cursor) + a cross-site-like widget", "github",
         {"": page("Embed", '<div class="wrap"><div class="card"><h1>Apply via embedded form</h1>' + words(40) + '</div><iframe id="emb" src="/p/{id}/frame" style="width:100%;height:520px;border:1px solid #ccc;border-radius:8px"></iframe>' + fld("Outside field", "out") + '</div>', "github"),
          "frame": page("Embedded form", '<form class="card" onsubmit="return false" style="margin:10px">' + fld("Name", "if-name") + fld("Email", "if-email", "email") + area("Note", "if-note", 3) + '</form>', "mint")},
         [op(0, "A", "snapshot"), ("fop", 4, "A", "#emb", {"op": "fill", "selector": "#if-name", "value": "Yaroslav"}),
          ("fop", 2, "A", "#emb", {"op": "fill", "selector": "#if-email", "value": "y@example.com"}),
          ("fop", 3, "A", "#emb", {"op": "fill", "selector": "#if-note", "value": "Sent from the embedded form."}),
          fill(4, "A", "#out", "outside")] + done(5))

# ------------------------------------------------------------------------------------------ 33 shadow DOM
scenario("shadow-dom", "Web components: targets inside open shadow roots", "ocean",
         page("Components", '<div class="wrap"><x-card id="xc1"></x-card><x-card id="xc2"></x-card><x-card id="xc3"></x-card></div>', "ocean",
              js="customElements.define('x-card',class extends HTMLElement{connectedCallback(){const r=this.attachShadow({mode:'open'});r.innerHTML='<style>div{background:#fff;border-radius:10px;padding:16px;margin:12px 0;border:1px solid #bde}button{padding:8px 14px;border-radius:8px;border:0;background:#0284c7;color:#fff}input{padding:6px;width:300px}</style><div><b>Component '+this.id+'</b><br><input placeholder=\"name\"> <button>Press</button><p></p></div>';r.querySelector('button').onclick=()=>r.querySelector('p').textContent='pressed '+Date.now()}});"
                 "window.sh=(id,s)=>document.getElementById(id).shadowRoot.querySelector(s);"),
         [op(0, "A", "snapshot"), ("js", 3, "window.__t=1"), op(1, "A", "text", "#xc2"), op(3, "A", "click", "#xc3", expect={"change": False}),
          op(3, "A", "hover", "#xc1", note="компонент 1", hold=2)] + done(5))

# ------------------------------------------------------------------------------------------ 34 virtualised list
scenario("virtual-list", "Virtualised list: rows recycled while scrolling (the element gets new content)", "corp",
         page("Virtual", '<div class="wrap"><div class="card"><input id="vq" placeholder="Jump to row…" style="max-width:220px"><button class="btn" id="vgo" type="button">Go</button></div>'
              '<div id="vp" style="height:520px;overflow:auto;position:relative;border:1px solid #ccc;border-radius:6px;background:var(--card)"><div id="sp" style="height:400000px"></div><div id="rows" style="position:absolute;left:0;right:0;top:0"></div></div></div>', "corp",
              js="const vp=document.getElementById('vp'),rs=document.getElementById('rows');for(let i=0;i<16;i++){const d=document.createElement('div');d.id='vr'+i;d.style.cssText='height:40px;padding:8px 12px;border-bottom:1px solid #eee';rs.appendChild(d)}"
                 "function draw(){const f=Math.floor(vp.scrollTop/40);rs.style.transform='translateY('+f*40+'px)';[...rs.children].forEach((d,i)=>d.textContent='Row '+(f+i)+' — '+((f+i)*7919%1000))}vp.addEventListener('scroll',draw);draw();"
                 "document.getElementById('vgo').onclick=()=>{vp.scrollTop=(+document.getElementById('vq').value||0)*40};"),
         [op(0, "A", "snapshot"), fill(4, "A", "#vq", "5000"), op(2, "A", "click", "#vgo", expect={"change": True}), op(3, "A", "text", "#vr3"),
          js(2, "document.getElementById('vp').scrollTop+=400"), op(3, "A", "text", "#vr5")] + done(5))

# ------------------------------------------------------------------------------------------ 35 RTL
scenario("rtl", "RTL page (Arabic / Hebrew), form on the right, menus mirrored", "mint",
         page("نموذج", '<header class="top"><b>الوظائف</b><nav><a href="#">الرئيسية</a><a href="#">اتصل</a></nav></header><div class="wrap" style="max-width:600px"><form class="card" onsubmit="return false"><h2>قدّم الآن</h2>'
              + fld("الاسم الكامل", "rn") + fld("البريد الإلكتروني", "re", "email") + area("رسالة", "rm", 4) + sel("المدينة", "rc", ["دبي", "عمّان", "القاهرة"]) + '<button class="btn" id="rgo" type="button">التالي</button></form></div>', "mint", lang="ar", dir_="rtl"),
         [op(0, "A", "snapshot"), fill(4, "A", "#rn", "ياروسلاف"), fill(2, "A", "#re", "y@example.com"), fill(3, "A", "#rm", "مرحبا، أنا مهتم بهذه الوظيفة."),
          op(2, "A", "select", "#rc", text="عمّان")] + done(5))

# ------------------------------------------------------------------------------------------ 36 dark page
scenario("dark-dense-ui", "Very dark UI (near-black, low contrast) with small controls", "dark",
         page("Dark", '<div class="wrap" style="background:#050505"><div class="grid3">' + "".join(f'<div class="card" style="background:#0a0a0a;border-color:#1a1a1a"><h3 style="color:#888">Panel {i}</h3><input id="dk{i}" style="background:#000;border-color:#222"><button class="btn" id="dkb{i}" style="background:#111;border-color:#222;color:#777">Apply</button></div>' for i in range(9)) + '</div></div>',
              "dark", css="body{background:#050505}"),
         [op(0, "A", "snapshot"), fill(4, "A", "#dk1", "alpha"), fill(2, "A", "#dk5", "beta"), op(3, "A", "click", "#dkb7", expect={"change": False}), fill(3, "A", "#dk8", "gamma")] + done(5))

# ------------------------------------------------------------------------------------------ 37 very dense page
dense = "".join(f'<tr>{"".join(f"<td><a href=# id=d{r}_{c}>{r}:{c}</a></td>" for c in range(18))}<td><input id=di{r} style="width:60px;padding:1px"></td></tr>' for r in range(160))
scenario("very-dense", "Very dense page: a 160×19 grid of links and inputs (~3000 elements)", "dense",
         page("Dense", f'<table style="font-size:11px">{dense}</table>', "dense", css="td{padding:1px 3px}"),
         [op(0, "A", "snapshot"), fill(5, "A", "#di12", "42"), op(2, "A", "click", "#d14_7", expect={"change": False}), fill(2, "A", "#di90", "7"),
          op(3, "A", "snapshot"), fill(3, "A", "#di155", "99")] + done(5))

# ------------------------------------------------------------------------------------------ 38 mobile 375
scenario("mobile-375", "Mobile viewport 375×667, hamburger menu, bottom nav", "rose",
         page("Mobile", '<header class="top" style="justify-content:space-between"><b>Jobs</b><button class="btn ghost" id="burger">☰</button></header><nav id="mnav" hidden class="card">' + "".join(f'<div id="mn{i}">Menu item {i}</div>' for i in range(6)) + '</nav>'
              '<div class="wrap">' + fld("Search jobs", "mq") + "".join(f'<div class="card"><b>Job {i}</b><p>{words(14, i)}</p><button class="btn" id="mj{i}">Save</button></div>' for i in range(8))
              + '</div><div style="position:fixed;bottom:0;left:0;right:0;display:flex;justify-content:space-around;background:var(--card);padding:10px;border-top:1px solid #ddd"><button class="btn ghost" id="bn1">Home</button><button class="btn ghost" id="bn2">Saved</button></div>', "rose",
              js="document.getElementById('burger').onclick=()=>{const n=document.getElementById('mnav');n.hidden=!n.hidden};document.addEventListener('click',e=>{if(e.target.id&&e.target.id.startsWith('mj'))e.target.textContent='Saved ✓'});"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#burger", expect={"change": True}), op(3, "A", "click", "#burger", expect={"change": True}), fill(3, "A", "#mq", "react"),
          op(3, "A", "click", "#mj5", expect={"change": False}), op(3, "A", "click", "#bn2", expect={"change": False})] + done(5), vp=(375, 667), dsf=2, quick=True)

# ------------------------------------------------------------------------------------------ 39 4K
scenario("huge-4k", "Huge 4K viewport 3840×2160: long flights corner to corner", "github",
         page("4K", '<div style="display:grid;grid-template-columns:repeat(6,1fr);gap:40px;padding:40px">' + "".join(f'<div class="card" style="height:300px"><h2>Tile {i}</h2>' + fld("Value", f"k{i}") + f'<button class="btn" id="kb{i}">Go {i}</button></div>' for i in range(24)) + '</div>', "github"),
         [op(0, "A", "snapshot"), fill(4, "A", "#k0", "top-left"), fill(2, "A", "#k23", "bottom-right"), op(2, "A", "click", "#kb5", expect={"change": False}),
          op(2, "A", "click", "#kb18", expect={"change": False}), fill(3, "A", "#k12", "middle")] + done(5), vp=(3840, 2160))

# ------------------------------------------------------------------------------------------ 40 zoom 150%
scenario("zoom-150", "Browser zoom 150% (devicePixelRatio 1.5, smaller CSS viewport)", "paper",
         page("Zoom", job_form_body(long=False), "paper"),
         [op(0, "A", "snapshot"), fill(4, "A", "#first", "Yaroslav"), fill(2, "A", "#last", "L."), fill(2, "A", "#email", "y@example.com"),
          op(3, "A", "select", "#country", text="Ukraine")] + done(5), vp=(853, 533), dsf=1.5)

# ------------------------------------------------------------------------------------------ 41 off-screen targets
scenario("offscreen-targets", "Ops on elements far off screen (no scroll by the op): edge markers with arrows", "mono",
         page("Offscreen", '<div style="height:2600px;width:2600px;position:relative"><input id="far-down" style="position:absolute;top:2000px;left:300px;width:200px">'
              '<button class="btn" id="far-right" style="position:absolute;top:300px;left:2200px">Right</button><input id="near" style="position:absolute;top:200px;left:200px;width:200px">'
              '<div id="far-text" style="position:absolute;top:1500px;left:1500px;width:300px">Far away text block</div></div>', "mono",
              js="window.scrollTo(0,0)"),
         [op(0, "A", "snapshot"), op(4, "A", "text", "#far-text"), op(3, "A", "text", "#far-right"), fill(3, "A", "#near", "near field"),
          js(2, "window.scrollTo(0,1600)"), op(3, "A", "text", "#near")] + done(5))

# ------------------------------------------------------------------------------------------ 42 scroll containers
scenario("scroll-containers", "Targets inside scroll containers (vertical + horizontal), scrolled out of their box", "corp",
         page("Containers", '<div class="wrap"><div class="grid2"><div class="card"><h3>Vertical box</h3><div id="vbox" style="height:240px;overflow:auto;border:1px solid #ccc">'
              + "".join(f'<div style="padding:10px" id="vi{i}">Item {i} <input id="vin{i}" style="width:120px"></div>' for i in range(40))
              + '</div></div><div class="card"><h3>Horizontal strip</h3><div id="hbox" style="overflow-x:auto;white-space:nowrap;border:1px solid #ccc;padding:10px">'
              + "".join(f'<button class="btn" id="hb{i}">Chip {i}</button>' for i in range(30)) + '</div></div></div>' + words(200) + '</div>', "corp"),
         [op(0, "A", "snapshot"), op(4, "A", "text", "#vi30"), op(3, "A", "scroll", "#vi30"), fill(3, "A", "#vin31", "inside box"),
          op(3, "A", "text", "#hb25"), op(3, "A", "click", "#hb27", expect={"change": False})] + done(5),
         note="a target scrolled out of its box must not be framed over the neighbouring content")

# ------------------------------------------------------------------------------------------ 43 moving target
scenario("moving-target", "Targets that move right after the op (layout shift, animated slide, accordion pushing)", "sand",
         page("Moving", '<div class="wrap"><div id="banner" style="height:0;overflow:hidden;transition:height .6s;background:var(--acc)"></div><div class="card">' + fld("Field A", "ma") + fld("Field B", "mb")
              + '<button class="btn" id="mshow" type="button">Show promo</button></div><div class="card"><div id="slider" style="width:140px;padding:12px;background:var(--acc);color:#fff;border-radius:8px">Sliding box</div></div></div>', "sand",
              js="document.getElementById('mshow').onclick=()=>{document.getElementById('banner').style.height='160px'};let x=0;setInterval(()=>{x=(x+3)%600;document.getElementById('slider').style.transform='translateX('+x+'px)'},16);"),
         [op(0, "A", "snapshot"), fill(4, "A", "#ma", "first"), op(2, "A", "click", "#mshow", expect={"change": True}), fill(1.2, "A", "#mb", "after the shift"),
          op(3, "A", "hover", "#slider", note="коробка уезжает", hold=3), op(4, "A", "text", "#slider")] + done(5))

# ------------------------------------------------------------------------------------------ 44 removed target
scenario("removed-target", "Elements removed / replaced right after the op (re-render)", "rose",
         page("Removed", '<div class="wrap"><div class="card" id="box">' + "".join(f'<div class="row" id="it{i}">Item {i} <button class="btn ghost" id="del{i}">Delete</button></div>' for i in range(8)) + '</div>' + fld("Rename", "rn2") + '</div>', "rose",
              js="document.addEventListener('click',e=>{if(e.target.id.startsWith('del')){const r=e.target.parentElement;setTimeout(()=>r.remove(),80)}});document.getElementById('rn2').addEventListener('change',e=>{const n=e.target.cloneNode();n.value=e.target.value;e.target.replaceWith(n)});"),
         [op(0, "A", "snapshot"), op(4, "A", "click", "#del2"), op(2, "A", "click", "#del5"), fill(3, "A", "#rn2", "renamed"),
          op(3, "A", "click", "#del0")] + done(5))

# ------------------------------------------------------------------------------------------ 45 navigation mid-sequence
nav_page = lambda n, th: page(f"Page {n}", f'<div class="wrap"><div class="card"><h1>Step page {n}</h1>' + fld("Field", f"pf{n}") + f'<a class="btn" id="lnk{n}" href="/p/{{id}}/p{n + 1}?sc={{id}}">Next page</a></div></div>', th)
scenario("navigation", "Navigation mid-sequence: navigate op and link clicks to new pages (cursor restored)", "ocean",
         {"": nav_page(1, "ocean"), "p2": nav_page(2, "mint"), "p3": nav_page(3, "sand")},
         [op(0, "A", "snapshot"), fill(4, "A", "#pf1", "page one"), op(3, "A", "navigate", url="/p/{id}/p2?sc={id}"), ("wait_load", 0),
          op(3, "A", "snapshot"), fill(3, "A", "#pf2", "page two"), op(3, "A", "click", "#lnk2"), ("wait_load", 0), op(3, "A", "snapshot"), fill(2, "A", "#pf3", "three")] + done(5))

# ------------------------------------------------------------------------------------------ 46 reload restore
scenario("reload-restore", "The user reloads the page mid-sequence: the cursor comes back as the particle", "github",
         page("Reload", '<div class="wrap"><div class="card">' + fld("Name", "rr1") + fld("City", "rr2") + '</div></div>', "github"),
         [op(0, "A", "snapshot"), fill(4, "A", "#rr1", "before"), ("reload", 2), ("wait_load", 0), op(6, "A", "snapshot"), fill(3, "A", "#rr2", "after")] + done(5))

# ------------------------------------------------------------------------------------------ 47-52 several agents, bursts, rapid fire
two_body = ('<div class="wrap"><div class="grid2"><form class="card" onsubmit="return false"><h2>Applicant</h2>' + fld("Name", "n1") + fld("Email", "e1", "email") + fld("Phone", "p1", "tel") + area("Summary", "s1", 3)
            + '</form><form class="card" onsubmit="return false"><h2>Reference</h2>' + fld("Name", "n2") + fld("Email", "e2", "email") + fld("Company", "c2") + area("Note", "s2", 3) + '</form></div></div>')
scenario("two-agents", "Two agents on one page, interleaved ops and overlapping idle particles", "corp",
         page("Two agents", two_body, "corp"),
         [op(0, "A", "snapshot"), op(1.2, "B", "snapshot"), fill(3, "A", "#n1", "Yaroslav"), fill(1.0, "B", "#n2", "Anna Kowalska"),
          fill(2, "A", "#e1", "y@example.com"), fill(0.8, "B", "#e2", "anna@example.com"), fill(2, "B", "#c2", "Acme"), fill(4, "A", "#p1", "+48 600 000 000"),
          fill(3, "A", "#s1", "Frontend engineer."), fill(1, "B", "#s2", "Worked together 3 years.")] + done(5, "A", "B"), quick=True)

three_body = ('<div class="wrap" style="max-width:700px"><form class="card" onsubmit="return false"><h2>One shared form</h2>' + "".join(fld(f"Field {i}", f"tf{i}") for i in range(9)) + '</form></div>')
scenario("three-agents-form", "Three agents on one form (adjacent fields, tags must not collide)", "mint",
         page("Three agents", three_body, "mint"),
         [op(0, "A", "snapshot"), op(0.5, "B", "snapshot"), op(0.5, "C", "snapshot"),
          fill(3, "A", "#tf0", "alpha"), fill(0.3, "B", "#tf1", "beta"), fill(0.3, "C", "#tf2", "gamma"),
          fill(2, "A", "#tf3", "delta"), fill(0.3, "B", "#tf4", "epsilon"), fill(0.3, "C", "#tf5", "zeta"),
          fill(3, "C", "#tf6", "eta"), fill(0.3, "A", "#tf7", "theta"), fill(0.3, "B", "#tf8", "iota"),
          ("realclick", 0.5, "#tf8"), ("tip", 9, "B"), ("tip", 0.3, "C")] + done(2, "A", "B", "C"))

scenario("burst-1x3", "One agent, three parallel ops (a burst: fill × 3 arriving together)", "github",
         page("Burst", job_form_body(long=False), "github"),
         [op(0, "A", "snapshot"), fill(4, "A", "#first", "Yaroslav"), fill(0.02, "A", "#last", "Lukianets"), fill(0.02, "A", "#email", "y@example.com"),
          op(5, "A", "text", "#country"), op(0.02, "A", "hover", "#phone", note="и телефон", hold=2), op(0.02, "A", "text", "#linkedin")] + done(6))

scenario("burst-2x2", "Two agents, two parallel ops each, interleaved", "dark",
         page("Burst 2x2", two_body, "dark"),
         [op(0, "A", "snapshot"), op(0.3, "B", "snapshot"), fill(3, "A", "#n1", "Yaroslav"), fill(0.02, "A", "#e1", "y@example.com"),
          fill(0.1, "B", "#n2", "Anna"), fill(0.02, "B", "#e2", "anna@example.com"), fill(4, "B", "#c2", "Acme"), fill(0.02, "B", "#s2", "Ref."),
          fill(0.3, "A", "#p1", "+48 600"), fill(0.02, "A", "#s1", "Engineer.")] + done(5, "A", "B"))

rapid = [op(0, "A", "snapshot")] + [op(0.1, "A", "text", f"#rf{i % 40}") for i in range(60)] + [op(0.1, "A", "scroll", f"#rf{(i * 7) % 40}") for i in range(20)]
scenario("rapid-fire", "Rapid fire: 10 ops / s for 8 s (retargeting mid-flight, no leaks)", "neon",
         page("Rapid", '<div class="wrap"><div class="grid3">' + "".join(f'<div class="card" id="rf{i}"><b>Cell {i}</b> {words(6, i)}</div>' for i in range(40)) + '</div></div>', "neon"),
         rapid + done(5), quick=True)

scenario("reduced-motion", "prefers-reduced-motion: reduce (fades only, no flights) + «подсветка» switched off midway", "paper",
         page("Reduced", job_form_body(long=False), "paper"),
         [op(0, "A", "snapshot"), fill(4, "A", "#first", "Yaroslav"), fill(2, "A", "#email", "y@example.com"), op(3, "A", "select", "#country", text="Germany"),
          js(2, "lab.setGlow(false)"), fill(2, "A", "#phone", "+48 1"), op(2, "A", "text", "#linkedin"),
          ("assert", 1.0, "!lab.C.host || !lab.C.root.querySelector('.c')", "«подсветка» off: nothing drawn")] + done(3), reduced=True)


# ------------------------------------------------------------------------------------------ 53-55 the user's events into the agent
feed_body = job_form_body(long=False) + '<div class="wrap"><button class="btn" id="ub1" type="button">Сохранить черновик</button> <button class="btn ghost" id="ub2" type="button">Предпросмотр</button></div>'
LOG = "lab.C.acFeedLog"
scenario("feed-click", "The user clicks while the agent thinks: a white particle flies into the agent's dot, which pulses", "github",
         page("Feed", feed_body, "github"),
         [("feedcfg", 0, {"to": ["A"], "on": True}), op(0, "A", "snapshot"), fill(3, "A", "#first", "Yaroslav"), op(2, "A", "click", "#ub2"),
          ("uclicks", 2.5, "#ub1", 1, 1.2), ("assert", 0.1, f"{LOG}.length === 1 && !{LOG}[0].ghost", "one click: one particle into A"),
          ("assert", 0.1, f"(() => {{ const c = lab.C.acCursors.get('{AGENTS['A']['id']}'), f = {LOG}[0]; return c && c.pos && Math.hypot(c.pos.x - f.to.x, c.pos.y - f.to.y) < 40 }})()", "it ends at A's dot"),
          ("uclicks", 6, "#ub2", 1, 1.2), ("assert", 0.1, f"{LOG}.length === 2 && !lab.C.root.querySelector('.uf')", "docked A gets it too; no particle left over"),
          ("realclick", 0.3, "#ub1")] + done(2))
scenario("feed-burst", "A burst of user clicks (8 in ~1.2 s) coalesces into one or two particles", "corp",
         page("Feed burst", feed_body, "corp"),
         [("feedcfg", 0, {"to": ["A"], "on": True}), op(0, "A", "snapshot"), fill(3, "A", "#email", "y@example.com"),
          ("uclicks", 2.5, "#ub1", 8, 0.15), ("assert", 0.8, f"{LOG}.length >= 1 && {LOG}.length <= 2", "8 clicks: at most 2 particles")] + done(3))
scenario("feed-off", "«События в консоль» off / nobody watching: nothing flies; a watcher without a cursor: a ghost in the dock", "dark",
         page("Feed off", feed_body, "dark"),
         [("feedcfg", 0, {"to": ["A"], "on": False}), op(0, "A", "snapshot"), fill(3, "A", "#first", "Yaroslav"),
          ("uclicks", 2.5, "#ub1", 2, 1.0), ("assert", 0.2, f"{LOG}.length === 0", "switch off: nothing flies"),
          ("feedcfg", 0, {"to": [], "on": True}), ("uclicks", 0.2, "#ub2", 1, 1.0), ("assert", 0.2, f"{LOG}.length === 0", "nobody watching: nothing flies"),
          ("feedcfg", 0, {"to": ["B"], "on": True}), ("uclicks", 0.2, "#ub1", 1, 1.2), ("assert", 0.2, f"{LOG}.length === 1 && {LOG}[0].ghost", "B has no cursor: a ghost in the dock")] + done(2))


def build_pages(s):
    """{name: html} with {id} filled in."""
    return {k: v.replace("{id}", str(s["id"])) for k, v in s["pages"].items()}


if __name__ == "__main__":
    import sys
    sys.stdout.reconfigure(encoding="utf-8")
    for s in SCENARIOS:
        t = sum(st[1] for st in s["steps"])
        print(f'{s["id"]:2} {s["slug"]:24} {len(s["steps"]):3} steps {t:6.1f} s  {s["title"]}')
    print(len(SCENARIOS), "scenarios")
