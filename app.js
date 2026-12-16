{
'use strict';

/* ================= helpers ================= */
const $ = (s, r = document) => r.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pick = a => a[Math.floor(Math.random() * a.length)];
const RM = (() => { try { return !!JSON.parse(localStorage.getItem('sp.state') || '{}').calm; } catch (e) { return false; } })();
if (RM) document.documentElement.classList.add('calm');
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
const vib = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };

const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const dm = d => `${d.getDate()}.${d.getMonth() + 1}.`;
function weekStart(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); const wd = (x.getDay() + 6) % 7; x.setDate(x.getDate() + (wd >= 5 ? 7 - wd : -wd)); return x; }
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n);
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return [t.getUTCFullYear(), Math.ceil(((t - y) / 864e5 + 1) / 7)];
}

/* ================= stammdaten (Beispiel) ================= */
const SUB = {
  De: { n: 'Deutsch', c: '#ff6b6b', t: 'Hr. Brandt', r: 'A204' },
  Ma: { n: 'Mathe', c: '#4c8dff', t: 'Fr. Okafor', r: 'A112' },
  En: { n: 'Englisch', c: '#ffb020', t: 'Fr. Weiss', r: 'B015' },
  Ph: { n: 'Physik', c: '#22d3ee', t: 'Hr. Wolf', r: 'N201' },
  Ch: { n: 'Chemie', c: '#a3e635', t: 'Fr. Lindner', r: 'N105' },
  Bi: { n: 'Biologie', c: '#34d399', t: 'Hr. Demir', r: 'N110' },
  Ge: { n: 'Geschichte', c: '#f59e0b', t: 'Fr. Sommer', r: 'A301' },
  Ek: { n: 'Erdkunde', c: '#14b8a6', t: 'Hr. Jansen', r: 'A302' },
  If: { n: 'Informatik', c: '#8b7bff', t: 'Hr. Novak', r: 'C010' },
  Sp: { n: 'Sport', c: '#fb7185', t: 'Fr. Kaya', r: 'Halle 2' },
  Ku: { n: 'Kunst', c: '#f472b6', t: 'Fr. Rossi', r: 'K01' },
  Po: { n: 'Politik', c: '#60a5fa', t: 'Hr. Berger', r: 'A205' },
  Re: { n: 'Religion', c: '#c4b5fd', t: 'Fr. Hahn', r: 'A110' },
};
const PLAN = [
  ['De', 'Ma', 'En', 'En', 'Ph', 'Sp', 'Sp'],
  ['Ma', 'Ma', 'Bi', 'Ge', 'If', 'If'],
  ['En', 'De', 'Ch', 'Ch', 'Ku', 'Ku'],
  ['Bi', 'Ek', 'De', 'De', 'Ma', 'Ph'],
  ['If', 'En', 'Po', 'Re', 'Ge'],
];
const T0 = ['08:00', '08:50', '09:55', '10:45', '11:50', '12:40', '14:00', '14:50'];
const T1 = ['08:45', '09:35', '10:40', '11:30', '12:35', '13:25', '14:45', '15:35'];
const DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
const DS = ['Mo', 'Di', 'Mi', 'Do', 'Fr'];
const PACKC = [['#6d7bff', '#252a85'], ['#ff6b9a', '#6e1842'], ['#ffb547', '#8f3f06'], ['#2dd4bf', '#0c514c'], ['#a78bfa', '#43237f']];
const RAR = { common: 'Gewöhnlich', unc: 'Ungewöhnlich', rare: 'Selten', legend: 'Legendär', myth: 'Mythisch' };
const RANK = { common: 0, unc: 1, rare: 2, legend: 3, myth: 4 };
const PAL = ['#ff6b6b', '#4c8dff', '#ffb020', '#22d3ee', '#a3e635', '#34d399', '#f59e0b', '#8b7bff', '#fb7185', '#f472b6', '#60a5fa', '#c4b5fd'];
const colorOf = k => SUB[k] ? SUB[k].c : PAL[[...String(k || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) % PAL.length];
const nameOf = (k, n) => SUB[k] ? SUB[k].n : (n || k || 'Fach');
const TYPE2RAR = { normal: 'common', raum: 'unc', vertretung: 'rare', entfall: 'legend', eva: 'myth' };
const rarOf = t => TYPE2RAR[t] || 'common';
const HOLO = ['#ff6ad5', '#c774e8', '#ad8cff', '#94d0ff', '#6ff7c8', '#fff59e', '#ffb36b'];
const RCOL = { common: ['#8a90a2', '#c9cdd8'], unc: ['#2dd4bf', '#99f6e4', '#fff'], rare: ['#4c8dff', '#8db6ff', '#fff'], legend: ['#ffb020', '#ffe08a', '#ff7a1a', '#fff'], myth: HOLO };

/* ================= datenquelle =================
   Ohne Login: Beispiel-"Server" im localStorage.
   Mit Login: eigener Server (server/app.py) liefert
   { wk, days: [[{ h, k, n, t, r, type, note?, ot?, or?, ts?, te? }] x5], exams, homework, stats } */
function randomChanges() {
  const ch = {}, n = 2 + Math.floor(Math.random() * 3);
  for (let j = 0; j < n; j++) {
    const d = Math.floor(Math.random() * 5), h = 1 + Math.floor(Math.random() * PLAN[d].length);
    const type = pick(['vertretung', 'raum', 'entfall', 'eva', 'entfall', 'vertretung']);
    ch[`${d}-${h}`] = type === 'eva' ? { type, note: 'Aufgaben im Moodle' } : type === 'raum' ? { type, r: 'B1' + (10 + j) } : type === 'vertretung' ? { type, t: pick(['Fr. Becker', 'Hr. Yilmaz', 'Hr. Schulz']) } : { type };
  }
  return ch;
}
function mockDays(m) {
  return PLAN.map((day, d) => day.map((k, i) => {
    const h = i + 1, ch = (m.ch || {})[`${d}-${h}`], b = SUB[k];
    const L = { h, k, n: b.n, t: (ch && ch.t) || b.t, r: (ch && ch.r) || b.r, type: ch ? ch.type : 'normal' };
    if (ch && ch.note) L.note = ch.note;
    if (ch && ch.t) L.ot = b.t;
    if (ch && ch.r) L.or = b.r;
    return L;
  }));
}
const real = () => !!(S.api && S.api.token);
const Source = {
  init(wk) {
    let s = LS.get('sp.server', null);
    if (!s) s = { wk, stats: { fehl: 6, unent: 0, versp: 1 }, ch: { '0-2': { type: 'vertretung', t: 'Fr. Kaya' }, '1-4': { type: 'raum', r: 'B112' }, '2-3': { type: 'eva', note: 'Arbeitsblatt im Moodle' }, '2-4': { type: 'eva', note: 'Arbeitsblatt im Moodle' }, '3-6': { type: 'entfall' } } };
    else if (s.wk !== wk) s = { wk, stats: s.stats, ch: randomChanges() };
    LS.set('sp.server', s);
    return s;
  },
  async fetch(W) {
    if (!real()) { const m = LS.get('sp.server', null); return m && { days: mockDays(m), stats: m.stats }; }
    const r = await fetch(`${S.api.url}/api/week?start=${ymd(W.ws)}`, { headers: { Authorization: 'Bearer ' + S.api.token } });
    if (r.status === 401) { const e = new Error('auth'); e.auth = true; throw e; }
    if (!r.ok) throw new Error('Server ' + r.status);
    const nt = r.headers.get('X-Token'); // Server hat den Schulmanager-Schlüssel erneuert
    if (nt && S.api) { S.api.token = nt; save(); }
    return r.json();
  },
};
/* Lücken zwischen erster und letzter Stunde = Freistunden */
function gaps(L) {
  const hs = L.map(x => x.h).filter(Number.isFinite);
  if (!hs.length) return [];
  const set = new Set(hs), out = [];
  for (let h = Math.min(...hs) + 1; h < Math.max(...hs); h++) if (!set.has(h)) out.push(h);
  return out;
}
const hourTime = h => (SRV && SRV.hours && SRV.hours[h]) || [T0[h - 1] || '', T1[h - 1] || ''];
const freeCount = L => gaps(L).length + L.filter(x => x.type === 'entfall').length;
function resolve(srv, d) {
  return ((srv && srv.days && srv.days[d]) || []).map(x => ({ ...x, d, k: x.k || '?', n: nameOf(x.k, x.n) }));
}

/* ================= state ================= */
const S = Object.assign({
  shift: 0, wk: null, opened: [], seen: {}, upd: null, sel: null,
  statsKey: null, statsPending: false, statsCards: null,
  xp: 260, hw: null, badges: {}, streak: { n: 0, last: null }, pulls: { common: 0, unc: 0, rare: 0, legend: 0, myth: 0 },
  mute: false, notif: false, tab: 'woche',
  exams: null, examNote: {}, wheelDay: null, dbl: false, api: null,
}, LS.get('sp.state', {}));
const save = () => LS.set('sp.state', S);
let SRV = real() ? LS.get('sp.real', null) : null;

if (!S.hw) {
  const t = today();
  S.hw = [
    { id: 1, k: 'Ma', t: 'S. 84, Nr. 3–5', due: ymd(addDays(t, 1)), done: false },
    { id: 2, k: 'En', t: 'Vokabeln Unit 4 lernen', due: ymd(addDays(t, 2)), done: false },
    { id: 3, k: 'De', t: 'Erörterung: Einleitung schreiben', due: ymd(addDays(t, 5)), done: false },
    { id: 4, k: 'Ch', t: 'Versuchsprotokoll 3', due: ymd(addDays(t, -1)), done: false },
    { id: 5, k: 'Ge', t: 'Quelle M3 analysieren', due: ymd(addDays(t, -2)), done: true, xp: 60 },
  ];
}
if (!S.exams) {
  const t = today();
  S.exams = [
    { id: 1, k: 'Ma', t: 'Klausur Analysis', date: ymd(addDays(t, 2)) },
    { id: 2, k: 'En', t: 'Klausur Unit 3–4', date: ymd(addDays(t, 6)) },
    { id: 3, k: 'Ge', t: 'Test Weimarer Republik', date: ymd(addDays(t, 19)) },
  ];
}
const daysTo = s => Math.round((parseYmd(s) - today()) / 864e5);
{ // streak
  const t = ymd(today()), y = ymd(addDays(today(), -1));
  if (S.streak.last !== t) { S.streak.n = S.streak.last === y ? S.streak.n + 1 : 1; S.streak.last = t; }
  save();
}

function curWeek() {
  const ws = addDays(weekStart(today()), 7 * S.shift);
  const [y, w] = isoWeek(ws);
  return { ws, key: `${y}-${w}`, kw: w };
}
function ensureWeek() {
  const W = curWeek();
  if (!real()) Source.init(W.key);
  if (S.wk !== W.key) { S.wk = W.key; S.opened = []; S.seen = {}; S.upd = null; S.sel = null; save(); }
  return { W };
}
function todayIdx(W) { const n = Math.round((today() - W.ws) / 864e5); return n >= 0 && n < 5 ? n : -1; }

/* ================= levels ================= */
function lvl(xp) { let l = 1, need = 100; while (xp >= need) { xp -= need; l++; need = Math.round(need * 1.18 / 10) * 10; } return { l, cur: xp, need }; }

/* ================= sound ================= */
const sfx = (() => {
  let ac = null;
  const A = () => {
    if (S.mute) return null;
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  };
  const tone = (f, d = .15, type = 'sine', v = .15, t0 = 0, f2) => {
    const a = A(); if (!a) return;
    const t = a.currentTime + t0, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + d + .05);
  };
  const noise = (d = .3, f = 1200, v = .2, t0 = 0, q = 1, f2) => {
    const a = A(); if (!a) return;
    const t = a.currentTime + t0, b = a.createBuffer(1, Math.floor(a.sampleRate * d), a.sampleRate), ch = b.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    const s = a.createBufferSource(); s.buffer = b;
    const fl = a.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + d); fl.Q.value = q;
    const g = a.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    s.connect(fl).connect(g).connect(a.destination); s.start(t);
  };
  const arp = (fs, step = .07, type = 'triangle', v = .12, d = .3) => fs.forEach((f, i) => tone(f, d, type, v, i * step));
  return {
    unlock() { A(); },
    tear() { noise(.35, 2600, .28, 0, .8, 500); },
    whoosh() { noise(.45, 300, .18, 0, .7, 2600); },
    flip() { tone(900, .05, 'square', .035); noise(.08, 3200, .08); },
    common() { tone(520, .12, 'sine', .08); },
    unc() { arp([523, 784], .06, 'triangle', .1); },
    rare() { arp([523, 659, 784, 1047], .06, 'triangle', .11, .35); },
    legend() { arp([392, 523, 659, 784, 1047, 1319], .06, 'triangle', .12, .5); tone(130, .9, 'sine', .22); },
    myth() { arp([523, 659, 784, 1047, 1319, 1568, 2093, 2637], .045, 'triangle', .11, .8); [262, 330, 392, 523].forEach(f => tone(f, 1.8, 'sawtooth', .025)); tone(70, 1.3, 'sine', .32, 0, 40); noise(1.3, 6000, .06, 0, .5, 12000); },
    swell(big) { tone(big ? 160 : 240, big ? .9 : .55, 'sawtooth', .05, 0, big ? 1200 : 700); noise(big ? .9 : .55, 500, .08, 0, 1, 5000); },
    alarm() { [0, .32, .64].forEach(t => { tone(880, .15, 'square', .05, t); tone(620, .15, 'square', .05, t + .16); }); },
    impact() { tone(95, .45, 'sine', .4, 0, 38); noise(.35, 420, .32, 0, .7, 90); },
    boom() { tone(120, 1.1, 'sine', .5, 0, 28); noise(1, 380, .55, 0, .6, 50); arp([523, 784, 1047, 1568], .05, 'triangle', .08, .6); },
    heartbeat(p) { tone(60, .22, 'sine', .35 + p * .25, 0, 38); tone(58, .2, 'sine', .25 + p * .2, .16, 36); },
    entfall() {
      tone(55, 2.2, 'sine', .55, 0, 28); noise(1.9, 260, .55, 0, .6, 40);
      [196, 247, 294, 392].forEach(f => { tone(f, 2.6, 'sawtooth', .032, .04); tone(f * 2, 2.6, 'triangle', .03, .04); });
      arp([392, 494, 587, 784, 988, 1175, 1568, 1976], .075, 'triangle', .1, 1);
      noise(2.6, 7000, .09, .05, .4, 12000);
      [0, .4, .8, 1.2].forEach(t => tone(2349 - t * 300, .5, 'sine', .04, .7 + t));
    },
    lvl() { arp([523, 659, 784, 1047], .09, 'square', .05, .25); tone(1047, .8, 'triangle', .1, .36); },
    check() { arp([660, 990], .05, 'triangle', .1, .15); },
    charge() {
      const a = A(); if (!a) return { set() {}, stop() {} };
      const o = a.createOscillator(), g = a.createGain(); o.type = 'sawtooth'; o.frequency.value = 55; g.gain.value = 0;
      o.connect(g).connect(a.destination); o.start();
      return {
        set(p) { o.frequency.setTargetAtTime(55 + p * 520, a.currentTime, .05); g.gain.setTargetAtTime(p * .07, a.currentTime, .05); },
        stop() { g.gain.setTargetAtTime(0, a.currentTime, .02); try { o.stop(a.currentTime + .2); } catch (e) {} },
      };
    },
  };
})();

/* ================= particles ================= */
const fx = (() => {
  const cv = $('#fx'), ctx = cv.getContext('2d');
  let P = [], raf = 0, dpr = 1;
  const size = () => { dpr = Math.min(2, devicePixelRatio || 1); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; };
  size(); addEventListener('resize', size);
  const loop = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, innerWidth, innerHeight);
    P = P.filter(p => p.life > 0);
    for (const p of P) {
      p.vx *= p.drag; p.vy = p.vy * p.drag + p.g; p.x += p.vx; p.y += p.vy; p.life--; p.rot += p.vr;
      ctx.globalAlpha = Math.min(1, p.life / p.fade); ctx.fillStyle = p.c; ctx.strokeStyle = p.c;
      if (p.shape === 'sq') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); }
      else if (p.shape === 'line') { ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 3, p.y - p.vy * 3); ctx.stroke(); }
      else { ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 7); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    raf = P.length ? requestAnimationFrame(loop) : 0;
  };
  const add = o => { P.push(o); if (!raf) raf = requestAnimationFrame(loop); };
  return {
    burst(x, y, cols, n = 60, sp = 9, o = {}) {
      if (RM) n = Math.min(n, 10);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = sp * (.25 + Math.random() * .9);
        add({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (o.up || 0), g: o.g ?? .18, drag: .955, life: 45 + Math.random() * 55, fade: 28, s: o.s || (3 + Math.random() * 5), c: cols[i % cols.length], shape: o.shape || (Math.random() < .55 ? 'sq' : 'line'), rot: Math.random() * 6, vr: (Math.random() - .5) * .4 });
      }
    },
    rain(cols, n = 120) {
      if (RM) return;
      for (let i = 0; i < n; i++) add({ x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * .7, vx: (Math.random() - .5) * 2, vy: 2 + Math.random() * 3, g: .04, drag: .996, life: 170 + Math.random() * 90, fade: 40, s: 7 + Math.random() * 7, c: cols[i % cols.length], shape: 'sq', rot: Math.random() * 6, vr: (Math.random() - .5) * .3 });
    },
    spark(x, y, c, spread = 70) { add({ x: x + (Math.random() - .5) * spread, y: y + (Math.random() - .5) * spread * 1.3, vx: (Math.random() - .5) * 5, vy: -1 - Math.random() * 4, g: .12, drag: .97, life: 32, fade: 22, s: 2.2, c, shape: 'dot', rot: 0, vr: 0 }); },
    implode(cx, cy, c, r) {
      if (RM) return;
      const a = Math.random() * Math.PI * 2, life = 26 + Math.random() * 10;
      add({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * 1.2, vx: -Math.cos(a) * r / life, vy: -Math.sin(a) * r * 1.2 / life, g: 0, drag: 1, life, fade: 8, s: 2, c, shape: 'line', rot: 0, vr: 0 });
    },
    ember(x, y, c) {
      if (RM) return;
      add({ x: x + (Math.random() - .5) * 240, y: y + Math.random() * 120, vx: (Math.random() - .5) * 1.2, vy: -1 - Math.random() * 2.5, g: -.012, drag: .99, life: 80 + Math.random() * 50, fade: 40, s: 1.5 + Math.random() * 2.5, c, shape: 'dot', rot: 0, vr: 0 });
    },
    clear() { P = []; },
  };
})();

/* ================= ui bits ================= */
function toast(t, s, alert) {
  const el = document.createElement('div');
  el.className = 'toast' + (alert ? ' alert' : '');
  el.innerHTML = `<span class="ti"><svg><use href="#i-${alert ? 'bell' : 'star'}"/></svg></span><div><b>${esc(t)}</b><span>${esc(s || '')}</span></div>`;
  $('#toasts').append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 3800);
}

const BADGES = [
  ['week', 'Ganze Woche', 'i-week'], ['eva', 'EVA gezogen', 'i-star'], ['update', 'Update-Pack', 'i-bell'], ['hw5', '5 Quests', 'i-quest'],
  ['early', 'Überpünktlich', 'i-quest'], ['lvl5', 'Level 5', 'i-stats'], ['perfect', '0 Fehlstunden', 'i-star'], ['streak7', '7-Tage-Streak', 'i-flame'],
];
function badge(id) {
  if (S.badges[id]) return;
  S.badges[id] = Date.now(); save();
  const b = BADGES.find(x => x[0] === id);
  setTimeout(() => { toast('Abzeichen freigeschaltet', b[1]); sfx.rare(); }, 600);
}

function gainXP(n, from) {
  const before = lvl(S.xp).l;
  S.xp = Math.max(0, S.xp + n); save();
  const btn = $('#lvlBtn'), r = btn.getBoundingClientRect();
  const done = () => {
    renderHud(); btn.classList.remove('bump'); void btn.offsetWidth; btn.classList.add('bump');
    const after = lvl(S.xp).l;
    if (after > before) levelUp(after);
    if (after >= 5) badge('lvl5');
    if (S.tab === 'quests') renderQuests();
  };
  if (n <= 0 || !from) { done(); return; }
  const el = document.createElement('div');
  el.className = 'xpfly'; el.textContent = `+${n} XP`;
  el.style.left = from.x - 30 + 'px'; el.style.top = from.y - 12 + 'px';
  document.body.append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    el.style.transform = `translate(${r.left + r.width / 2 - from.x}px, ${r.top + r.height / 2 - from.y}px) scale(.5)`;
    el.style.opacity = '.2';
  }));
  setTimeout(() => { el.remove(); fx.burst(r.left + r.width / 2, r.top + r.height / 2, ['#8b7bff', '#c9c2ff', '#fff'], 18, 4, { g: .05 }); done(); }, 900);
}
function levelUp(l) {
  const el = document.createElement('div'); el.className = 'lvup';
  el.innerHTML = `<div><b>Level ${l}</b><span>Aufgestiegen</span></div>`;
  document.body.append(el); sfx.lvl(); vib([60, 40, 120]);
  fx.burst(innerWidth / 2, innerHeight / 2, ['#8b7bff', '#b28cff', '#ff8ad8', '#fff'], 120, 12);
  setTimeout(() => el.remove(), 2300);
}

/* ================= cards ================= */
function lessonCard(L, from) {
  const rar = rarOf(L.type), n = nameOf(L.k, L.n);
  const ts = L.ts || T0[L.h - 1] || '', te = L.te || T1[L.h - 1] || '';
  const c = { rar, num: L.h, tt: n, l1: [L.t, L.r].filter(Boolean).join(' · '), l2: ts ? `${ts}–${te}` : '', tag: RAR[rar], c: colorOf(L.k), sym: String(L.k).slice(0, 3) };
  if (L.type === 'entfall') { c.tt = 'Frei!'; c.l1 = `${n} entfällt`; c.tag = 'Entfall'; }
  if (L.type === 'eva') { c.l1 = 'Eigenverantwortliches Arbeiten'; c.l2 = L.note || c.l2; c.tag = 'EVA'; }
  if (L.type === 'vertretung') { c.l1 = `Vertretung: ${L.t}${L.note ? ` (${L.note})` : ''}`; c.tag = 'Vertretung'; }
  if (L.type === 'raum') { c.l1 = L.or ? `Raum ${L.r} statt ${L.or}` : `Neuer Raum: ${L.r}`; c.tag = 'Raumänderung'; }
  if (from) { c.was = `vorher ${from === 'normal' ? 'normal' : RAR[rarOf(from)]}`; c.foot = `${DS[L.d]} · ${L.h}. Std`; }
  return c;
}
const cardHTML = (c, up, i = 0) => `<div class="card ${c.rar}${up ? ' up' : ''}" style="--c:${c.c || '#666'};--i:${i}">
<div class="face back"><i class="logo"></i></div>
<div class="face front"><div class="fi">
${c.stat ? `<div class="l2">${esc(c.top || '')}</div><div class="big">${esc(c.big)}</div><div class="bigl">${esc(c.tt)}</div>` : `<span class="sym">${esc(c.sym || '')}</span><div class="num">${esc(c.num)}</div><div class="tt">${esc(c.tt)}</div>`}
<div class="l1">${esc(c.l1)}</div>${c.stat ? '' : `<div class="l2">${esc(c.l2 || '')}</div>`}${c.was ? `<div class="was">${esc(c.was)}</div>` : ''}
<div class="rb"><span class="r">${esc(c.tag)}</span><span>${esc(c.foot || '')}</span></div>
</div></div></div>`;

/* ================= pack opening engine ================= */
const CRACK = `<svg class="crack" viewBox="0 0 100 148" preserveAspectRatio="none"><path d="M50 74 L38 60 L42 48 L30 30 L34 14"/><path d="M50 74 L64 66 L70 50 L84 40"/><path d="M50 74 L60 90 L54 104 L66 124 L62 140"/><path d="M50 74 L36 86 L24 84 L12 100"/><path d="M42 48 L56 40"/><path d="M60 90 L76 96 L88 112"/></svg>`;

const Pack = {
  open(cfg) { return new Promise(res => this.run(cfg, res)); },

  async run(cfg, res) {
    sfx.unlock();
    const ov = $('#ov'), isUpd = cfg.kind === 'update';
    ov.hidden = false; ov.className = 'ov' + (isUpd ? ' dark' : '');
    document.body.style.overflow = 'hidden';
    ov.innerHTML = `<div class="stage" id="stg">
      <div class="rays" id="rays"></div><div class="glow" id="glow"></div>
      <div class="ttl"><b>${esc(cfg.title)}</b><span>${esc(cfg.sub)}</span></div>
      <button class="icon close" id="pkX" aria-label="Schließen"><svg><use href="#i-x"/></svg></button>
      <button class="skip" id="pkSkip" hidden>Alle aufdecken</button>
      <div id="pkWrap"></div>
      <div class="deck" id="deck"></div>
      <div class="hint" id="hint"></div>
      <div class="counter" id="cnt" hidden>${cfg.cards.map(() => '<i></i>').join('')}</div>
    </div>`;
    const stg = $('#stg'), rays = $('#rays'), glow = $('#glow'), hint = $('#hint');
    let dead = false, waiter = null, skipped = false;
    const finish = v => { if (dead) return; dead = true; fx.clear(); ov.hidden = true; ov.innerHTML = ''; document.body.style.overflow = ''; res(v); };
    $('#pkX').onclick = () => finish(false);
    const next = () => new Promise(r => { waiter = r; });
    const fire = v => { const w = waiter; waiter = null; if (w) w(v); };
    stg.addEventListener('pointerup', e => { if (!e.target.closest('button')) fire('tap'); });
    const onKey = e => { if (dead) { removeEventListener('keydown', onKey); return; } if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); fire('tap'); } if (e.key === 'Escape') finish(false); };
    addEventListener('keydown', onKey);
    $('#pkSkip').onclick = () => { skipped = true; fire('skip'); };
    const setHint = t => { hint.textContent = t; hint.style.opacity = t ? 1 : 0; };
    const center = () => ({ x: innerWidth / 2, y: innerHeight * .47 });
    const ring = (c, delay = 0) => setTimeout(() => { if (dead) return; const r = document.createElement('div'); r.className = 'ring'; r.style.setProperty('--rc', c); stg.append(r); setTimeout(() => r.remove(), 1000); }, delay);
    const shake = (big) => { stg.classList.remove('shake', 'shake2'); void stg.offsetWidth; if (!RM) stg.classList.add(big ? 'shake2' : 'shake'); };
    const flash = (cls) => { const f = document.createElement('div'); f.className = 'flash go ' + (cls || ''); document.body.append(f); setTimeout(() => f.remove(), 950); };
    const bigText = (t, cls, ms = 1700) => { const m = document.createElement('div'); m.className = 'mythtxt ' + (cls || ''); m.textContent = t; stg.append(m); setTimeout(() => m.remove(), ms); };
    const setRays = cls => { rays.className = 'rays' + (cls ? ' on ' + cls : ''); };
    const setGlow = (c, on) => { glow.style.setProperty('--gc', c); glow.classList.toggle('on', !!on); };
    const best = cfg.cards.reduce((m, c) => Math.max(m, RANK[c.rar]), 0);

    /* --- pack --- */
    const wrap = $('#pkWrap');
    wrap.innerHTML = `<div class="bigpack ${isUpd ? 'upd drop' : 'float'}" id="bp" style="--p1:${cfg.p1};--p2:${cfg.p2}">
      <div class="shadow"></div><div class="pt"></div>
      <div class="pb"><div class="pd">${esc(cfg.label)}</div><div class="pn">${esc(cfg.name)}</div><div class="pc">${esc(cfg.packSub)}</div></div>
      <div class="tl" id="tl"></div>${isUpd ? CRACK : ''}</div>`;
    const bp = $('#bp');

    if (isUpd) {
      bp.style.visibility = 'hidden';
      setRays('red'); sfx.alarm(); vib([80, 60, 80, 60, 80]);
      await sleep(900); if (dead) return;
      bp.style.visibility = ''; sfx.whoosh();
      await sleep(540); if (dead) return;
      sfx.impact(); shake(true); vib(200); ring('#ff4757'); ring('#ffffff', 120);
      const r = bp.getBoundingClientRect();
      fx.burst(r.left + r.width / 2, r.bottom, ['#555', '#888', '#ff4757'], 50, 7, { up: 3, g: .25, shape: 'dot', s: 3 });
      await sleep(400); if (dead) return;
      setHint('Gedrückt halten');
      await this.hold(bp, stg, glow, () => dead);
      if (dead) return;
      setHint(''); setRays(''); setGlow('#fff', false);
      flash(); shake(true); sfx.boom(); vib([250, 60, 350]);
      const c = center();
      ['#ff4757', '#ffffff', '#ffb020'].forEach((col, i) => ring(col, i * 140));
      fx.burst(c.x, c.y, ['#ff4757', '#fff', '#ffb020', '#ff8a8a'], 220, 16);
      bp.style.transition = 'transform .5s cubic-bezier(.2,.9,.3,1), opacity .4s'; bp.style.transform = 'scale(1.6)'; bp.style.opacity = '0';
      bigText('Plot-Twist!', 'red');
      await sleep(900); if (dead) return;
      wrap.innerHTML = '';
    } else {
      setHint('Oben quer wischen zum Aufreißen');
      await this.tear(bp, () => dead);
      if (dead) return;
      setHint('');
      sfx.tear(); vib(30);
      const r = bp.getBoundingClientRect();
      fx.burst(r.left + r.width / 2, r.top + r.height * .15, [cfg.p1, '#fff', cfg.p2], 40, 6, { up: 4, g: .22 });
      bp.classList.add('torn');
      if (best >= 3) {
        await sleep(250);
        setRays(best === 4 ? 'myth' : 'legend'); setGlow(best === 4 ? '#c084fc' : '#ffb020', true);
        sfx.swell(best === 4); vib([30, 30, 30, 30, 60]);
        setHint(best === 4 ? 'Da leuchtet was …' : 'Irgendwas glänzt …');
      }
      await sleep(820); if (dead) return;
      wrap.innerHTML = '';
    }

    /* --- deck --- */
    const deck = $('#deck'), cnt = $('#cnt');
    cnt.hidden = false; $('#pkSkip').hidden = cfg.cards.length < 3;
    deck.innerHTML = cfg.cards.map((c, i) => `<div class="slot rise" style="--o:${Math.min(i, 6)};z-index:${100 - i};animation-delay:${i * 55}ms">${cardHTML(c)}</div>`).join('');
    sfx.whoosh();
    await sleep(600 + cfg.cards.length * 55); if (dead) return;
    setHint('Tippen zum Aufdecken');
    if (best < 3) { setRays(''); setGlow('', false); }

    const slots = [...deck.children];
    for (let i = 0; i <= cfg.cards.length; i++) {
      const v = await next(); if (dead) return;
      if (v === 'skip') break;
      if (i > 0) { slots[i - 1].classList.add('gone'); setRays(''); setGlow('', false); }
      if (i === cfg.cards.length) break;
      setHint('');
      await this.reveal(cfg.cards[i], slots[i], { stg, setRays, setGlow, ring, shake, flash, bigText, center, isDead: () => dead });
      if (dead) return;
      cnt.children[i].className = cfg.cards[i].rar === 'common' ? 'c' : cfg.cards[i].rar;
      if (i === 0) setHint('Weiter tippen');
      if (i === 1) setHint('');
    }

    /* --- summary --- */
    setHint(''); setRays(''); setGlow('', false); deck.innerHTML = ''; cnt.hidden = true; $('#pkSkip').hidden = true;
    if (skipped && best === 4) { const c = center(); fx.burst(c.x, c.y, HOLO, 120, 12); sfx.myth(); }
    const sum = document.createElement('div'); sum.className = 'summary';
    sum.innerHTML = `<div class="grid">${cfg.cards.map((c, i) => cardHTML(c, true, i)).join('')}</div>
      ${cfg.xp ? `<div class="gain">+${cfg.xp} XP</div>` : ''}
      <div style="display:flex;gap:10px">${cfg.nextLabel ? `<button class="btn ghost" id="pkDone">Fertig</button><button class="btn" id="pkNext">${esc(cfg.nextLabel)}</button>` : `<button class="btn" id="pkDone">Einsammeln</button>`}</div>`;
    stg.append(sum);
    const gainEl = sum.querySelector('.gain');
    const origin = gainEl ? (() => { const r = gainEl.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })() : null;
    $('#pkDone').onclick = () => finish({ next: false, origin });
    if (cfg.nextLabel) $('#pkNext').onclick = () => finish({ next: true, origin });
  },

  tear(bp, isDead) {
    return new Promise(r => {
      const tl = bp.querySelector('.tl'), pt = bp.querySelector('.pt');
      let sx = null, p = 0, done = false, lastTick = 0;
      const fin = () => { if (done) return; done = true; off(); r(); };
      const auto = () => { tl.style.transition = 'width .3s ease-in'; tl.style.left = '0'; tl.style.width = '100%'; pt.style.transform = 'rotate(-5deg)'; setTimeout(fin, 300); };
      const down = e => { sx = e.clientX; p = 0; try { bp.setPointerCapture(e.pointerId); } catch (_) {} bp.classList.remove('float'); };
      const move = e => {
        if (sx == null) return;
        const dx = e.clientX - sx;
        p = Math.min(1, Math.abs(dx) / (bp.offsetWidth * .7));
        tl.style.transition = 'none'; tl.style.width = p * 100 + '%';
        if (dx < 0) { tl.style.left = 'auto'; tl.style.right = '0'; } else { tl.style.left = '0'; tl.style.right = 'auto'; }
        pt.style.transform = `rotate(${(dx < 0 ? 1 : -1) * p * 7}deg)`;
        const now = performance.now();
        if (now - lastTick > 70 && p > .05) { lastTick = now; vib(8); const b = bp.getBoundingClientRect(); fx.spark(b.left + (dx < 0 ? b.width * (1 - p) : b.width * p), b.top + b.height * .15, '#fff', 6); }
        if (p >= 1) fin();
      };
      const up = e => {
        if (sx == null) return;
        const moved = Math.abs(e.clientX - sx); sx = null;
        if (moved < 10 || p > .45) auto();
        else { tl.style.transition = 'width .3s'; tl.style.width = '0'; pt.style.transform = ''; }
      };
      const key = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); auto(); } };
      const poll = setInterval(() => { if (isDead()) { off(); } }, 200);
      const off = () => { clearInterval(poll); bp.removeEventListener('pointerdown', down); bp.removeEventListener('pointermove', move); bp.removeEventListener('pointerup', up); bp.removeEventListener('pointercancel', up); removeEventListener('keydown', key); };
      bp.addEventListener('pointerdown', down); bp.addEventListener('pointermove', move); bp.addEventListener('pointerup', up); bp.addEventListener('pointercancel', up);
      addEventListener('keydown', key);
    });
  },

  hold(bp, stg, glow, isDead) {
    return new Promise(r => {
      const hr = document.createElement('div'); hr.className = 'holdring';
      hr.innerHTML = '<svg viewBox="0 0 72 72"><circle class="t" cx="36" cy="36" r="32"/><circle class="a" cx="36" cy="36" r="32"/></svg>';
      stg.append(hr);
      const arc = hr.querySelector('.a'), crack = bp.querySelector('.crack');
      let p = 0, holding = false, last = 0, lastV = 0, raf;
      const ch = sfx.charge();
      bp.classList.remove('drop');
      const loop = t => {
        if (isDead()) { ch.stop(); off(); return; }
        const dt = last ? Math.min(.05, (t - last) / 1000) : 0; last = t;
        p = holding ? Math.min(1, p + dt / 1.7) : Math.max(0, p - dt * 1.4);
        arc.style.strokeDashoffset = 201 * (1 - p);
        const j = RM ? 0 : p * p * 12;
        bp.style.transform = `translate(${(Math.random() - .5) * j}px,${(Math.random() - .5) * j}px) rotate(${(Math.random() - .5) * j * .5}deg) scale(${1 + p * .1})`;
        crack.style.opacity = Math.min(1, p * 1.3);
        glow.style.setProperty('--gc', '#ff4757'); glow.style.opacity = p * .8;
        ch.set(p);
        const b = bp.getBoundingClientRect();
        if (holding && Math.random() < p * .8) fx.spark(b.left + b.width / 2, b.top + b.height / 2, Math.random() < .5 ? '#ff4757' : '#fff', b.width);
        if (holding && t - lastV > 110) { lastV = t; vib(Math.round(10 + p * 40)); }
        if (p >= 1) { ch.stop(); off(); glow.style.opacity = ''; hr.remove(); r(); return; }
        raf = requestAnimationFrame(loop);
      };
      const down = e => { holding = true; e.preventDefault(); };
      const upH = () => { holding = false; };
      const kd = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); holding = true; } };
      const ku = e => { if (e.key === ' ' || e.key === 'Enter') holding = false; };
      const off = () => { cancelAnimationFrame(raf); stg.removeEventListener('pointerdown', down); removeEventListener('pointerup', upH); removeEventListener('pointercancel', upH); removeEventListener('keydown', kd); removeEventListener('keyup', ku); };
      stg.addEventListener('pointerdown', down); addEventListener('pointerup', upH); addEventListener('pointercancel', upH);
      addEventListener('keydown', kd); addEventListener('keyup', ku);
      raf = requestAnimationFrame(loop);
    });
  },

  async entfall(c, slot, k) {
    const card = slot.firstElementChild, ctr = k.center();
    const dim = document.createElement('div'); dim.className = 'dim';
    k.stg.insertBefore(dim, $('#deck'));
    // 1. aufladen: karte hebt ab, gold wird reingesogen, alles zittert
    k.setRays('legend'); k.setGlow('#ffb020', true);
    slot.classList.add('lift'); card.style.transition = 'none';
    const ch = sfx.charge(), t0 = performance.now(), dur = RM ? 400 : 2300;
    let lastV = 0, beat = 0;
    for (;;) {
      if (k.isDead()) { ch.stop(); return; }
      const now = performance.now(), p = Math.min(1, (now - t0) / dur);
      ch.set(p);
      const j = RM ? 0 : p * p * 10;
      card.style.transform = `translate(${(Math.random() - .5) * j}px,${(Math.random() - .5) * j}px) rotate(${(Math.random() - .5) * j * .45}deg)`;
      for (let n = 0; n < 1 + p * 5; n++) fx.implode(ctr.x, ctr.y, pick(RCOL.legend), 150 + Math.random() * 120);
      dim.style.opacity = (p * .8).toFixed(3);
      if (now - lastV > 110) { lastV = now; vib(Math.round(8 + p * 55)); }
      if (p > beat) { beat += .25; sfx.heartbeat(p); }
      if (p >= 1) break;
      await sleep(16);
    }
    ch.stop(); card.style.transform = '';
    // 2. blackout + stille
    k.setRays(''); k.setGlow('', false); dim.style.opacity = '1';
    await sleep(RM ? 0 : 420); if (k.isDead()) return;
    // 3. knall
    card.style.transition = '';
    dim.style.transition = 'opacity 1.4s ease-out'; dim.style.opacity = '0';
    k.flash('gold'); sfx.entfall(); k.shake(true); vib([320, 80, 220, 80, 420]);
    card.classList.add('spinup');
    slot.classList.remove('lift'); void slot.offsetWidth; slot.classList.add('pop');
    ['#ffb020', '#ffffff', '#ffe08a', '#ff7a1a', '#ffffff'].forEach((col, i) => k.ring(col, i * 130));
    fx.burst(ctr.x, ctr.y, RCOL.legend, 280, 19);
    fx.rain(['#ffb020', '#ffe08a', '#ff9f0a', '#ffffff'], 200);
    k.setRays('legend fast'); k.setGlow('#ffb020', true);
    k.bigText('Freistunde!', 'gold big', 3200);
    setTimeout(() => { if (!k.isDead()) k.bigText(c.l1, 'sub', 2600); }, 650);
    setTimeout(() => { if (!k.isDead()) { k.shake(); fx.burst(ctr.x, ctr.y, RCOL.legend, 120, 13); sfx.legend(); } }, 1100);
    // 4. nachglühen
    const e0 = performance.now();
    while (performance.now() - e0 < (RM ? 0 : 1700)) {
      if (k.isDead()) return;
      fx.ember(ctr.x, ctr.y + 60, pick(RCOL.legend));
      await sleep(40);
    }
    setTimeout(() => dim.remove(), 1500);
  },

  async reveal(c, slot, k) {
    const card = slot.firstElementChild, rk = RANK[c.rar];
    if (c.tag === 'Entfall') return this.entfall(c, slot, k);
    if (rk >= 3) {
      slot.classList.add('charge');
      k.setGlow(c.rar === 'myth' ? '#c084fc' : '#ffb020', true);
      k.setRays(c.rar === 'myth' ? 'myth' : 'legend');
      sfx.swell(c.rar === 'myth'); vib([20, 20, 20, 20, 20, 20]);
      const ctr = k.center(), t0 = performance.now(), dur = c.rar === 'myth' ? 1000 : 600;
      while (performance.now() - t0 < dur) {
        if (k.isDead()) return;
        fx.spark(ctr.x, ctr.y, c.rar === 'myth' ? pick(HOLO) : '#ffe08a', 220);
        await sleep(30);
      }
      slot.classList.remove('charge');
    } else if (rk === 2) {
      k.setGlow('#4c8dff', true);
    }
    card.classList.add('up'); sfx.flip();
    await sleep(240); if (k.isDead()) return;
    const ctr = k.center();
    slot.classList.remove('pop'); void slot.offsetWidth;
    if (c.rar === 'common') { sfx.common(); vib(10); return; }
    slot.classList.add('pop');
    if (c.rar === 'unc') { sfx.unc(); fx.burst(ctr.x, ctr.y, RCOL.unc, 26, 6); vib(20); }
    if (c.rar === 'rare') { sfx.rare(); k.setRays('rare'); k.ring('#4c8dff'); fx.burst(ctr.x, ctr.y, RCOL.rare, 60, 9); vib([30, 30, 60]); }
    if (c.rar === 'legend') {
      sfx.legend(); k.shake(); k.ring('#ffb020'); k.ring('#fff', 150);
      fx.burst(ctr.x, ctr.y, RCOL.legend, 130, 13); k.bigText(c.tag === 'Entfall' ? 'Freistunde!' : 'Legendär', 'gold'); vib([60, 40, 120]);
    }
    if (c.rar === 'myth') {
      k.flash(); sfx.myth(); k.shake(true);
      HOLO.slice(0, 4).forEach((col, i) => k.ring(col, i * 110));
      fx.burst(ctr.x, ctr.y, HOLO, 240, 16); fx.rain(HOLO, 140);
      k.bigText(c.tag === 'EVA' ? 'EVA!' : 'Mythisch');
      vib([100, 50, 100, 50, 300]);
    }
  },
};

/* ================= actions ================= */
async function openDay(d, chain) {
  const { W } = ensureWeek();
  if (S.opened.includes(d)) return;
  if (!SRV || SRV._wk !== W.key) await sync();
  if (!SRV) { toast('Keine Daten', 'Der Server ist gerade nicht erreichbar.', true); return; }
  const L = resolve(SRV, d);
  const cards = L.length ? L.map(x => lessonCard(x)) : [{ rar: 'legend', num: '–', tt: 'Schulfrei', l1: 'Heute kein Unterricht', l2: '', tag: 'Frei', c: '#ffb020', sym: '' }];
  const xp = 10 + cards.filter(c => c.rar === 'myth').length * 40 + cards.filter(c => c.rar === 'legend').length * 15 + cards.filter(c => c.rar === 'rare').length * 5;
  const rest = [0, 1, 2, 3, 4].filter(x => x !== d && !S.opened.includes(x));
  const r = await Pack.open({
    kind: 'day', p1: PACKC[d][0], p2: PACKC[d][1], label: DS[d], name: DAYS[d], packSub: `${dm(addDays(W.ws, d))} · ${cards.length} ${cards.length === 1 ? 'Karte' : 'Karten'}`,
    title: `${DAYS[d]}-Pack`, sub: `KW ${W.kw}`, cards, xp, nextLabel: chain && rest.length ? `${DS[rest[0]]}-Pack` : '',
  });
  if (!r) return;
  S.opened.push(d); S.seen[d] = L; S.sel = d;
  cards.forEach(c => S.pulls[c.rar]++);
  if (cards.some(c => c.rar === 'myth')) badge('eva');
  if (S.opened.length === 5) badge('week');
  save(); render(); gainXP(xp, r.origin);
  if (r.next && rest.length) { await sleep(350); openDay(rest[0], true); }
}

async function openUpdate() {
  if (!S.upd) return;
  const items = S.upd.items, cards = items.map(x => lessonCard(x.L, x.from));
  const r = await Pack.open({ kind: 'update', p1: '#2b2b33', p2: '#060608', label: 'Update', name: 'Inhalt unbekannt', packSub: 'Gedrückt halten', title: 'Update-Pack', sub: 'Dein Stundenplan hat sich verändert', cards, xp: 25 });
  if (!r) return;
  items.forEach(x => {
    const a = S.seen[x.d]; if (!a) return;
    const i = a.findIndex(y => y.h === x.L.h);
    if (i >= 0) a[i] = x.L; else { a.push(x.L); a.sort((p, q) => p.h - q.h); }
    S.sel = x.d;
  });
  cards.forEach(c => S.pulls[c.rar]++);
  if (cards.some(c => c.rar === 'myth')) badge('eva');
  S.upd = null; badge('update'); save(); render(); gainXP(25, r.origin);
  try { navigator.clearAppBadge && navigator.clearAppBadge(); } catch (e) {}
}

function statCards(srv) {
  const st = srv && srv.stats, all = Object.values(S.seen).flat();
  const ent = Object.values(S.seen).reduce((a, L) => a + freeCount(L), 0), eva = all.filter(x => x.type === 'eva').length;
  const hT = S.hw.length, hD = S.hw.filter(h => h.done).length, q = hT ? Math.round(hD / hT * 100) : 0;
  const mk = (big, tt, l1, rar, tag, top) => ({ stat: true, big: String(big), tt, l1, rar, tag: tag || RAR[rar], top });
  return [
    ...(st ? [mk(st.fehl, 'Fehlstunden', 'dieses Halbjahr', st.fehl === 0 ? 'myth' : st.fehl <= 5 ? 'rare' : st.fehl <= 15 ? 'unc' : 'common', st.fehl === 0 ? 'Perfekt' : null, 'Anwesenheit'),
    mk(st.unent, 'Unentschuldigt', st.unent === 0 ? 'Weiße Weste' : 'bitte nachreichen', st.unent === 0 ? 'legend' : 'common', null, 'Fehlzeiten'),
    mk(st.versp, 'Verspätungen', 'dieses Halbjahr', st.versp === 0 ? 'legend' : st.versp <= 2 ? 'unc' : 'common', null, 'Pünktlichkeit')] : []),
    mk(ent, 'Freistunden', 'Lücken + Entfall, diese Woche', ent >= 2 ? 'legend' : ent ? 'rare' : 'common', null, 'Entfall'),
    mk(eva, 'EVA-Stunden', 'diese Woche', eva ? 'myth' : 'common', null, 'EVA'),
    mk(q + '%', 'Quest-Quote', `${hD} von ${hT} erledigt`, q === 100 ? 'legend' : q >= 70 ? 'rare' : q >= 40 ? 'unc' : 'common', null, 'Hausaufgaben'),
  ];
}
async function openStats() {
  const srv = SRV, cards = statCards(srv);
  const r = await Pack.open({ kind: 'stats', p1: '#22d3ee', p2: '#0b3d52', label: 'Stats', name: 'Deine Zahlen', packSub: `${cards.length} Karten`, title: 'Stats-Pack', sub: 'Fehlstunden, Entfall, Quests', cards, xp: 15 });
  if (!r) return;
  S.statsCards = cards; S.statsKey = JSON.stringify((srv && srv.stats) || null); S.statsPending = false;
  if (srv && srv.stats && srv.stats.fehl === 0) badge('perfect');
  save(); render(); gainXP(15, r.origin);
}

/* ================= sync + notifications ================= */
async function notify(title, body) {
  toast(title, body, true); vib([80, 40, 160]);
  try { navigator.setAppBadge && navigator.setAppBadge(1); } catch (e) {}
  if (!S.notif || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
    const o = { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'pack', renotify: true, vibrate: [80, 40, 160], data: { url: './#woche' } };
    if (reg) await reg.showNotification(title, o); else new Notification(title, o);
  } catch (e) {}
}

let syncing = false, lastSync = 0;
function mergeRemote(srv) {
  if (!real()) return;
  for (const e of srv.exams || []) {
    const id = `sm:${e.date}:${e.n}`;
    if (!S.exams.some(x => x.id === id)) S.exams.push({ id, k: null, n: e.n, t: e.time ? `Klausur · ${e.time}` : 'Klausur', date: e.date });
  }
  for (const h of srv.homework || []) {
    const id = h.id != null ? `sm:hw:${h.id}` : `sm:${h.given || h.due}:${h.n}:${h.t}`;
    const old = S.hw.find(x => x.id === id);
    if (old) { old.t = h.t; old.n = h.n; old.due = h.due; }
    else S.hw.push({ id, k: null, n: h.n, t: h.t, due: h.due, done: false });
  }
}
async function sync() {
  if (syncing) return; syncing = true;
  try {
    const { W } = ensureWeek();
    let srv;
    try { srv = await Source.fetch(W); }
    catch (e) {
      if (e.auth) { S.api.token = null; save(); render(); toast('Bitte neu anmelden', 'Deine Schulmanager-Sitzung ist abgelaufen.', true); }
      return;
    }
    if (!srv) return;
    lastSync = Date.now();
    srv._wk = W.key; SRV = srv;
    if (real()) LS.set('sp.real', srv);
    const items = [];
    for (const d of S.opened) {
      const now = resolve(srv, d), old = S.seen[d] || [];
      const hs = new Set([...now.map(x => x.h), ...old.map(x => x.h)]);
      for (const h of hs) {
        const L = now.find(x => x.h === h), o = old.find(x => x.h === h);
        if (!L && o && o.type !== 'entfall') items.push({ d, from: o.type, L: { ...o, type: 'entfall' } });
        else if (L && (!o || o.type !== L.type || o.t !== L.t || o.r !== L.r || o.k !== L.k)) items.push({ d, from: o ? o.type : 'normal', L });
      }
    }
    const id = x => `${x.d}-${x.L.h}-${x.L.type}-${x.L.k}-${x.L.t}-${x.L.r}`;
    const prev = new Set(((S.upd && S.upd.items) || []).map(id));
    const fresh = items.filter(x => !prev.has(id(x)));
    S.upd = items.length ? { items } : null;
    if (fresh.length) notify('Neues Pack wartet', 'Irgendwas hat sich geändert. Reiß das Pack auf, um zu sehen was.');

    mergeRemote(srv);
    const sk = JSON.stringify(srv.stats || null);
    if (S.statsKey !== sk && !S.statsPending) {
      S.statsPending = true;
      if (S.statsKey) notify('Neues Stats-Pack', 'Deine Zahlen haben sich bewegt. Öffne das Pack.');
    }
    save(); render(); checkExams();
  } finally { syncing = false; }
}

function simulate(kind) {
  const srv = LS.get('sp.server', null); if (!srv) return;
  if (kind === 'fehl') { srv.stats.fehl++; LS.set('sp.server', srv); closeSheet(); toast('Server-Änderung geplant', 'Kommt in 2 Sekunden …'); setTimeout(sync, 2000); return; }
  const cand = [];
  for (const d of S.opened) PLAN[d].forEach((_, i) => { const key = `${d}-${i + 1}`; if (!srv.ch[key]) cand.push(key); });
  if (!cand.length) { toast('Erst ein Tages-Pack öffnen', 'Änderungen an geöffneten Tagen kommen als Update-Pack.'); return; }
  const key = pick(cand);
  srv.ch[key] = kind === 'eva' ? { type: 'eva', note: 'Aufgaben im Moodle' } : kind === 'vertretung' ? { type: 'vertretung', t: pick(['Hr. Yilmaz', 'Fr. Becker', 'Hr. Schulz']) } : { type: 'entfall' };
  LS.set('sp.server', srv);
  closeSheet(); toast('Server-Änderung geplant', 'Kommt in 2 Sekunden …');
  setTimeout(sync, 2000);
}

/* ================= render ================= */
function rowHTML(L, i) {
  const rar = rarOf(L.type), c = lessonCard(L), s = { n: nameOf(L.k, L.n), c: colorOf(L.k) };
  const evaNote = L.note && !/^eva$/i.test(L.note.trim()) ? L.note : '';
  const meta = L.type === 'eva' ? ['EVA', L.t, evaNote].filter(Boolean).join(' · ') : L.type === 'entfall' ? 'Entfällt · frei' : c.l1;
  const tag = L.type === 'normal' ? L.r : c.tag;
  const hw = hwFor(L);
  const inner = `<div class="h"><b>${L.h}</b><small>${esc(L.ts || T0[L.h - 1] || '')}</small></div><div class="mid"><div class="s"><i></i><span>${esc(s.n)}</span>${hw.length ? `<em class="ha" title="Hausaufgabe fällig">HA</em>` : ''}</div><div class="m">${esc(meta)}</div></div>${tag ? `<span class="tag">${esc(tag)}</span>` : '<span></span>'}`;
  return rar === 'myth' ? `<div class="row myth" style="--c:${s.c};--i:${i}"><div class="in">${inner}</div></div>` : `<div class="row ${rar}" style="--c:${s.c};--i:${i}">${inner}</div>`;
}

function freeRowHTML(h, i) {
  return `<div class="row free" style="--i:${i}"><div class="h"><b>${h}</b><small>${esc(hourTime(h)[0])}</small></div><div class="mid"><div class="s"><span>Freistunde</span></div><div class="m">keine Stunde im Plan</div></div><span class="tag">Frei</span></div>`;
}
function dayRows(L) {
  const items = [...L.map(x => ({ h: x.h, L: x })), ...gaps(L).map(h => ({ h }))].sort((a, b) => a.h - b.h);
  return items.map((x, i) => x.L ? rowHTML(x.L, i) : freeRowHTML(x.h, i)).join('');
}
/* Hausaufgaben, die an diesem Tag in diesem Fach fällig sind */
function dayDate(d) { return ymd(addDays(curWeek().ws, d)); }
const sameSubj = (h, L) => { const a = String(nameOf(h.k, h.n)).toLowerCase(), b = String(nameOf(L.k, L.n)).toLowerCase(); return a === b || (L.k && String(h.n || '').toLowerCase() === String(L.k).toLowerCase()); };
function hwFor(L) { if (L.d == null) return []; const ds = dayDate(L.d); return S.hw.filter(h => h.due === ds && sameSubj(h, L)); }
function hwDayHTML(d) {
  const ds = dayDate(d), list = S.hw.filter(h => h.due === ds);
  if (!list.length) return '';
  return `<div class="dayhd"><h3>Hausaufgaben</h3><span class="kick">fällig ${DAYS[d]}</span></div>
    <div class="qs hwday">${list.map(h => `<button class="hwi${h.done ? ' done' : ''}" data-hw="${esc(h.id)}"><span class="ck"><svg><use href="#i-quest"/></svg></span><span><b style="--c:${colorOf(h.k || h.n)}">${esc(nameOf(h.k, h.n))}</b><span>${esc(h.t)}</span></span></button>`).join('')}</div>`;
}

function renderWeek() {
  const { W } = ensureWeek(), v = $('#v-woche'), ti = todayIdx(W);
  const sealed = [0, 1, 2, 3, 4].filter(d => !S.opened.includes(d));
  if (S.sel == null || !S.opened.includes(S.sel)) S.sel = S.opened.includes(ti) ? ti : (S.opened.length ? S.opened[S.opened.length - 1] : null);
  let h = `<div class="hd"><div><div class="kick">KW ${W.kw} · ${dm(W.ws)} – ${dm(addDays(W.ws, 4))}</div><h1>${sealed.length ? 'Wochen-Drop' : 'Deine Woche'}</h1></div></div>`;
  if (S.upd) h += `<button class="upd" id="openUpd"><span class="up"></span><span><b>Etwas hat sich geändert</b><span>Update-Pack · tippen zum Öffnen</span></span></button>`;
  if (sealed.length) {
    const n = sealed.length;
    h += `<div class="drop"><div class="fan">${sealed.map((d, i) => `<div class="fp" style="--rot:${(i - (n - 1) / 2) * 12}deg;--i:${i};--p1:${PACKC[d][0]};--p2:${PACKC[d][1]};z-index:${i}">${DS[d]}</div>`).join('')}</div>
      <h2>${n === 5 ? '5 Packs für diese Woche' : n === 1 ? '1 Pack wartet noch' : `${n} Packs warten noch`}</h2>
      <p>Ein Pack pro Tag, jede Stunde eine Karte. Irgendwo könnte EVA stecken.</p>
      <button class="btn wide" id="openNext">${n > 1 ? `Alle öffnen · ab ${DAYS[sealed[0]]}` : `${DAYS[sealed[0]]}-Pack öffnen`}</button></div>`;
  }
  h += `<div class="shelf">${[0, 1, 2, 3, 4].map(d => {
    const op = S.opened.includes(d), dt = addDays(W.ws, d);
    const cls = ['mini', op ? 'open' : 'sealed', d === ti ? 'today' : '', op && S.sel === d ? 'sel' : ''].join(' ');
    const dots = op ? `<span class="dots">${[...S.seen[d].map(L => ({ h: L.h, c: rarOf(L.type) })), ...gaps(S.seen[d]).map(h => ({ h, c: 'free' }))].sort((a, b) => a.h - b.h).map(x => `<i class="${x.c}"></i>`).join('')}</span>` : '';
    return `<button class="${cls}" data-day="${d}" style="--i:${d};--p1:${PACKC[d][0]};--p2:${PACKC[d][1]}" aria-label="${DAYS[d]}${op ? '' : ', versiegelt'}"><span class="d">${DS[d]}</span><span class="n">${dm(dt)}</span>${dots}</button>`;
  }).join('')}</div>`;
  if (S.sel != null) {
    const L = S.seen[S.sel].map(x => ({ ...x, d: S.sel })), spec = L.filter(x => x.type !== 'normal').length, fr = freeCount(L);
    if (!L.length) h += `<div class="sealedNote" style="margin-top:18px"><b>Schulfrei</b>${DAYS[S.sel]} hat keinen Unterricht.</div>`;
    else h += `<div class="dayhd"><h3>${DAYS[S.sel]}</h3><span class="kick">${L.length} Stunden${spec ? ` · ${spec} besondere` : ''}${fr ? ` · ${fr} frei` : ''}</span></div><div class="rows">${dayRows(L)}</div>`;
    h += hwDayHTML(S.sel);
  } else {
    h += `<div class="sealedNote" style="margin-top:18px"><b>Noch alles versiegelt</b>Öffne dein erstes Pack, um den Stundenplan zu sehen.</div>`;
  }
  const stand = real() ? `Schulmanager${SRV && SRV.fetched ? ` · Stand ${esc(SRV.fetched.slice(11, 16))}` : ''}` : 'Beispieldaten';
  h += `<p class="kick" style="text-align:center;margin-top:22px;font-weight:500">${stand}</p>`;
  v.innerHTML = h;
}

function dueLabel(s) {
  const n = Math.round((parseYmd(s) - today()) / 864e5);
  if (n < 0) return ['überfällig', 'late'];
  if (n === 0) return ['heute', 'soon'];
  if (n === 1) return ['morgen', 'soon'];
  return [`in ${n} Tagen`, ''];
}
const hwXP = h => { const n = Math.round((parseYmd(h.due) - today()) / 864e5); return n < 0 ? 20 : n >= 2 ? 70 : 50; };
function qHTML(h) {
  const s = { n: nameOf(h.k, h.n), c: colorOf(h.k || h.n) }, [dl, dc] = dueLabel(h.due);
  return `<div class="q${h.done ? ' done' : ''}" data-q="${esc(h.id)}"><button class="ck" aria-label="${h.done ? 'Als offen markieren' : 'Erledigt'}"><svg><use href="#i-quest"/></svg></button>
    <div><div class="t">${esc(h.t)}</div><div class="sub"><span class="chip" style="--c:${s.c}">${esc(s.n)}</span>${h.done ? '<span>erledigt</span>' : `<span class="due ${dc}">${dl}</span>`}</div></div>
    <span class="xp">${h.done ? `+${h.xp || 0}` : `+${hwXP(h)}`} XP</span></div>`;
}
function examHTML(x) {
  const n = daysTo(x.date), s = { n: nameOf(x.k, x.n), c: colorOf(x.k || x.n) };
  const cls = n < 0 ? 'past' : n <= 3 ? 'hot' : n <= 7 ? 'warn' : '';
  const cd = n < 0 ? 'vorbei' : n === 0 ? 'Heute' : n === 1 ? '1<small>Tag</small>' : `${n}<small>Tage</small>`;
  const meter = Math.max(4, Math.min(100, (1 - n / 21) * 100));
  return `<div class="ex ${cls}" style="--c:${s.c}"><button class="del" data-delex="${esc(x.id)}" aria-label="Klausur löschen"><svg><use href="#i-x"/></svg></button>
    <div class="cd">${cd}</div><div class="et">${esc(s.n)}</div><div class="ed">${esc(x.t)} · ${dm(parseYmd(x.date))}</div>
    <div class="meter"><i style="width:${meter}%"></i></div></div>`;
}
function addExam() {
  const keys = Object.keys(SUB);
  openSheet(`<h2>Neue Klausur</h2>
    <form id="ef">
      <div class="fld"><label>Fach</label><div class="chips" id="ek">${keys.map((k, i) => `<button type="button" data-k="${k}" class="${i ? '' : 'on'}">${esc(SUB[k].n)}</button>`).join('')}</div></div>
      <div class="fld"><label for="et">Thema</label><input id="et" placeholder="z. B. Klausur Analysis" autocomplete="off"></div>
      <div class="fld"><label for="ed">Datum</label><input id="ed" type="date" required value="${ymd(addDays(today(), 7))}"></div>
      <button class="btn wide" type="submit">Countdown starten</button>
    </form>`);
  let k = keys[0];
  $('#ek').onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; k = b.dataset.k; document.querySelectorAll('#ek button').forEach(x => x.classList.toggle('on', x === b)); };
  $('#ef').onsubmit = e => {
    e.preventDefault();
    const date = $('#ed').value; if (!date) return;
    S.exams.push({ id: Date.now(), k, t: $('#et').value.trim() || 'Klausur', date }); save(); closeSheet(); renderQuests(); checkExams(); sfx.unc();
  };
}
const EX_STEPS = [14, 7, 3, 1, 0];
function checkExams() {
  for (const x of S.exams) {
    const n = daysTo(x.date); if (n < 0) continue;
    const step = EX_STEPS.filter(s => n <= s).pop();
    if (step == null) continue;
    const key = `${x.id}-${step}`;
    if (S.examNote[key]) continue;
    S.examNote[key] = 1;
    const s = nameOf(x.k, x.n);
    notify(n === 0 ? `${s}: heute ist Klausur` : `${s}-Klausur in ${n === 1 ? '1 Tag' : n + ' Tagen'}`, n <= 3 ? 'Jetzt wird’s ernst. Viel Erfolg beim Lernen.' : `${x.t} am ${dm(parseYmd(x.date))}`);
  }
  save(); renderHud();
}

/* ================= glücksrad ================= */
const WHEEL = [
  ['+20 XP', 20, '#6c5cff', 16], ['Niete', 0, '#2a2f42', 14], ['+50 XP', 50, '#0ea5c6', 14], ['Doppel-XP', -1, '#e0449f', 10],
  ['+30 XP', 30, '#d9850b', 16], ['Niete', 0, '#2a2f42', 14], ['+100 XP', 100, '#2f6fe0', 10], ['Jackpot', 250, '#e23345', 6],
];
async function openWheel() {
  sfx.unlock();
  const used = S.wheelDay === ymd(today());
  const ov = $('#ov'); ov.hidden = false; ov.className = 'ov'; document.body.style.overflow = 'hidden';
  const seg = 360 / WHEEL.length;
  const bg = `conic-gradient(${WHEEL.map((w, i) => `${w[2]} ${i * seg}deg ${(i + 1) * seg}deg`).join(',')})`;
  ov.innerHTML = `<div class="stage" id="stg"><div class="rays" id="rays"></div>
    <div class="ttl"><b>Glücksrad</b><span>Einmal pro Tag</span></div>
    <button class="icon close" id="wX" aria-label="Schließen"><svg><use href="#i-x"/></svg></button>
    <div style="display:grid;justify-items:center;gap:26px">
      <div class="wheelWrap"><div class="ptr"></div><div class="wheel" id="wh" style="background:${bg}">${WHEEL.map((w, i) => `<span style="transform:rotate(${i * seg + seg / 2 - 90}deg)">${esc(w[0])}</span>`).join('')}</div><div class="hub">Spin</div></div>
      <div class="wres" id="wres"></div>
      <button class="btn" id="wGo"${used ? ' disabled style="opacity:.5"' : ''}>${used ? 'Morgen wieder' : 'Drehen'}</button>
    </div></div>`;
  const close = () => { ov.hidden = true; ov.innerHTML = ''; document.body.style.overflow = ''; renderQuests(); };
  $('#wX').onclick = close;
  if (used) return;
  $('#wGo').onclick = async () => {
    const go = $('#wGo'); go.disabled = true; go.style.opacity = .5;
    S.wheelDay = ymd(today()); save();
    let r = Math.random() * WHEEL.reduce((a, w) => a + w[3], 0), idx = 0;
    while (r >= WHEEL[idx][3]) { r -= WHEEL[idx][3]; idx++; }
    const wh = $('#wh'), target = 360 * 7 - (idx * seg + seg / 2) + (Math.random() - .5) * seg * .7;
    sfx.whoosh(); wh.style.transform = `rotate(${target}deg)`;
    let lastSeg = -1, t0 = performance.now();
    const tick = () => {
      if (ov.hidden) return;
      const m = getComputedStyle(wh).transform; let ang = 0;
      if (m && m !== 'none') { const v = m.match(/matrix\(([^)]+)\)/); if (v) { const [a, b] = v[1].split(',').map(Number); ang = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360; } }
      const sNow = Math.floor(ang / seg);
      if (sNow !== lastSeg) { lastSeg = sNow; sfx.flip(); vib(5); }
      if (performance.now() - t0 < 5300) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    await sleep(5400); if (ov.hidden) return;
    const w = WHEEL[idx], res = $('#wres'), c = { x: innerWidth / 2, y: innerHeight * .42 };
    res.textContent = w[1] === 0 ? 'Niete. Morgen wieder.' : w[1] === -1 ? 'Doppel-XP!' : w[0] === 'Jackpot' ? 'Jackpot! +250 XP' : w[0];
    if (w[1] === 0) { sfx.common(); }
    else if (w[0] === 'Jackpot') { sfx.myth(); fx.burst(c.x, c.y, HOLO, 220, 15); fx.rain(HOLO, 140); vib([100, 50, 300]); $('#rays').className = 'rays on myth'; }
    else { sfx.rare(); fx.burst(c.x, c.y, [w[2], '#fff'], 90, 11); vib([40, 30, 80]); $('#rays').className = 'rays on legend'; }
    if (w[1] === -1) { S.dbl = true; save(); }
    if (w[1] > 0) { const rr = res.getBoundingClientRect(); setTimeout(() => gainXP(w[1], { x: rr.left + rr.width / 2, y: rr.top + rr.height / 2 }), 400); }
    go.textContent = 'Fertig'; go.disabled = false; go.style.opacity = 1; go.onclick = close;
  };
}

function renderQuests() {
  const v = $('#v-quests'), L = lvl(S.xp);
  const open = S.hw.filter(h => !h.done).sort((a, b) => a.due.localeCompare(b.due));
  const done = S.hw.filter(h => h.done).slice(-6).reverse();
  v.innerHTML = `<div class="hd"><div><div class="kick">Hausaufgaben</div><h1>Quests</h1></div></div>
    <div class="lvcard"><div class="big"><b>Lv ${L.l}</b><span>${S.xp} XP gesamt</span></div>
      <div class="bar"><i style="width:${(L.cur / L.need * 100).toFixed(1)}%"></i></div>
      <div class="meta"><span>${L.cur} / ${L.need} XP</span><span>noch ${L.need - L.cur} bis Lv ${L.l + 1}</span></div></div>
    <button class="wheelCard${S.wheelDay === ymd(today()) ? ' used' : ''}" id="openWheel"><span class="mw"></span><span><b>Glücksrad</b><span>${S.wheelDay === ymd(today()) ? 'Heute schon gedreht · morgen wieder' : S.dbl ? 'Doppel-XP aktiv · einmal pro Tag drehen' : 'Einmal pro Tag drehen'}</span></span></button>
    <div class="h2">Klausuren <small>Countdown</small></div>
    <div class="exams">${S.exams.slice().sort((a, b) => a.date.localeCompare(b.date)).map(examHTML).join('')}<button class="exadd" id="addEx">+ Klausur</button></div>
    <div class="h2">Offen <small>${S.dbl ? 'nächste Quest doppelt XP' : 'früh erledigt = mehr XP'}</small></div>
    ${real() && SRV && SRV.hwRaw === 0 ? '<p class="note" style="margin:-4px 2px 10px">Schulmanager hat gerade keine Hausaufgaben für dich eingetragen.</p>' : ''}
    <div class="qs">${open.length ? open.map(qHTML).join('') : '<div class="empty">Alles erledigt. Keine offenen Quests.</div>'}</div>
    ${done.length ? `<div class="h2">Erledigt</div><div class="qs">${done.map(qHTML).join('')}</div>` : ''}
    <button class="fab" id="addQ" aria-label="Quest hinzufügen"><svg><use href="#i-plus"/></svg></button>`;
}

function renderStats() {
  const v = $('#v-stats');
  const tot = Object.values(S.pulls).reduce((a, b) => a + b, 0) || 1;
  let h = `<div class="hd"><div><div class="kick">Halbjahr</div><h1>Stats</h1></div></div>`;
  if (S.statsPending) {
    h += `<div class="statPack"><div class="sp">Stats</div><h2>Neues Stats-Pack</h2><p>Fehlstunden, Verspätungen, Entfall und Quests</p><button class="btn" id="openStats">Pack öffnen</button></div>`;
  }
  if (S.statsCards) {
    h += `<div class="h2">Deine Karten <small>letztes Stats-Pack</small></div><div class="sgrid">${S.statsCards.map((c, i) => cardHTML(c, true, i)).join('')}</div>`;
  }
  h += `<div class="h2">Pulls <small>${Object.values(S.pulls).reduce((a, b) => a + b, 0)} Karten gezogen</small></div>
    <div class="rows">${['myth', 'legend', 'rare', 'unc', 'common'].map(r => `<div class="pullrow"><span>${RAR[r]}</span><div class="pbar"><i class="${r}" style="width:${Math.max(S.pulls[r] ? 3 : 0, S.pulls[r] / tot * 100)}%"></i></div><b>${S.pulls[r]}</b></div>`).join('')}</div>
    <div class="h2">Abzeichen <small>${Object.keys(S.badges).length} von ${BADGES.length}</small></div>
    <div class="badges">${BADGES.map(b => `<div class="bdg${S.badges[b[0]] ? ' on' : ''}"><div><span class="ic"><svg><use href="#${b[2]}"/></svg></span>${b[1]}</div></div>`).join('')}</div>`;
  v.innerHTML = h;
}

function renderHud() {
  const L = lvl(S.xp);
  $('#lvlNum').textContent = L.l;
  $('#lvlArc').style.strokeDashoffset = (106.8 * (1 - L.cur / L.need)).toFixed(1);
  $('#streak b').textContent = S.streak.n;
  const { W } = ensureWeek();
  $('#dotW').classList.toggle('on', !!S.upd || S.opened.length < 5);
  $('#dotS').classList.toggle('on', !!S.statsPending);
  $('#dotQ').classList.toggle('on', S.hw.some(h => !h.done && daysTo(h.due) <= 1) || S.exams.some(x => { const n = daysTo(x.date); return n >= 0 && n <= 3; }));
  if (S.streak.n >= 7) badge('streak7');
}

function render() {
  renderHud();
  if (S.tab === 'woche') renderWeek();
  if (S.tab === 'quests') renderQuests();
  if (S.tab === 'stats') renderStats();
}

function go(tab) {
  if (!['woche', 'quests', 'stats'].includes(tab)) tab = 'woche';
  S.tab = tab; save();
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === tab));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + tab));
  if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
  render();
  scrollTo({ top: 0 });
}

/* ================= sheets ================= */
function openSheet(html) {
  const sh = $('#sheet'); sh.hidden = false;
  sh.innerHTML = `<div class="pnl"><div class="grab"></div>${html}</div>`;
  return sh;
}
function closeSheet() { const sh = $('#sheet'); sh.hidden = true; sh.innerHTML = ''; }
$('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });

let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);

function settings() {
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const inst = standalone() ? '<div class="it">App installiert<small>läuft als eigene App</small></div>'
    : installEvt ? '<button class="it" id="sInstall">App installieren<small>auf den Homescreen</small></button>'
    : isIOS ? '<div class="it"><span>App installieren<small>Safari: Teilen, dann „Zum Home-Bildschirm“</small></span></div>'
    : '<div class="it"><span>App installieren<small>im Browsermenü „App installieren“ wählen</small></span></div>';
  openSheet(`<h2>Einstellungen</h2>
    <div class="grp">${inst}</div>
    <div class="grp">
      <button class="it" id="sNotif"><span>Benachrichtigungen<small>${perm === 'denied' ? 'im Browser blockiert' : perm === 'unsupported' ? 'auf diesem Gerät nicht verfügbar' : 'neues Pack, ohne zu verraten was drin ist'}</small></span><i class="sw${S.notif && perm === 'granted' ? ' on' : ''}"></i></button>
      <button class="it" id="sMute"><span>Sound<small>Effekte beim Öffnen</small></span><i class="sw${S.mute ? '' : ' on'}"></i></button>
      <button class="it" id="sCalm"><span>Ruhiger Modus<small>weniger Bewegung, kurze Animationen</small></span><i class="sw${S.calm ? ' on' : ''}"></i></button>
    </div>
    <div class="lbl">Schulmanager</div>
    <div class="grp">${real()
      ? `<div class="it"><span>Angemeldet<small>${esc(S.api.email)}</small></span></div>
         <button class="it" id="sSync">Jetzt aktualisieren<small>${SRV && SRV.fetched ? `Stand ${esc(SRV.fetched.slice(11, 16))} · Server fragt höchstens alle 10 Min.` : 'noch keine Daten'}</small></button>
         <button class="it" id="sOut" style="color:var(--red)">Abmelden</button>`
      : `<button class="it" id="sLogin">Mit Schulmanager anmelden<small>${S.api && S.api.email ? 'Sitzung abgelaufen, bitte neu anmelden' : 'echter Stundenplan statt Beispieldaten'}</small></button>`}</div>
    ${real() ? '' : `<div class="lbl">Demo: so fühlt sich eine Änderung an</div>
    <div class="grp">
      <button class="it" data-sim="entfall">Entfall simulieren<small>kommt als Update-Pack</small></button>
      <button class="it" data-sim="eva">EVA simulieren<small>mythische Karte im Update-Pack</small></button>
      <button class="it" data-sim="vertretung">Vertretung simulieren</button>
      <button class="it" data-sim="fehl">Fehlstunde eintragen<small>kommt als Stats-Pack</small></button>
      <button class="it" id="sWheel">Glücksrad freischalten<small>nochmal drehen</small></button>
      <button class="it" id="sWeek">Nächste Woche<small>neuer Wochen-Drop mit 5 Packs</small></button>
      <button class="it" id="sReset" style="color:var(--red)">Alles zurücksetzen</button>
    </div>
    <p class="note">Ohne Anmeldung sind alle Stunden, Lehrer und Zahlen Beispieldaten.</p>`}`);
  const sh = $('#sheet');
  sh.querySelectorAll('[data-sim]').forEach(b => b.onclick = () => simulate(b.dataset.sim));
  const inB = $('#sInstall');
  if (inB) inB.onclick = async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; closeSheet(); };
  $('#sMute').onclick = () => { S.mute = !S.mute; save(); $('#sMute .sw').classList.toggle('on', !S.mute); if (!S.mute) sfx.check(); };
  $('#sCalm').onclick = () => { S.calm = !S.calm; save(); location.reload(); };
  $('#sNotif').onclick = async () => {
    if (!('Notification' in window)) return toast('Nicht verfügbar', isIOS ? 'Auf dem iPhone erst die App zum Homescreen hinzufügen.' : 'Dieser Browser kann keine Benachrichtigungen.');
    if (S.notif) { S.notif = false; save(); $('#sNotif .sw').classList.remove('on'); return; }
    const p = await Notification.requestPermission();
    S.notif = p === 'granted'; save();
    $('#sNotif .sw').classList.toggle('on', S.notif);
    if (S.notif) notify('Benachrichtigungen an', 'Du erfährst nur, dass ein Pack wartet. Nicht, was drin ist.');
  };
  const on = (id, fn) => { const b = $(id); if (b) b.onclick = fn; };
  on('#sLogin', loginSheet);
  on('#sSync', async () => { closeSheet(); toast('Aktualisiere …', 'Kann bis zu 30 Sekunden dauern.'); await sync(); });
  on('#sOut', logout);
  if (!$('#sWheel')) return;
  $('#sWheel').onclick = () => { S.wheelDay = null; save(); closeSheet(); go('quests'); };
  $('#sWeek').onclick = () => { S.shift++; save(); closeSheet(); go('woche'); toast('Neue Woche', 'Dein Wochen-Drop ist da.'); sfx.rare(); };
  $('#sReset').onclick = () => { try { localStorage.removeItem('sp.state'); localStorage.removeItem('sp.server'); } catch (e) {} location.reload(); };
}

function loginSheet() {
  const a = S.api || {};
  openSheet(`<h2>Mit Schulmanager anmelden</h2>
    <form id="lf">
      <div class="fld"><label for="lu">Server-Adresse</label><input id="lu" type="url" required value="${esc(a.url || 'http://localhost:8787')}" autocomplete="off"></div>
      <div class="fld"><label for="le">E-Mail oder Benutzername</label><input id="le" required autocomplete="username" value="${esc(a.email || '')}"></div>
      <div class="fld"><label for="lp">Passwort</label><input id="lp" type="password" required autocomplete="current-password"></div>
      <button class="btn wide" id="lgo" type="submit">Anmelden</button>
      <p class="note" id="lmsg">Das Passwort geht nur an diesen Server und von dort an Schulmanager. Gespeichert wird es nirgends.</p>
    </form>`);
  setTimeout(() => { const f = a.email ? $('#lp') : $('#le'); if (f) f.focus(); }, 300);
  $('#lf').onsubmit = async e => {
    e.preventDefault();
    const url = $('#lu').value.trim().replace(/\/+$/, ''), email = $('#le').value.trim(), password = $('#lp').value;
    const b = $('#lgo'), m = $('#lmsg');
    b.disabled = true; b.textContent = 'Melde an … (bis zu 1 Min.)'; m.style.color = '';
    try {
      const r = await fetch(url + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }), signal: AbortSignal.timeout(120000) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : `Fehler ${r.status}`);
      S.api = { url, token: j.token, email: j.email || email };
      S.hw = S.hw.filter(h => typeof h.id !== 'number' || h.id > 5);
      S.exams = S.exams.filter(x => typeof x.id !== 'number' || x.id > 3);
      S.wk = null; S.shift = 0; S.statsKey = null; S.statsCards = null; S.statsPending = false; SRV = null;
      save(); closeSheet(); sfx.rare();
      toast('Angemeldet', 'Hole deinen Stundenplan …');
      go('woche'); await sync();
    } catch (err) {
      m.textContent = err.name === 'TimeoutError' ? 'Keine Antwort vom Server nach 2 Minuten. Bitte noch mal versuchen.' : err.message === 'Failed to fetch' || err.name === 'TypeError' ? 'Server nicht erreichbar. Läuft er, und stimmt die Adresse?' : err.message;
      m.style.color = 'var(--red)'; b.disabled = false; b.textContent = 'Anmelden';
    }
  };
}
async function logout() {
  const a = S.api; closeSheet();
  try { if (a && a.token) await fetch(a.url + '/api/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + a.token } }); } catch (e) {}
  S.api = null; S.wk = null; S.statsKey = null; S.statsCards = null; S.statsPending = false; SRV = null;
  try { localStorage.removeItem('sp.real'); } catch (e) {}
  save(); toast('Abgemeldet', 'Zurück bei den Beispieldaten.'); go('woche'); sync();
}

function addQuest() {
  const keys = Object.keys(SUB);
  openSheet(`<h2>Neue Quest</h2>
    <form id="qf">
      <div class="fld"><label>Fach</label><div class="chips" id="qk">${keys.map((k, i) => `<button type="button" data-k="${k}" class="${i ? '' : 'on'}">${esc(SUB[k].n)}</button>`).join('')}</div></div>
      <div class="fld"><label for="qt">Aufgabe</label><input id="qt" required placeholder="z. B. S. 42, Nr. 1–3" autocomplete="off"></div>
      <div class="fld"><label for="qd">Fällig am</label><input id="qd" type="date" required value="${ymd(addDays(today(), 1))}"></div>
      <button class="btn wide" type="submit">Quest annehmen</button>
    </form>`);
  let k = keys[0];
  $('#qk').onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; k = b.dataset.k; document.querySelectorAll('#qk button').forEach(x => x.classList.toggle('on', x === b)); };
  setTimeout(() => $('#qt') && $('#qt').focus(), 300);
  $('#qf').onsubmit = e => {
    e.preventDefault();
    const t = $('#qt').value.trim(), due = $('#qd').value; if (!t || !due) return;
    S.hw.push({ id: Date.now(), k, t, due, done: false }); save(); closeSheet(); renderQuests(); renderHud(); sfx.unc();
  };
}

function toggleQuest(id, el) {
  const h = S.hw.find(x => String(x.id) === String(id)); if (!h) return;
  const ck = el.querySelector('.ck').getBoundingClientRect(), from = { x: ck.left + ck.width / 2, y: ck.top + ck.height / 2 };
  if (!h.done) {
    h.done = true; h.xp = hwXP(h); h.doneAt = ymd(today());
    if (S.dbl) { h.xp *= 2; S.dbl = false; toast('Doppel-XP eingelöst', `+${h.xp} XP`); }
    if (Math.round((parseYmd(h.due) - today()) / 864e5) >= 2) badge('early');
    if (S.hw.filter(x => x.done).length >= 5) badge('hw5');
    el.classList.add('done', 'pop'); sfx.check(); vib(25);
    fx.burst(from.x, from.y, ['#8b7bff', '#c9c2ff', '#ff8ad8', '#fff'], 36, 7);
    save(); gainXP(h.xp, from);
    setTimeout(renderQuests, 950);
  } else {
    const back = h.xp || 0; h.done = false; delete h.xp; save(); gainXP(-back); renderQuests();
  }
}

/* ================= events ================= */
document.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { sfx.unlock(); go(b.dataset.v); } });
$('#gear').onclick = settings;
$('#lvlBtn').onclick = () => go('quests');
$('#v-woche').addEventListener('click', e => {
  sfx.unlock();
  if (e.target.closest('#openUpd')) return openUpdate();
  if (e.target.closest('#openNext')) { const s = [0, 1, 2, 3, 4].find(d => !S.opened.includes(d)); if (s != null) openDay(s, true); return; }
  const hw = e.target.closest('[data-hw]');
  if (hw) { toggleQuest(hw.dataset.hw, hw); setTimeout(renderWeek, 950); return; }
  const b = e.target.closest('[data-day]'); if (!b) return;
  const d = +b.dataset.day;
  if (!S.opened.includes(d)) openDay(d, false);
  else { S.sel = d; renderWeek(); }
});
$('#v-quests').addEventListener('click', e => {
  if (e.target.closest('#addQ')) return addQuest();
  if (e.target.closest('#openWheel')) return openWheel();
  if (e.target.closest('#addEx')) return addExam();
  const dx = e.target.closest('[data-delex]');
  if (dx) { S.exams = S.exams.filter(x => String(x.id) !== dx.dataset.delex); save(); renderQuests(); renderHud(); return; }
  const ck = e.target.closest('.ck'); if (!ck) return;
  const q = ck.closest('[data-q]'); toggleQuest(q.dataset.q, q);
});
$('#v-stats').addEventListener('click', e => { if (e.target.closest('#openStats')) openStats(); });
addEventListener('hashchange', () => go(location.hash.slice(1)));
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'open') go((e.data.hash || '').replace(/^.*#/, '')); });
}

/* ================= boot ================= */
go(location.hash.slice(1) || S.tab || 'woche');
sync();
setInterval(() => { if (!real() || Date.now() - lastSync > 5 * 60e3) sync(); }, 30000);
}
