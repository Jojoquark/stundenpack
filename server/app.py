"""Stundenpack-Server.

Meldet sich mit deinen Schulmanager-Zugangsdaten in einem unsichtbaren Chrome
an und holt Stundenplan, Klausuren und Hausaufgaben über dieselbe
JSON-Schnittstelle (/api/calls), die auch die Schulmanager-Webseite nutzt.
Idee nach https://github.com/SchmueI/Schulmanager-API.

Das Passwort wird nie gespeichert. Pro Konto hält ein Browser-Profil die
Sitzung (Cookies) im Ordner SM_DATA.
"""
import datetime as dt
import hashlib
import json
import os
import re
import secrets
import shutil
import threading
import time

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.abspath(os.environ.get("SM_DATA", os.path.join(HERE, "data")))
TTL = int(os.environ.get("SM_CACHE_SECONDS", "600"))  # Schulmanager schonen
IDLE = int(os.environ.get("SM_IDLE_SECONDS", "1200"))
ORIGINS = [o.strip() for o in os.environ.get(
    "ALLOWED_ORIGINS",
    "https://jojoquark.github.io,http://localhost:5173,http://127.0.0.1:5173",
).split(",") if o.strip()]
BASE = "https://login.schulmanager-online.de/"
LOGIN_URL = BASE + "#/login"

os.makedirs(DATA, exist_ok=True)


# ---------------------------------------------------------------- browser
def make_driver(profile):
    o = Options()
    o.add_argument("--headless=new")
    o.add_argument("--window-size=1400,1000")
    o.add_argument("--no-sandbox")
    o.add_argument("--disable-dev-shm-usage")
    o.add_argument(f"--user-data-dir={os.path.join(DATA, 'profiles', profile)}")
    o.add_experimental_option("prefs", {"profile.managed_default_content_settings.images": 2})
    o.set_capability("goog:loggingPrefs", {"performance": "ALL"})
    if os.environ.get("CHROME_BIN"):
        o.binary_location = os.environ["CHROME_BIN"]
    return webdriver.Chrome(options=o)


def quit_driver(d):
    try:
        d.quit()
    except Exception:
        pass


def _logged_in(d):
    url = d.current_url or ""
    return ("#/login" not in url and url.startswith(BASE)) or bool(d.find_elements(By.TAG_NAME, "widgets-container"))


ERR_SEL = ".alert-danger, .alert-warning, .text-danger, .invalid-feedback, .toast-error, [role=alert]"


def password_login(d, email, password):
    """Gibt (ok, grund) zurück. grund ist die Fehlermeldung von Schulmanager."""
    d.get(LOGIN_URL)
    WebDriverWait(d, 20).until(EC.presence_of_element_located((By.ID, "emailOrUsername")))
    time.sleep(0.5)
    u, p = d.find_element(By.ID, "emailOrUsername"), d.find_element(By.ID, "password")
    u.clear(); u.send_keys(email)
    p.clear(); p.send_keys(password)
    btn = [b for b in d.find_elements(By.CSS_SELECTOR, "button[type=submit]") if b.is_displayed() and "Einloggen" in (b.text or "")]
    (btn[0].click() if btn else p.submit())
    end = time.time() + 25
    while time.time() < end:
        time.sleep(0.5)
        if _logged_in(d):
            return True, ""
        errs = [e.text.strip() for e in d.find_elements(By.CSS_SELECTOR, ERR_SEL) if e.is_displayed() and e.text.strip()]
        if errs:
            return False, errs[0][:200]
    return False, "Keine Antwort nach dem Einloggen"


def cookie_login(d):
    """Bestehende Sitzung aus dem Profil nutzen. Kein Passwort nötig."""
    d.get(LOGIN_URL)
    try:
        WebDriverWait(d, 12).until(EC.presence_of_element_located((By.TAG_NAME, "widgets-container")))
        return True
    except Exception:
        return False


def capture(d):
    """bundleVersion und Schüler-Objekt aus den Anfragen der Stundenplan-Seite lesen."""
    d.get_log("performance")
    d.execute_script("location.hash = '#/dashboard'")
    time.sleep(1)
    d.execute_script("location.hash = '#/modules/schedules/view//'")
    bv = student = None
    end = time.time() + 20
    while time.time() < end and not (bv and student):
        time.sleep(0.5)
        for e in d.get_log("performance"):
            m = json.loads(e["message"])["message"]
            if m.get("method") != "Network.requestWillBeSent":
                continue
            req = m["params"]["request"]
            if not req["url"].endswith("/api/calls"):
                continue
            try:
                body = json.loads(req.get("postData") or "{}")
            except Exception:
                continue
            bv = body.get("bundleVersion") or bv
            for r in body.get("requests", []):
                if r.get("endpointName") == "get-actual-lessons":
                    student = (r.get("parameters") or {}).get("student") or student
    if not bv or not student:
        raise HTTPException(502, "Stundenplan-Modul nicht gefunden")
    return bv, student


CALL_JS = """
const [bv, requests, done] = arguments;
fetch('/api/calls', {method: 'POST', headers: {'Content-Type': 'application/json',
  'Authorization': 'Bearer ' + (localStorage.getItem('jwt') || '')},
  body: JSON.stringify({bundleVersion: bv, requests})})
 .then(r => r.text().then(t => done({status: r.status, body: t})))
 .catch(e => done({status: 0, body: String(e)}));
"""


def call(d, bv, requests):
    d.set_script_timeout(30)
    r = d.execute_async_script(CALL_JS, bv, requests)
    if r["status"] == 401:
        raise HTTPException(401, "Sitzung abgelaufen, bitte neu anmelden")
    if r["status"] != 200:
        raise RuntimeError(f"api {r['status']}")
    return [x.get("data") if x.get("status") == 200 else None for x in json.loads(r["body"]).get("results", [])]


# ---------------------------------------------------------------- sessions
LOCK = threading.Lock()
SLOTS = {}  # profile -> {"driver", "lock", "last", "cache", "bv", "student"}
TOKENS_FILE = os.path.join(DATA, "tokens.json")


def _h(token):
    return hashlib.sha256(token.encode()).hexdigest()


def _load_tokens():
    try:
        with open(TOKENS_FILE) as f:
            return json.load(f)
    except Exception:
        return {}


TOKENS = _load_tokens()  # sha256(token) -> {"profile", "email"}


def _save_tokens():
    tmp = TOKENS_FILE + ".tmp"
    with open(tmp, "w") as f:
        json.dump(TOKENS, f)
    os.replace(tmp, TOKENS_FILE)


def slot(profile):
    with LOCK:
        s = SLOTS.get(profile)
        if not s:
            s = SLOTS[profile] = {"driver": None, "lock": threading.Lock(), "last": time.time(), "cache": {}, "bv": None, "student": None}
        return s


def drop_driver(s):
    if s["driver"]:
        quit_driver(s["driver"])
    s["driver"] = s["bv"] = s["student"] = None


def auth(header):
    token = (header or "").removeprefix("Bearer ").strip()
    info = TOKENS.get(_h(token)) if token else None
    if not info:
        raise HTTPException(401, "Nicht angemeldet")
    return token, info


def reaper():
    while True:
        time.sleep(60)
        for s in list(SLOTS.values()):
            if s["driver"] and time.time() - s["last"] > IDLE and s["lock"].acquire(blocking=False):
                try:
                    drop_driver(s)
                finally:
                    s["lock"].release()


threading.Thread(target=reaper, daemon=True).start()


# ---------------------------------------------------------------- parsing
EVA_RE = re.compile(r"eigenverantwortlich|\bEVA\b|aufgaben|selbst(st[äa]ndig|lern)|stillarbeit", re.I)
OFF_RE = re.compile(r"entf[äa]llt|entfall|f[äa]llt aus|ausfall|unterrichtsfrei", re.I)
RANK = {"normal": 0, "raum": 1, "vertretung": 2, "eva": 3, "entfall": 4}


def _teachers(x):
    return ", ".join(t.get("abbreviation") or t.get("lastname") or "" for t in (x.get("teachers") or [])).strip(", ")


def _room(x):
    return (x.get("room") or {}).get("name") or ""


def _subj(x):
    s = x.get("subject") or {}
    return s.get("abbreviation") or x.get("subjectLabel") or "", s.get("name") or x.get("subjectLabel") or ""


def _hour(ch):
    m = re.match(r"\d+", str((ch or {}).get("number") or ""))
    return int(m.group()) if m else None


def lesson(x):
    a = x.get("actualLesson") or {}
    o = (x.get("originalLessons") or [{}])[0] or {}
    k, n = _subj(a) if a else _subj(o)
    if not k:
        k, n = _subj(o)
    t, r = _teachers(a) if a else _teachers(o), _room(a) if a else _room(o)
    comment = " ".join(str(c) for c in (x.get("comment"), a.get("comment")) if c).strip()
    kind = str(x.get("type") or "")
    L = {"k": (k or "?")[:8], "n": n or k or "Stunde", "t": t, "r": r, "type": "normal"}
    if "cancel" in kind.lower() or not a or OFF_RE.search(comment):
        L["type"] = "entfall"
    elif EVA_RE.search(comment):
        L["type"], L["note"] = "eva", comment[:60]
    elif kind != "regularLesson" or x.get("isSubstitution"):
        os_, _ = _subj(o)
        ot, orr = _teachers(o), _room(o)
        if (os_ and os_ != k) or (ot and ot != t):
            L["type"] = "vertretung"
            L["note"] = f"statt {ot}" if ot and ot != t else f"statt {os_}"
            L["ot"] = ot
        elif orr and orr != r:
            L["type"], L["or"] = "raum", orr
        else:
            L["type"] = "vertretung"
            if comment:
                L["note"] = comment[:60]
    return L


def build_week(start, lessons, hours):
    times = {}
    for h in hours or []:
        num = _hour(h)
        if num:
            times[num] = ((h.get("from") or "")[:5], (h.get("until") or "")[:5])
    d0 = dt.date.fromisoformat(start)
    days = [dict() for _ in range(5)]
    for x in lessons or []:
        try:
            wd = (dt.date.fromisoformat(x["date"]) - d0).days
            h = _hour(x.get("classHour"))
        except Exception:
            continue
        if not (0 <= wd < 5) or not h:
            continue
        L = lesson(x)
        L["h"] = h
        if h in times:
            L["ts"], L["te"] = times[h]
        old = days[wd].get(h)
        if not old or RANK[L["type"]] > RANK[old["type"]]:
            days[wd][h] = L
    return [[day[h] for h in sorted(day)] for day in days]


def _date(v):
    try:
        return dt.date.fromisoformat(str(v)[:10]).isoformat()
    except Exception:
        return None


def build_exams(raw):
    out = []
    for e in raw or []:
        if not isinstance(e, dict):
            continue
        date = _date(e.get("date") or e.get("start") or e.get("day"))
        subj = e.get("subject") or (e.get("course") or {}).get("subject") or {}
        name = (subj.get("name") if isinstance(subj, dict) else subj) or e.get("subjectLabel") or e.get("summary") or "Klausur"
        typ = e.get("type")
        topic = e.get("comment") or e.get("topic") or (typ.get("name") if isinstance(typ, dict) else None)
        if date:
            out.append({"date": date, "n": str(name)[:40], "time": "", "t": str(topic or "Klausur")[:60]})
    return out


def build_homework(raw):
    today = dt.date.today().isoformat()
    out = []
    for h in raw or []:
        date = _date(h.get("date"))
        if not date or date < today:
            continue
        subj = h.get("subject")
        subj = (subj.get("name") or subj.get("abbreviation")) if isinstance(subj, dict) else subj
        text = " ".join(str(h.get("homework") or "").split())
        if text:
            out.append({"due": date, "n": str(subj or "Fach")[:40], "t": text[:200]})
    return out


def fetch_week(s, start):
    d = s["driver"]
    if not s["bv"]:
        s["bv"], s["student"] = capture(d)
    d0 = dt.date.fromisoformat(start)
    today = dt.date.today()
    reqs = [
        {"moduleName": "schedules", "endpointName": "get-actual-lessons",
         "parameters": {"student": s["student"], "start": start, "end": (d0 + dt.timedelta(days=6)).isoformat()}},
        {"moduleName": "schedules", "endpointName": "get-class-hours"},
        {"moduleName": "exams", "endpointName": "get-exams",
         "parameters": {"student": s["student"], "start": today.isoformat(), "end": (today + dt.timedelta(days=60)).isoformat()}},
        {"moduleName": "classbook", "endpointName": "get-homework", "parameters": {"student": s["student"]}},
    ]
    try:
        res = call(d, s["bv"], reqs)
    except RuntimeError:
        s["bv"], s["student"] = capture(d)  # Seite wurde aktualisiert: neue bundleVersion
        res = call(d, s["bv"], reqs)
    res += [None] * (4 - len(res))
    if res[0] is None:
        raise HTTPException(502, "Stundenplan nicht geladen")
    return {"wk": start, "days": build_week(start, res[0], res[1]), "exams": build_exams(res[2]),
            "homework": build_homework(res[3]), "stats": None,
            "fetched": dt.datetime.now().isoformat(timespec="seconds")}


# ---------------------------------------------------------------- api
app = FastAPI(title="Stundenpack-Server")
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST"],
                   allow_headers=["Authorization", "Content-Type"])


@app.middleware("http")
async def private_network(request, call_next):
    """Chrome fragt vor Aufrufen von einer https-Seite an localhost extra nach."""
    resp = await call_next(request)
    if request.headers.get("access-control-request-private-network"):
        resp.headers["Access-Control-Allow-Private-Network"] = "true"
    return resp


class LoginBody(BaseModel):
    email: str
    password: str


@app.get("/api/health")
def health():
    return {"ok": True}


@app.post("/api/login")
def api_login(b: LoginBody):
    email = b.email.strip()
    if not email or not b.password:
        raise HTTPException(400, "E-Mail und Passwort angeben")
    profile = hashlib.sha256(email.lower().encode()).hexdigest()[:20]
    s = slot(profile)
    with s["lock"]:
        drop_driver(s)
        # Immer frisch anmelden, damit das Passwort wirklich geprüft wird.
        shutil.rmtree(os.path.join(DATA, "profiles", profile), ignore_errors=True)
        d = make_driver(profile)
        try:
            ok, why = password_login(d, email, b.password)
        except Exception:
            quit_driver(d)
            raise HTTPException(502, "Schulmanager nicht erreichbar")
        if not ok:
            quit_driver(d)
            raise HTTPException(401, f"Schulmanager sagt: {why}" if why else "Anmeldung fehlgeschlagen")
        s["driver"], s["last"], s["cache"] = d, time.time(), {}
    token = secrets.token_urlsafe(32)
    with LOCK:
        TOKENS[_h(token)] = {"profile": profile, "email": email}
        _save_tokens()
    return {"token": token, "email": email}


@app.get("/api/week")
def api_week(start: str, authorization: str = Header("")):
    _, info = auth(authorization)
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", start):
        raise HTTPException(400, "start=YYYY-MM-DD")
    s = slot(info["profile"])
    with s["lock"]:
        s["last"] = time.time()
        hit = s["cache"].get(start)
        if hit and time.time() - hit[0] < TTL:
            return hit[1]
        if not s["driver"]:
            s["driver"] = make_driver(info["profile"])
            if not cookie_login(s["driver"]):
                drop_driver(s)
                raise HTTPException(401, "Sitzung abgelaufen, bitte neu anmelden")
        try:
            data = fetch_week(s, start)
        except HTTPException as e:
            if e.status_code == 401:
                drop_driver(s)
            raise
        except Exception:
            drop_driver(s)
            raise HTTPException(502, "Schulmanager-Abruf fehlgeschlagen")
        s["cache"][start] = (time.time(), data)
        return data


@app.post("/api/logout")
def api_logout(authorization: str = Header("")):
    token, info = auth(authorization)
    with LOCK:
        TOKENS.pop(_h(token), None)
        _save_tokens()
        still_used = any(v["profile"] == info["profile"] for v in TOKENS.values())
    if not still_used:
        s = slot(info["profile"])
        with s["lock"]:
            drop_driver(s)
            s["cache"] = {}
            shutil.rmtree(os.path.join(DATA, "profiles", info["profile"]), ignore_errors=True)
    return {"ok": True}
