"""Stundenpack-Server.

Meldet sich mit deinen Schulmanager-Zugangsdaten an und liefert Stundenplan,
Klausuren und Hausaufgaben als JSON an die Stundenpack-App.

Nutzt die Schulmanager-API von SchmueI (GPL-3.0):
https://github.com/SchmueI/Schulmanager-API

Das Passwort wird nie gespeichert. Es geht einmal an Schulmanager, danach hält
ein Browser-Profil pro Konto die Sitzung (Cookies) im Ordner SM_DATA.
"""
import datetime as dt
import hashlib
import json
import os
import re
import secrets
import shutil
import sys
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
LIB = os.environ.get("SM_LIB", os.path.join(HERE, "Schulmanager-API", "main"))
DATA = os.path.abspath(os.environ.get("SM_DATA", os.path.join(HERE, "data")))
TTL = int(os.environ.get("SM_CACHE_SECONDS", "600"))  # Schulmanager schonen
IDLE = int(os.environ.get("SM_IDLE_SECONDS", "1200"))
ORIGINS = [o.strip() for o in os.environ.get(
    "ALLOWED_ORIGINS",
    "https://jojoquark.github.io,http://localhost:5173,http://127.0.0.1:5173",
).split(",") if o.strip()]
LOGIN_URL = "https://login.schulmanager-online.de/#/login"

sys.path.insert(0, LIB)
import dashboard as sm_dash  # noqa: E402
import exams as sm_exams  # noqa: E402
import homework as sm_hw  # noqa: E402
import login as sm_login  # noqa: E402
import schedules as sm_sched  # noqa: E402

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
    if os.environ.get("CHROME_BIN"):
        o.binary_location = os.environ["CHROME_BIN"]
    return webdriver.Chrome(options=o)


def quit_driver(d):
    try:
        d.quit()
    except Exception:
        pass


class _InitShim:
    """login.py ruft init.* auf, importiert es aber nicht selbst."""
    @staticmethod
    def close_driver(d):
        quit_driver(d)

    @staticmethod
    def init_driver(headless=True, PATH="", userID="0"):
        return make_driver("retry-" + re.sub(r"[^A-Za-z0-9_-]", "_", userID))


sm_login.init = _InitShim


def _body(d):
    try:
        return " ".join(d.find_element(By.TAG_NAME, "body").text.split())
    except Exception:
        return ""


def _logged_in(d):
    url = d.current_url or ""
    if "#/login" not in url and "login.schulmanager-online.de" in url:
        return True
    return bool(d.find_elements(By.TAG_NAME, "widgets-container"))


ERR_SEL = ".alert-danger, .alert-warning, .text-danger, .invalid-feedback, .toast-error, [role=alert]"


def password_login(d, email, password):
    """Eigene Anmeldung, weil die Erfolgsprüfung der Bibliothek (accountDropdown)
    nicht mehr zur aktuellen Seite passt. Gibt (ok, grund) zurück."""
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
    try:
        os.makedirs(os.path.join(DATA, "debug"), exist_ok=True)
        d.save_screenshot(os.path.join(DATA, "debug", "login-fail.png"))
        with open(os.path.join(DATA, "debug", "login-fail.txt"), "w") as f:
            f.write(d.current_url + "\n" + _body(d))
    except Exception:
        pass
    return False, "Keine Antwort nach dem Einloggen (Seite: " + (d.current_url or "?").split("#", 1)[-1][:40] + ")"


def cookie_login(d):
    """Bestehende Sitzung aus dem Profil nutzen. Kein Passwort nötig."""
    d.get(LOGIN_URL)
    try:
        WebDriverWait(d, 12).until(EC.presence_of_element_located((By.TAG_NAME, "widgets-container")))
        return True
    except Exception:
        return False


# ---------------------------------------------------------------- sessions
LOCK = threading.Lock()
SLOTS = {}  # profile -> {"driver", "lock", "last", "cache"}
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
            s = SLOTS[profile] = {"driver": None, "lock": threading.Lock(), "last": time.time(), "cache": {}}
        return s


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
                    quit_driver(s["driver"])
                    s["driver"] = None
                finally:
                    s["lock"].release()


threading.Thread(target=reaper, daemon=True).start()


# ---------------------------------------------------------------- parsing
TAG = re.compile(r"<[^>]+>")


def _clean(x):
    return TAG.sub("", x or "").strip().strip("()").strip()


def parse_cell(h, raw):
    """Eine Zelle aus schedules.collect() in ein Stunden-Objekt umwandeln.

    Formate laut Bibliothek:
      normal       "Ma Okf A112"
      EVA/Ausfall  "Ma → selbst. (Okf) (A112)"
      Entfall      "<del>Ma Okf A112</del>"
      Änderung     "Ma Okf → Brn A112", "Ma Okf A112 → B015", "Ma Okf <b>B015</b>"
    """
    if not raw or not raw.strip():
        return None
    s = " ".join(raw.split())
    typ = "normal"
    if "<del>" in s:
        typ = "entfall"
    elif "→ selbst." in s:
        typ = "eva"
        s = s.replace("→ selbst.", " ")
    room_bold = "<b>" in s
    toks = TAG.sub(" ", s).split()
    fields, i = [], 0
    while i < len(toks):
        if i + 2 < len(toks) and toks[i + 1] == "→":
            fields.append((_clean(toks[i]), _clean(toks[i + 2])))
            i += 3
        else:
            fields.append((None, _clean(toks[i])))
            i += 1
    fields += [(None, "")] * (3 - len(fields))
    (os_, sub), (ot, tea), (orr, room) = fields[0], fields[1], fields[2]
    if len(fields) > 3:  # Raum mit Leerzeichen
        room = " ".join(f[1] for f in fields[2:])
    note = ""
    if typ == "normal":
        if os_ or ot:
            typ = "vertretung"
            note = f"statt {ot}" if ot else f"statt {os_}"
        elif orr or room_bold:
            typ = "raum"
    out = {"h": h, "k": sub[:6] or "?", "n": sub or "Stunde", "t": tea, "r": room, "type": typ}
    if note:
        out["note"] = note
    if ot:
        out["ot"] = ot
    if orr:
        out["or"] = orr
    if os_:
        out["os"] = os_
    return out


def parse_times(html):
    try:
        table = html.split("<table", 1)[1].split("</table>", 1)[0]
        rows = table.split("<tr>")[2:]
        out = []
        for r in rows:
            t = re.findall(r"\b(\d{1,2}:\d{2})\b", TAG.sub(" ", r.split("<td>")[0]))
            out.append(t[:2] if len(t) >= 2 else None)
        return out
    except Exception:
        return []


def _iso(d):
    try:
        return dt.date.fromisoformat(d.strip()).isoformat()
    except Exception:
        return None


def fetch_week(d, start):
    week = sm_sched.collect(d, start)
    if not week:
        if "emailOrUsername" in d.page_source or "/login" in d.current_url:
            raise HTTPException(401, "Sitzung abgelaufen")
        raise HTTPException(502, "Stundenplan nicht geladen")
    times = parse_times(d.page_source)
    days = []
    for day in week[:5]:
        lessons = []
        for i, cell in enumerate(day):
            try:
                L = parse_cell(i + 1, cell)
            except Exception:
                L = {"h": i + 1, "k": "?", "n": _clean(cell)[:30] or "Stunde", "t": "", "r": "", "type": "normal"}
            if L:
                if i < len(times) and times[i]:
                    L["ts"], L["te"] = times[i]
                lessons.append(L)
        days.append(lessons)

    exams = []
    try:
        ok, d = sm_dash.load(d)
        for e in (sm_exams.collect(d) or []) if ok else []:
            date = _iso(e[0])
            if not date:
                continue
            parts = e[1].split(" ", 1)
            exams.append({"date": date, "time": parts[0], "n": (parts[1] if len(parts) > 1 else "Klausur").strip()})
    except Exception:
        pass

    homework = []
    try:
        for block in sm_hw.collect(d) or []:
            date = _iso(block[0])
            if not date:
                continue
            for item in block[1:]:
                n, _, t = item.partition(": ")
                homework.append({"due": date, "n": n.strip(), "t": (t or n).strip()})
    except Exception:
        pass

    return {"wk": start, "days": days, "exams": exams, "homework": homework, "stats": None,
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
        if s["driver"]:
            quit_driver(s["driver"])
            s["driver"] = None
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
                quit_driver(s["driver"])
                s["driver"] = None
                raise HTTPException(401, "Sitzung abgelaufen, bitte neu anmelden")
        try:
            data = fetch_week(s["driver"], start)
        except HTTPException:
            raise
        except Exception:
            quit_driver(s["driver"])
            s["driver"] = None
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
            if s["driver"]:
                quit_driver(s["driver"])
                s["driver"] = None
            s["cache"] = {}
            shutil.rmtree(os.path.join(DATA, "profiles", info["profile"]), ignore_errors=True)
    return {"ok": True}
