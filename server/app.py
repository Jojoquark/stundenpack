"""Stundenpack-Server.

Meldet sich mit deinen Schulmanager-Zugangsdaten über die Login-Schnittstelle
von Schulmanager an (Notlösung: unsichtbares Chrome) und holt danach Stundenplan,
Klausuren und Hausaufgaben direkt über dieselbe JSON-Schnittstelle (/api/calls),
die auch die Schulmanager-Webseite nutzt. Idee nach https://github.com/SchmueI/Schulmanager-API.

Das Passwort wird nie gespeichert. Die App bekommt einen verschlüsselten Token
mit dem Schulmanager-Schlüssel. Dadurch übersteht die Anmeldung einen Neustart
des Servers (z. B. wenn der kostenlose Render-Tarif einschläft), solange
SM_SECRET gleich bleibt und Schulmanager den Schlüssel noch annimmt.
"""
import base64
import datetime as dt
import hashlib
import json
import os
import re
import secrets
import shutil
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from cryptography.fernet import Fernet, InvalidToken
from fastapi import FastAPI, Header, HTTPException, Response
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
REFRESH = int(os.environ.get("SM_REFRESH_SECONDS", "1200"))  # Schlüssel frisch halten
KEEP = int(os.environ.get("SM_KEEP_SECONDS", str(14 * 86400)))  # so lange ohne Abruf frisch halten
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



# ---------------------------------------------------------------- schulmanager ohne browser
# Schulmanager verlangt eine bundleVersion, prüft ihren Wert laut anderen Open-Source-Clients aber nicht.
BV_DEFAULT = os.environ.get("SM_BUNDLE_VERSION", "3505280ee7")
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"


def sm_post(s, path, body):
    """POST an Schulmanager mit dem Schlüssel der Sitzung. Übernimmt einen erneuerten Schlüssel."""
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode(), method="POST", headers={
        "Content-Type": "application/json", "Accept": "application/json",
        "Authorization": "Bearer " + s["jwt"], "User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            new, text = r.headers.get("x-new-bearer-token"), r.read()
    except urllib.error.HTTPError as e:
        if e.code == 401:
            raise HTTPException(401, "Sitzung abgelaufen, bitte neu anmelden")
        raise RuntimeError(f"api {e.code}")
    except (urllib.error.URLError, TimeoutError):
        raise HTTPException(502, "Schulmanager nicht erreichbar")
    if new and new != s["jwt"]:
        s["jwt"] = new
    return json.loads(text or b"null")


def call(s, requests):
    r = sm_post(s, "api/calls", {"bundleVersion": s["bv"], "requests": requests})
    return [x.get("data") if x.get("status") == 200 else None for x in (r or {}).get("results", [])]


def api_login_direct(email, password):
    """Login über die Login-Schnittstelle von Schulmanager, ohne Chrome.

    Gibt die Sitzungsdaten zurück, None wenn es so nicht geht (dann Chrome als Notlösung),
    oder wirft 401 bei falschen Zugangsdaten.
    """
    req = urllib.request.Request(BASE + "api/login", method="POST", data=json.dumps({
        "emailOrUsername": email, "password": password, "mobileApp": False, "institutionId": None}).encode(),
        headers={"Content-Type": "application/json", "Accept": "application/json", "User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            res = json.loads(r.read() or b"null") or {}
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            raise HTTPException(401, "Schulmanager sagt: E-Mail/Benutzername oder Passwort falsch")
        print("Direkter Login: HTTP", e.code)
        return None
    except Exception as e:
        print("Direkter Login fehlgeschlagen:", e)
        return None
    user = res.get("user") or {}
    student = user.get("associatedStudent") or ((user.get("associatedParents") or [{}])[0] or {}).get("student")
    if not res.get("jwt") or not (student or {}).get("id"):
        print("Direkter Login: keine Sitzung in der Antwort", sorted(res))
        return None
    return {"jwt": res["jwt"], "bv": BV_DEFAULT, "student": student, "email": email}


def _get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.read().decode("utf-8", "replace")


def discover_bv():
    """bundleVersion aus den Skripten der Schulmanager-Seite lesen (falls die Seite aktualisiert wurde)."""
    html = _get(BASE)
    queue = [urllib.parse.urljoin(BASE, m) for m in re.findall(r'(?:src|href)=["\']([^"\']+\.js)["\']', html)]
    seen = set()
    while queue and len(seen) < 40:
        url = queue.pop(0)
        if url in seen or not url.startswith(BASE):
            continue
        seen.add(url)
        try:
            text = _get(url)
        except Exception:
            continue
        m = re.search(r"bundleVersion\s*:\s*([A-Za-z_$][\w$]*)", text)
        if m:
            a = re.search(r"(?:(?:var|let|const)\s+|=>\s*\{|;)\s*" + re.escape(m.group(1))
                          + r"\s*=\s*[\"']([A-Za-z0-9_-]{6,})[\"']", text)
            if a:
                return a.group(1)
        for i in re.findall(r"\bfrom\s*[\"']([^\"']+\.js)[\"']", text) + \
                re.findall(r"\bimport\s*\(\s*[\"']([^\"']+\.js)[\"']\s*\)", text):
            if i.startswith((".", "/")):
                queue.append(urllib.parse.urljoin(url, i))
    raise RuntimeError("bundleVersion nicht gefunden")


# ---------------------------------------------------------------- sessions
def _fernet():
    sec = os.environ.get("SM_SECRET", "").strip()
    if not sec:
        path = os.path.join(DATA, "secret.key")
        try:
            with open(path) as f:
                sec = f.read().strip()
        except FileNotFoundError:
            sec = secrets.token_urlsafe(32)
            with open(path, "w") as f:
                f.write(sec)
        print("Hinweis: SM_SECRET ist nicht gesetzt. Nach einem Neustart ohne", path, "muss man sich neu anmelden.")
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(sec.encode()).digest()))


FERNET = _fernet()
LOCK = threading.Lock()
SESS = {}  # profile -> {"jwt", "bv", "student", "email", "lock", "last", "cache"}
FIELDS = ("jwt", "bv", "student", "email")


def profile_of(email):
    return hashlib.sha256(email.lower().encode()).hexdigest()[:20]


def seal(s):
    return FERNET.encrypt(json.dumps({k: s[k] for k in FIELDS}).encode()).decode()


def session(data):
    """Sitzung im Speicher holen oder aus dem Token wiederherstellen (nach einem Neustart)."""
    p = profile_of(data["email"])
    with LOCK:
        s = SESS.get(p)
        if not s:
            s = SESS[p] = {**{k: data[k] for k in FIELDS}, "lock": threading.Lock(), "last": time.time(), "cache": {}}
        return s


def auth(header):
    token = (header or "").removeprefix("Bearer ").strip()
    try:
        data = json.loads(FERNET.decrypt(token.encode()))
        assert all(k in data for k in FIELDS)
    except (InvalidToken, ValueError, AssertionError):
        raise HTTPException(401, "Nicht angemeldet")
    return data, session(data)


def refresher():
    """Schlüssel regelmäßig erneuern lassen, damit die Anmeldung nicht abläuft, solange der Server wach ist."""
    while True:
        time.sleep(REFRESH)
        for p, s in list(SESS.items()):
            if time.time() - s["last"] > KEEP:
                with LOCK:
                    SESS.pop(p, None)
                continue
            with s["lock"]:
                try:
                    sm_post(s, "api/login-status", {})
                except HTTPException as e:
                    if e.status_code == 401:
                        with LOCK:
                            SESS.pop(p, None)
                except Exception:
                    pass


threading.Thread(target=refresher, daemon=True).start()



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
    t, r = t or _teachers(o), r or _room(o)  # EVA & Co. haben oft keinen eigenen Lehrer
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
    return [[day[h] for h in sorted(day)] for day in days], {str(k): list(v) for k, v in times.items()}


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


def _school_day_after(d):
    d += dt.timedelta(days=1)
    while d.weekday() >= 5:
        d += dt.timedelta(days=1)
    return d


def build_homework(raw, start, days):
    """Schulmanager liefert bei Hausaufgaben das Datum der Stunde, in der sie aufgegeben wurden.
    Fällig ist sie in der nächsten Stunde desselben Fachs (in der geladenen Woche),
    sonst schätzen wir den nächsten Schultag."""
    d0 = dt.date.fromisoformat(start)
    floor = min(dt.date.today(), d0) - dt.timedelta(days=14)
    out = []
    for h in raw or []:
        if not isinstance(h, dict):
            continue
        given = _date(h.get("date"))
        if not given:
            continue
        g = dt.date.fromisoformat(given)
        if g < floor:
            continue
        subj = h.get("subject")
        names = {subj.get("name"), subj.get("abbreviation")} if isinstance(subj, dict) else {subj}
        names.discard(None)
        label = (subj.get("name") or subj.get("abbreviation")) if isinstance(subj, dict) else subj
        text = " ".join(str(h.get("homework") or h.get("text") or "").split())
        if not text:
            continue
        due = None
        for i, day in enumerate(days):
            dd = d0 + dt.timedelta(days=i)
            if dd > g and any(L["n"] in names or L["k"] in names for L in day):
                due = dd
                break
        due = due or _school_day_after(g)
        out.append({"id": h.get("id"), "given": given, "due": due.isoformat(), "n": str(label or "Fach")[:40], "t": text[:300]})
    return out


def fetch_week(s, start):
    d0 = dt.date.fromisoformat(start)
    today = dt.date.today()
    reqs = [
        {"moduleName": "schedules", "endpointName": "get-actual-lessons",
         "parameters": {"student": s["student"], "start": start, "end": (d0 + dt.timedelta(days=6)).isoformat()}},
        {"moduleName": "schedules", "endpointName": "get-class-hours"},
        {"moduleName": "exams", "endpointName": "get-exams",
         "parameters": {"student": s["student"], "start": today.isoformat(), "end": (today + dt.timedelta(days=60)).isoformat()}},
        {"moduleName": "classbook", "endpointName": "get-homework", "parameters": {"student": {"id": s["student"]["id"]}}},
    ]
    try:
        res = call(s, reqs)
    except RuntimeError as e:
        print("Abruf fehlgeschlagen:", e, "- suche neue bundleVersion")
        try:
            s["bv"] = discover_bv()  # Seite wurde aktualisiert: neue bundleVersion
        except Exception as e2:
            print("bundleVersion nicht gefunden:", e2)
            raise e
        res = call(s, reqs)
    res += [None] * (4 - len(res))
    if res[0] is None:
        raise HTTPException(502, "Stundenplan nicht geladen")
    days, hours = build_week(start, res[0], res[1])
    hw_raw = res[3] if isinstance(res[3], list) else []
    print(f"Hausaufgaben: {len(hw_raw)} von Schulmanager" + (" (Abruf fehlgeschlagen)" if res[3] is None else ""))
    return {"wk": start, "days": days, "hours": hours, "exams": build_exams(res[2]),
            "homework": build_homework(hw_raw, start, days), "hwRaw": len(hw_raw), "stats": None,
            "fetched": dt.datetime.now().isoformat(timespec="seconds")}


# ---------------------------------------------------------------- api
app = FastAPI(title="Stundenpack-Server")
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST"],
                   allow_headers=["Authorization", "Content-Type"], expose_headers=["X-Token"])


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


def chrome_login(profile, email, password):
    """Notlösung: Login im unsichtbaren Chrome (braucht viel Speicher)."""
    pdir = os.path.join(DATA, "profiles", profile)
    shutil.rmtree(pdir, ignore_errors=True)  # immer frisch anmelden, damit das Passwort wirklich geprüft wird
    d = make_driver(profile)
    try:
        try:
            ok, why = password_login(d, email, password)
        except Exception:
            raise HTTPException(502, "Schulmanager nicht erreichbar")
        if not ok:
            raise HTTPException(401, f"Schulmanager sagt: {why}" if why else "Anmeldung fehlgeschlagen")
        jwt = d.execute_script("return localStorage.getItem('jwt')")
        if not jwt:
            raise HTTPException(502, "Schulmanager-Schlüssel nicht gefunden")
        bv, student = capture(d)
    finally:
        quit_driver(d)
        shutil.rmtree(pdir, ignore_errors=True)
    return {"jwt": jwt, "bv": bv, "student": student, "email": email}


@app.post("/api/login")
def api_login(b: LoginBody):
    email = b.email.strip()
    if not email or not b.password:
        raise HTTPException(400, "E-Mail und Passwort angeben")
    profile = profile_of(email)
    data = api_login_direct(email, b.password) or chrome_login(profile, email, b.password)
    with LOCK:
        SESS.pop(profile, None)
    s = session(data)
    return {"token": seal(s), "email": email}


@app.get("/api/week")
def api_week(start: str, response: Response, authorization: str = Header("")):
    data, s = auth(authorization)
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", start):
        raise HTTPException(400, "start=YYYY-MM-DD")
    with s["lock"]:
        s["last"] = time.time()
        hit = s["cache"].get(start)
        if hit and time.time() - hit[0] < TTL:
            out = hit[1]
        else:
            try:
                out = fetch_week(s, start)
            except HTTPException as e:
                if e.status_code == 401:
                    with LOCK:
                        SESS.pop(profile_of(s["email"]), None)
                raise
            except Exception:
                raise HTTPException(502, "Schulmanager-Abruf fehlgeschlagen")
            s["cache"][start] = (time.time(), out)
        if any(s[k] != data[k] for k in ("jwt", "bv")):
            response.headers["X-Token"] = seal(s)  # erneuerter Schlüssel: App speichert den neuen Token
        return out


@app.post("/api/logout")
def api_logout(authorization: str = Header("")):
    try:
        data, _ = auth(authorization)
    except HTTPException:
        return {"ok": True}
    with LOCK:
        SESS.pop(profile_of(data["email"]), None)
    return {"ok": True}
