import { SEED } from './data.js?v=20261214135740';
import { API_URL, REFRESH_SECONDS } from './config.js?v=20261214135740';

/* ================================================================ state */
const EVENT_DATE = '2026-12-14';
const FIRST_SERVE = 600;
const MATCHES = SEED.matches;
const BY_ID = new Map(MATCHES.map(m => [m.id, m]));
const LAST_END = Math.max(...MATCHES.map(m => m.start + m.dur));
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  teams: SEED.teams.map(t => ({ ...t })),
  res: {},
  connected: false, error: false, updated: null, lastPayload: '',
  seg: read('hbt.seg') || 'M',
  fixSeg: 'all', query: '', teamQuery: '',
  admin: { token: readSession('hbt.tok'), legacyPass: null, filter: 'next', seg: 'all', q: '' },
  pending: new Map(),
};

// The organiser panel refuses to run inside another site's frame.
let FRAMED = false; try { FRAMED = window.top !== window.self; } catch { FRAMED = true; }
const signedIn = () => !!(state.admin.token || state.admin.legacyPass);
const creds = () => state.admin.token ? { token: state.admin.token } : { password: state.admin.legacyPass };
function signOut(msg) {
  if (state.admin.token && API_URL) post({ action: 'logout', token: state.admin.token }).catch(() => {});
  state.admin.token = null; state.admin.legacyPass = null; writeSession('hbt.tok', null);
  updateAdminBtn(); if (msg) toast(msg, msg !== 'Logged out');
}
function read(k) { try { return localStorage.getItem(k); } catch { return null; } }
function write(k, v) { try { localStorage.setItem(k, v); } catch { /* storage off */ } }
function readSession(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function writeSession(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { /* storage off */ } }

writeSession('hbt.pass', null);

/* ============================================================== helpers */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
function clock(min) { const h = Math.floor(min / 60), m = min % 60; return { t: `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`, ap: h < 12 ? 'AM' : 'PM' }; }
const hm = min => { const c = clock(min); return `${c.t} ${c.ap}`; };
function dhakaNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: (+p.hour) * 60 + (+p.minute), sec: +p.second };
}
const r = id => state.res[id] || {};
const teamOf = name => state.teams.find(t => norm(t.name) === norm(name));
function parseScore(s) {
  if (!s) return [];
  return String(s).split(/[,;/]+/).map(x => x.trim().match(/^(\d+)\s*[-–:]\s*(\d+)$/)).filter(Boolean).map(x => [+x[1], +x[2]]);
}
const fmtScore = sets => sets.map(s => `${s[0]}-${s[1]}`).join(', ');
const ICON = {
  go: '<span class="go" aria-hidden="true"><svg viewBox="0 0 24 24"><polyline points="9,5 16,12 9,19"/></svg></span>',
  trophy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/><line x1="12" y1="14" x2="12" y2="18"/><path d="M8 21h8l-1-3H9z"/></svg>',
  teams: '<svg viewBox="0 0 48 48"><circle cx="18" cy="17" r="6"/><circle cx="32" cy="19" r="5"/><path d="M6 38c0-7 5-11 12-11s12 4 12 11"/><path d="M28 30c1-.6 2.4-1 4-1 5 0 9 3 9 8"/></svg>',
  shuttle: '<svg viewBox="0 0 48 48"><circle cx="14" cy="34" r="6"/><path d="M18 30 34 8M18 30l20-12M18 30l23-2"/><path d="M34 8l7 20"/></svg>',
  court: '<svg viewBox="0 0 48 48"><rect x="5" y="12" width="38" height="24"/><line x1="24" y1="12" x2="24" y2="36"/><line x1="16" y1="12" x2="16" y2="36"/><line x1="32" y1="12" x2="32" y2="36"/><line x1="5" y1="24" x2="16" y2="24"/><line x1="32" y1="24" x2="43" y2="24"/></svg>',
  clock: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="17"/><polyline points="24,13 24,24 32,29"/></svg>',
};

/* search: match code, team names and player names */
function hits(m, q) {
  if (!q) return true;
  if (norm(m.id).includes(q) || norm(code(m)).includes(q)) return true;
  return sides(m).some(n => { if (!n) return false; if (norm(n).includes(q)) return true; const t = teamOf(n); return !!t && (norm(t.p1).includes(q) || norm(t.p2).includes(q)); });
}

/* ================================================ standings and bracket */
const groupMatches = (seg, g) => MATCHES.filter(m => m.seg === seg && m.stage === 'group' && m.group === g);
function standings(seg, g) {
  const ms = groupMatches(seg, g);
  const rows = new Map(state.teams.filter(t => t.seg === seg && t.group === g).map(t => [t.name, { name: t.name, p: 0, w: 0, l: 0, pts: 0, diff: 0 }]));
  const order = new Map([...rows.keys()].map((k, i) => [k, i]));
  let done = 0;
  for (const m of ms) {
    const w = r(m.id).winner; if (!w) continue;
    const A = rows.get(m.a), B = rows.get(m.b); if (!A || !B) continue;
    done++;
    const aWon = norm(w) === norm(m.a);
    A.p++; B.p++; (aWon ? A : B).w++; (aWon ? B : A).l++; (aWon ? A : B).pts += 2;
    const d = parseScore(r(m.id).score).reduce((s, [x, y]) => s + x - y, 0);
    A.diff += d; B.diff -= d;
  }
  const list = [...rows.values()];
  const h2h = (x, y) => {
    const m = ms.find(m => (m.a === x.name && m.b === y.name) || (m.a === y.name && m.b === x.name));
    const w = m && r(m.id).winner; if (!w) return 0;
    return norm(w) === norm(x.name) ? -1 : 1;
  };
  list.sort((x, y) => {
    if (y.pts !== x.pts) return y.pts - x.pts;
    if (list.filter(z => z.pts === x.pts).length === 2) { const h = h2h(x, y); if (h) return h; }
    return (y.diff - x.diff) || (order.get(x.name) - order.get(y.name));
  });
  const complete = done === ms.length && ms.length > 0;
  // three or more teams level on points: head-to-head goes round in a circle, so unless
  // recorded scores split them, their order is for the organising committee to decide
  const undecided = new Set(), tied = new Set();
  if (complete) {
    for (const pts of new Set(list.map(x => x.pts))) {
      const idx = list.map((x, i) => x.pts === pts ? i : -1).filter(i => i >= 0);
      if (idx.length < 3) continue;
      const diffs = idx.map(i => list[i].diff);
      if (new Set(diffs).size === diffs.length && diffs.some(d => d !== 0)) continue;
      idx.forEach(i => tied.add(list[i].name));
      if (Math.max(...idx) >= 2) idx.filter(i => i < 2).forEach(i => undecided.add(i));
    }
  }
  return { rows: list, complete, played: done, total: ms.length, undecided, tied };
}
function placeholder(src) {
  if (src.startsWith('W:')) return `Winner ${src.slice(2).replace(/^WSF/, 'SF').replace(/^WF$/, 'final')}`;
  return `Group ${src[0]} ${src[1] === '1' ? 'winner' : 'runner-up'}`;
}
function slot(seg, src) {
  if (src.startsWith('W:')) return winnerOf(src.slice(2));
  const st = standings(seg, src[0]);
  if (!st.complete || st.undecided.has(+src[1] - 1)) return null;
  return st.rows[+src[1] - 1]?.name || null;
}
const groupTie = (seg, src) => !src.startsWith('W:') && standings(seg, src[0]).undecided.has(+src[1] - 1);
function sides(m) {
  const x = r(m.id);
  if (m.stage === 'group') return [x.a || m.a, x.b || m.b];
  return [x.a || slot(m.seg, m.src_a), x.b || slot(m.seg, m.src_b)];
}
function winnerOf(id) {
  const m = BY_ID.get(id); const w = r(id).winner;
  if (!m || !w) return null;
  const [a, b] = sides(m);
  if (a && norm(w) === norm(a)) return a;
  if (b && norm(w) === norm(b)) return b;
  return w;
}
function status(m) { const x = r(m.id); if (x.status === 'live') return 'live'; if (x.status === 'done' || x.winner) return 'done'; return 'scheduled'; }
function sideName(m, i) { const s = sides(m)[i]; if (s) return { name: s, tbd: false }; const src = i ? m.src_b : m.src_a; return { name: placeholder(src) + (groupTie(m.seg, src) ? ', to be decided' : ''), tbd: true }; }
const nextOf = id => MATCHES.find(m => m.src_a === `W:${id}` || m.src_b === `W:${id}`);
function label(m) {
  if (m.stage === 'group') return `${m.seg === 'W' ? 'Women' : 'Men'}, group ${m.group}`;
  const names = { r16: 'round of 16', qf: 'quarter-final', sf: 'semi-final', final: 'final' };
  return `${m.seg === 'W' ? "Women's" : "Men's"} ${names[m.stage]}`;
}
const code = m => m.id.replace(/^WSF/, 'SF').replace(/^WF$/, 'Final').replace(/^F$/, 'Final');

/* ============================================================= data io */
async function load() {
  if (!API_URL) { setSync(); return; }
  try {
    const res = await fetch(`${API_URL}?t=${Date.now()}`, { cache: 'no-store' });
    const data = JSON.parse(await res.text());
    if (!data.ok) throw new Error(data.error || 'Bad response');
    const sig = JSON.stringify([data.matches, data.teams]);
    const changed = sig !== state.lastPayload;
    state.lastPayload = sig;
    if (changed) {
      const next = {};
      for (const m of data.matches || []) next[m.id] = { a: m.a || '', b: m.b || '', score: m.score || '', winner: m.winner || '', status: (m.status || '').toLowerCase() };
      for (const id of state.pending.keys()) next[id] = state.res[id];
      state.res = next;
      for (const t of data.teams || []) { const own = teamOf(t.name); if (own) Object.assign(own, { p1: t.p1 ?? own.p1, p2: t.p2 ?? own.p2, desig: t.desig ?? own.desig }); }
    }
    const first = !state.connected;
    state.connected = true; state.error = false; state.updated = new Date();
    setSync();
    if (changed || first) refresh();
  } catch (e) { state.error = true; setSync(); }
}
async function post(body) { const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify(body) }); return res.json(); }
function setSync() {
  const el = document.getElementById('sync'); if (!el) return;
  if (!API_URL) { el.className = 'sync'; el.innerHTML = ''; return; }
  if (!navigator.onLine) { el.className = 'sync is-off'; el.innerHTML = '<span class="dot"></span>Offline, showing the last update'; return; }
  if (state.error) { el.className = 'sync is-off'; el.innerHTML = '<span class="dot"></span>Reconnecting'; return; }
  if (!state.connected) { el.className = 'sync'; el.innerHTML = '<span class="dot"></span>Connecting'; return; }
  if (state.connected) {
    const t = state.updated.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dhaka' });
    el.className = 'sync is-live'; el.innerHTML = `<span class="dot"></span>Live, updated ${esc(t)}`;
  }
}

/* ============================================================ partials */
const tn = (name, cls = '') => name ? `<span class="tn ${cls}">${esc(name)}</span>` : '';
const tnS = (s, cls = '') => s.tbd ? `<span class="tn tn--tbd">${esc(s.name)}</span>` : tn(s.name, cls);
function chipFor(d) {
  if (d === 'GM') return '<span class="chip chip--gm" title="General member">GM</span>';
  if (d === 'PM') return '<span class="chip chip--pm" title="Probationary member">PM</span>';
  if (d === 'SUB-EB') return '<span class="chip chip--sub" title="Sub-executive body">SUB-EB</span>';
  return '';
}
function segButtons(cur, withAll, attr = 'seg') {
  const opts = withAll ? [['all', 'All'], ['M', 'Male'], ['W', 'Female']] : [['M', 'Male doubles'], ['W', 'Female doubles']];
  return `<div class="seg" role="group" aria-label="Segment"><span class="seg__thumb" aria-hidden="true"></span>${opts.map(([k, l]) => `<button type="button" data-${attr}="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div>`;
}
const head = (title, lede, tools = '') => `<div class="page__head phead"><div><h1 class="h1"><span>${title}</span></h1>${lede ? `<p class="lede">${lede}</p>` : ''}</div>${tools ? `<div class="tools">${tools}</div>` : ''}</div>`;

function row(m, i = 0) {
  const st = status(m);
  const [A, B] = [sideName(m, 0), sideName(m, 1)];
  const w = winnerOf(m.id);
  const nm = s => tnS(s, w && !s.tbd && norm(w) === norm(s.name) ? 'is-win' : '');
  const score = r(m.id).score;
  const right = st === 'live' ? `<span class="chip chip--live">Live</span>${score ? `<span class="row__score">${esc(score)}</span>` : ''}`
    : st === 'done' ? `<span class="row__score">${esc(score || 'Finished')}</span>`
    : `<span class="row__code">${m.bo3 ? 'Best of 3' : 'One set to 21'}</span>`;
  const c = clock(m.start);
  return `<button type="button" class="row hit ${st === 'live' ? 'is-live' : ''} ${m.seg === 'W' ? 'is-w' : ''}" data-match="${esc(m.id)}">
    <span class="row__time">${c.t}<small>${c.ap} <span class="mob">C${m.court}</span></small></span>
    <span class="row__court">Court ${m.court}</span>
    <span class="row__teams">${nm(A)}<span class="v">v</span>${nm(B)}</span>
    <span class="row__side"><span class="row__code">${esc(code(m))}, ${esc(label(m))}</span>${right}</span>${ICON.go}
  </button>`;
}

/* ================================================================ home */
function dayState() {
  const now = dhakaNow();
  const today = now.date === EVENT_DATE;
  const before = now.date < EVENT_DATE || (today && now.min < FIRST_SERVE);
  const after = now.date > EVENT_DATE || (today && now.min >= LAST_END);
  return { now, today, before, after };
}

function home() {
  return `
  <section class="hero ${state.introDone ? 'hero--still is-in' : ''}" id="hero">
    <div class="hero__par"><picture><source type="image/webp" srcset="assets/img/hero-640.webp 640w, assets/img/hero-1024.webp 1024w, assets/img/hero-1600.webp 1600w" sizes="100vw"><img class="hero__img" src="assets/img/hero.jpg" alt="" width="1600" height="992" fetchpriority="high" decoding="async"></picture></div>
    <svg class="flightpath" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true"><path d="M-30,390 C 230,-60 610,-90 1030,215"/></svg>
    <span class="hero__bird" aria-hidden="true"><svg viewBox="0 0 34 34" aria-hidden="true"><g fill="none" stroke="#eef1ea" stroke-width="1.6" stroke-linejoin="round"><path d="M22 12.5 6 6.5v21l16-6z" fill="rgba(238,241,234,.12)"/><path d="M22 13.6 6 11.5M22 17H6M22 20.4 6 22.5"/></g><circle cx="25.5" cy="17" r="5" fill="#fb923c"/></svg></span>
    <div class="wrap hero__in">
      <h1 class="hero__title"><span class="ln"><span>Hustlers</span></span><span class="ln"><span>badminton</span></span><span class="ln"><span>2026</span></span></h1>
      <p class="hero__meta">Monday 14 December at NSU Indoor Ground. Forty doubles teams on three courts, from the first serve at 10:00 AM to both finals at 7:50 PM.</p>
      <div class="hero__row"><div class="count" id="count"></div>
        <a class="cta" href="#/fixtures">Find your match</a><a class="hero__link" href="#/bracket">Open the bracket</a></div>
    </div>
  </section>
  <div data-part="results">${resultsPart()}</div>
  <div class="wrap page">
    <section class="band band--court" aria-labelledby="oc">
      <div class="page__head"><h2 class="h2" id="oc">On court</h2><p class="note" data-part="courtnote">${courtNote()}</p></div>
      <div class="courts" data-part="courts">${courtsPart()}</div>
    </section>
    <section class="section" aria-labelledby="un">
      <h2 class="h2" id="un">Coming up next</h2>
      <div class="list" data-part="next">${nextPart()}</div>
      <p class="more"><a href="#/fixtures">All 78 matches in order</a></p>
    </section>
    <div class="net" aria-hidden="true"></div>
    <section aria-labelledby="dy">
      <h2 class="h2" id="dy">The day at a glance</h2>
      <div data-part="ruler">${rulerPart()}</div>
      <p class="note">Report at least 30 minutes before your scheduled match.</p>
    </section>
  </div>`;
}
const courtNote = () => state.connected ? 'Organisers update each court as matches start and end. Tap a court for details.' : 'Shown from the official schedule. Tap a court for details.';

function resultsPart() {
  const done = MATCHES.filter(m => status(m) === 'done' && winnerOf(m.id)).sort((x, y) => y.start - x.start || y.court - x.court).slice(0, 12);
  const live = MATCHES.filter(m => status(m) === 'live');
  if (!done.length && !live.length) return `<div class="results" aria-label="Latest results"><div class="results__in"><span class="results__lab">Latest results</span><span class="res res--empty"><span class="res__top">No results yet</span><span>Finished matches appear here as soon as organisers enter them.</span></span></div></div>`;
  const item = (m, isLive) => {
    const [A, B] = sides(m); const w = winnerOf(m.id); const sc = esc(r(m.id).score || '');
    const body = isLive ? `<b>${esc(A || '')}</b> v <b>${esc(B || '')}</b><span class="sc">${sc}</span>`
      : `<b class="w">${esc(w)}</b> beat <b>${esc(norm(w) === norm(A) ? B : A)}</b><span class="sc">${sc}</span>`;
    return `<button type="button" class="res" data-match="${esc(m.id)}"><span class="res__top">${isLive ? '<span class="chip chip--live">Live</span>' : ''}${esc(code(m))}, court ${m.court}</span><span>${body}</span></button>`;
  };
  return `<div class="results" aria-label="Latest results"><div class="results__in"><span class="results__lab">${live.length ? 'Live and latest' : 'Latest results'}</span>${live.map(m => item(m, true)).join('')}${done.map(m => item(m, false)).join('')}</div></div>`;
}

function courtMatch(c) {
  const { now, before, after } = dayState();
  const ms = MATCHES.filter(m => m.court === c).sort((x, y) => x.start - y.start);
  const live = ms.filter(m => status(m) === 'live').pop();
  if (live) return { m: live, st: 'live' };
  if (state.connected) {
    const next = ms.find(m => status(m) === 'scheduled');
    if (next) return { m: next, st: 'next' };
    return { m: ms[ms.length - 1], st: 'done' };
  }
  if (before) return { m: ms[0], st: 'next' };
  if (after) return { m: ms[ms.length - 1], st: 'done' };
  const cur = ms.find(m => m.start <= now.min && now.min < m.start + m.dur);
  if (cur) return { m: cur, st: 'now' };
  const next = ms.find(m => m.start > now.min);
  return next ? { m: next, st: 'next' } : { m: ms[ms.length - 1], st: 'done' };
}

function courtsPart() {
  return [1, 2, 3].map((c, i) => {
    const { m, st } = courtMatch(c);
    const [A, B] = [sideName(m, 0), sideName(m, 1)];
    const w = winnerOf(m.id);
    const sets = parseScore(r(m.id).score);
    const last = sets[sets.length - 1];
    const stTxt = st === 'live' ? '<span class="pulse"></span>Live now' : st === 'now' ? `Scheduled now, ${hm(m.start)}` : st === 'next' ? `Next at ${hm(m.start)}` : 'Finished for the day';
    const side = (s, k) => `<div class="court__side ${k ? 'court__side--b' : ''} ${w && !s.tbd && norm(w) === norm(s.name) ? 'is-win' : ''}">${tnS(s)}${last && (st === 'live' || st === 'done') ? `<span class="pts">${last[k]}</span>` : ''}</div>`;
    return `<article class="court ${st === 'done' ? 'court--idle' : ''} ${st === 'live' ? 'court--live' : ''} ${st === 'now' ? 'court--now' : ''}">
      <div class="court__label"><span class="court__no">Court <b>${c}</b></span><span class="court__state">${stTxt}</span></div>
      <div class="court__floor">
        <svg class="lines" viewBox="0 0 134 61" preserveAspectRatio="none" aria-hidden="true">
          <g fill="none" stroke="rgba(238,241,234,.55)" stroke-width=".5" vector-effect="non-scaling-stroke">
            <rect class="ln" x="1" y="1" width="132" height="59"/>
            <line class="ln" x1="1" y1="5.6" x2="133" y2="5.6"/><line class="ln" x1="1" y1="55.4" x2="133" y2="55.4"/>
            <line class="ln" x1="8.6" y1="1" x2="8.6" y2="60"/><line class="ln" x1="125.4" y1="1" x2="125.4" y2="60"/>
            <line class="ln" x1="47.2" y1="1" x2="47.2" y2="60"/><line class="ln" x1="86.8" y1="1" x2="86.8" y2="60"/>
            <line class="ln" x1="1" y1="30.5" x2="47.2" y2="30.5"/><line class="ln" x1="86.8" y1="30.5" x2="133" y2="30.5"/>
          </g>
          <line x1="67" y1="0" x2="67" y2="61" stroke="#fb923c" stroke-width="1.4" stroke-dasharray="1.2 1.2" vector-effect="non-scaling-stroke"/>
        </svg>
        ${side(A, 0)}${side(B, 1)}
        <button class="court__open" type="button" data-match="${esc(m.id)}" aria-label="Court ${c}: ${esc(code(m))}, ${esc(A.name)} versus ${esc(B.name)}. Open match details"></button>
      </div>
      <div class="court__meta"><span>${esc(code(m))}, ${esc(label(m))}</span><span>${m.bo3 ? 'Best of 3' : 'One set to 21'}</span></div>
    </article>`;
  }).join('');
}

function nextPart() {
  const { now, before, after } = dayState();
  const onCourt = new Set([1, 2, 3].map(c => courtMatch(c).m.id));
  const all = [...MATCHES].sort((x, y) => x.start - y.start || x.court - y.court).filter(m => !onCourt.has(m.id));
  let list;
  if (state.connected) { const open = all.filter(m => status(m) !== 'done'); list = open.length ? open.slice(0, 6) : all.slice(-6); }
  else if (before) list = all.slice(0, 6);
  else if (after) list = all.slice(-6);
  else list = all.filter(m => m.start + m.dur > now.min).slice(0, 6);
  return list.map((m, i) => row(m, i)).join('') || '<p class="empty">No more matches today.</p>';
}

function rulerPart() {
  const { now, today, before, after } = dayState();
  const keys = [[600, 'First serve', false], [840, 'Court 3 goes to the women', true], [960, 'Round of 16', false], [1040, 'Quarter-finals', false], [1080, 'Semi-finals', false], [1190, 'Both finals', false], [1245, 'Awards', false]];
  const span = 1260 - 600;
  const pos = t => Math.max(0, Math.min(100, (t - 600) / span * 100)).toFixed(2);
  const hours = [];
  for (let h = 10; h <= 21; h++) hours.push(`<span class="ruler__hour" style="left:${pos(h * 60)}%">${((h + 11) % 12) + 1}${h < 12 ? 'am' : 'pm'}</span><span class="ruler__tick" style="left:${pos(h * 60)}%"></span>`);
  const nowMin = after ? 1260 : before ? 600 : now.min;
  const nextKey = after ? -1 : keys.findIndex(([t]) => t >= (before ? 0 : nowMin));
  const marks = keys.map(([t, b, w], i) => `<div class="ruler__mark ${w ? 'is-w' : ''} ${i % 2 ? 'lo' : ''} ${t < nowMin && !before ? 'past' : ''} ${i === nextKey ? 'next' : ''}" style="left:${pos(t)}%"><b>${hm(t)}</b><span>${esc(b)}</span></div>`).join('');
  const needle = today && !before && !after ? `<div class="ruler__fill" style="width:${pos(now.min)}%"></div><div class="ruler__now" style="left:${pos(now.min)}%"><span>Now ${hm(now.min)}</span></div>` : after ? '<div class="ruler__fill" style="width:100%"></div>' : '';
  return `<div class="ruler"><div class="ruler__track">${hours.join('')}${needle}${marks}</div></div>`;
}

/* ============================================================ fixtures */
function fixturesList() {
  const q = norm(state.query);
  const list = MATCHES.filter(m => state.fixSeg === 'all' || m.seg === state.fixSeg)
    .filter(m => hits(m, q))
    .sort((x, y) => x.start - y.start || x.court - y.court);
  const sessions = [['morning', 'Morning', 600, 840, 'All three courts, men’s groups.'], ['afternoon', 'Afternoon', 840, 1080, 'Men’s groups end at 4:00 PM, then the Round of 16. Court 3 is the women’s court.'], ['finals', 'Finals', 1080, 1440, 'Semi-finals and finals are best of 3.']];
  let n = 0;
  const body = sessions.map(([id, name, a, b, note]) => {
    const ms = list.filter(m => m.start >= a && m.start < b);
    if (!ms.length) return '';
    return `<section class="session" id="s-${id}"><div class="session__head"><h2 class="h2">${name}</h2><span class="session__count">${ms.length}</span><p class="note">${hm(a)} to ${hm(Math.min(b, LAST_END))}. ${esc(note)}</p></div><div class="list">${ms.map(m => row(m, n++)).join('')}</div></section>`;
  }).join('');
  const jump = `<nav class="jump" aria-label="Jump to session">${sessions.map(([id, name]) => `<a href="#s-${id}" data-jump="s-${id}">${name}</a>`).join('')}</nav>`;
  return `${jump}${body || `<p class="empty">No matches for \u201c${esc(state.query)}\u201d. Check the spelling, or clear the search to see every match.</p>`}`;
}
function fixtures() {
  return `<div class="wrap page">
    ${head('Fixtures', 'Every match of the day in order. Tap a match for teams, players and scores. One-set matches are planned at 20 minutes each, including the changeover.',
      `${segButtons(state.fixSeg, true, 'fixseg')}<label class="vh" for="fq">Find a team or player</label><input id="fq" class="search" type="search" enterkeyhint="search" placeholder="Find a team or player" value="${esc(state.query)}" autocomplete="off">`)}
    <div data-part="fixlist">${fixturesList()}</div>
  </div>`;
}

/* ============================================================== groups */
function groups() {
  const seg = state.seg;
  const gs = seg === 'M' ? 'ABCDEFGH'.split('') : ['A', 'B'];
  const cards = gs.map((g, gi) => {
    const st = standings(seg, g);
    const ms = groupMatches(seg, g).sort((x, y) => x.start - y.start);
    const rows = st.rows.map((t, ti) => `<button type="button" class="stand__row hit ${st.played && ti < 2 && !st.undecided.has(ti) ? 'q' : ''} ${st.tied.has(t.name) ? 'is-tied' : ''}" data-team="${esc(t.name)}">
      <span>${tn(t.name)}<span class="bar"><i style="--w:${(t.pts / 6 * 100).toFixed(0)}%"></i></span></span><span>${t.p}</span><span>${t.w}</span><span>${t.l}</span><span class="pts">${t.pts}</span></button>`).join('');
    const mini = ms.map(m => {
      const w = winnerOf(m.id);
      const nm = x => `<b class="${w && norm(w) === norm(x) ? 'w' : ''}">${esc(x)}</b>`;
      const s2 = status(m);
      return `<button type="button" class="mini__row hit" data-match="${esc(m.id)}"><span class="mini__t">${hm(m.start).replace(' ', ' ')}</span><span>${nm(m.a)} v ${nm(m.b)}</span><span>${s2 === 'live' ? '<span class="chip chip--live">Live</span>' : esc(r(m.id).score || `C${m.court}`)}</span></button>`;
    }).join('');
    return `<section class="group"><div class="group__head"><div class="plate ${seg === 'W' ? 'plate--w' : ''}"><span>${g}</span></div><h2 class="h3">Group ${g}</h2><span class="group__prog">${st.played} of ${st.total}<br>played</span></div>
      <div class="stand"><div class="stand__row head"><span>Team</span><span title="Played">P</span><span title="Won">W</span><span title="Lost">L</span><span title="Points">Pts</span></div>${rows}</div>
      ${st.tied.size ? `<p class="tienote">${esc([...st.tied].join(', '))} are level on ${st.rows.find(x => st.tied.has(x.name)).pts} points and each beat one of the others, so head-to-head cannot separate them. The organising committee decides who goes through.</p>` : ''}
      <div class="mini">${mini}</div></section>`;
  }).join('');
  return `<div class="wrap wrap--wide page">
    ${head('Groups', `${seg === 'M' ? 'Eight groups of four. The top two in each group reach the Round of 16.' : 'Two groups of four. The top two in each group reach the semi-finals.'} A win is worth 2 points, and teams level on points are split by their head-to-head result. Tap a team or match for details.`, segButtons(seg, false))}
    <div class="groups ${seg === 'M' ? 'groups--m' : 'groups--w'}">${cards}</div>
  </div>`;
}

/* ============================================================= bracket */
function node(m) {
  const st = status(m);
  const w = winnerOf(m.id);
  const sets = parseScore(r(m.id).score);
  const team = i => {
    const s = sideName(m, i);
    const cls = w ? (norm(w) === norm(s.name) ? 'is-win' : 'is-out') : '';
    const sc = sets.length ? sets.map(x => x[i]).join(' ') : '';
    return `<span class="node__team ${cls}" ${s.tbd ? '' : `data-t="${esc(norm(s.name))}"`}>${tnS(s)}<span class="sc">${esc(sc)}</span></span>`;
  };
  return `<button type="button" class="node ${m.seg === 'W' ? 'node--w' : ''} ${m.stage === 'final' ? 'node--final' : ''} ${st === 'live' ? 'is-live' : ''}" data-match="${esc(m.id)}" data-node="${esc(m.id)}">
    <span class="node__top"><b>${esc(code(m))}</b><span>${st === 'live' ? '<span class="pulse"></span>Live' : `${hm(m.start)}, court ${m.court}`}</span></span>
    ${team(0)}${team(1)}</button>`;
}
function bracket() {
  const seg = state.seg;
  const rounds = seg === 'M' ? [['Round of 16', 'r16'], ['Quarter-finals', 'qf'], ['Semi-finals', 'sf'], ['Final', 'final']] : [['Semi-finals', 'sf'], ['Final', 'final']];
  const cols = rounds.map(([name, stg], ri) => {
    const ms = MATCHES.filter(m => m.seg === seg && m.stage === stg).sort((x, y) => x.id.localeCompare(y.id, 'en', { numeric: true }));
    const t0 = Math.min(...ms.map(m => m.start));
    let champ = '';
    if (stg === 'final') {
      const w = winnerOf(ms[0].id);
      champ = w ? `<div class="champ">${ICON.trophy}<span class="champ__k">${seg === 'M' ? 'Male' : 'Female'} doubles champions</span>${tn(w)}</div>`
        : `<div class="champ champ--wait">${ICON.trophy}<span class="champ__k">Champions crowned after the final</span></div>`;
    }
    return `<section class="round"><h2 class="round__name">${name}</h2><p class="round__time">From ${hm(t0)}${ms[0].bo3 ? ', best of 3' : ', one set to 21'}</p>
      <div class="round__col">${ms.map(node).join('')}${champ}</div></section>`;
  }).join('');
  const order = seg === 'M' ? 'ABCDHGFE'.split('') : ['A', 'B'];
  const played = MATCHES.filter(m => m.seg === seg && m.stage === 'group');
  const groupCol = `<section class="round round--groups"><h2 class="round__name">Group stage</h2><p class="round__time">${seg === 'M' ? '32' : '8'} teams, top two go through</p>
    <div class="round__col">${order.map(g => {
      const st = standings(seg, g);
      const rows = st.rows.map((t, i) => {
        const slot = i < 2 ? `${g}${i + 1}` : '';
        const cls = st.tied.has(t.name) ? 'is-tied' : i < 2 ? (st.complete ? 'is-through' : 'is-on') : (st.complete ? 'is-out' : '');
        return `<button type="button" class="gcard__row ${cls}" data-team="${esc(t.name)}" data-t="${esc(norm(t.name))}" ${slot ? `data-gslot="${slot}"` : ''}><span class="gcard__pos">${i + 1}</span><span class="tn">${esc(t.name)}</span><span class="gcard__pts">${t.pts}</span></button>`;
      }).join('');
      return `<div class="gcard ${seg === 'W' ? 'gcard--w' : ''}" data-node="G:${g}"><div class="gcard__head"><b>Group ${g}</b><small>${st.tied.size ? 'Level on points, committee decides' : st.complete ? 'Final table' : `${st.played} of ${st.total} played`}</small></div>${rows}</div>`;
    }).join('')}</div></section>`;
  return `<div class="wrap wrap--wide page">
    ${head('Bracket', `${seg === 'M' ? 'Group winners meet runners-up from the paired group: A with H, B with G, C with F, D with E.' : 'Each group winner meets the other group’s runner-up.'} The group tables update live; names move into the knockouts as groups and matches finish. Tap any team for its matches, or on a computer point at it to trace its route.`, segButtons(seg, false))}
    <div class="bracket"><div class="bracket__grid" id="bgrid"><svg class="bracket__wires" id="wires" aria-hidden="true"></svg>${groupCol}${cols}</div></div>
  </div>`;
}
function drawWires(animate) {
  const grid = document.getElementById('bgrid'), svg = document.getElementById('wires');
  if (!grid || !svg) return;
  const g = grid.getBoundingClientRect();
  svg.setAttribute('width', grid.scrollWidth); svg.setAttribute('height', grid.scrollHeight);
  const paths = [];
  let i = 0;
  for (const m of MATCHES.filter(x => x.seg === state.seg && x.stage !== 'group')) {
    const to = grid.querySelector(`[data-node="${m.id}"]`); if (!to) continue;
    [m.src_a, m.src_b].forEach((src, side) => {
      if (src.startsWith('W:')) return;
      const from = grid.querySelector(`[data-gslot="${src}"]`); if (!from) return;
      const row = to.querySelectorAll('.node__team')[side] || to;
      const a = from.getBoundingClientRect(), b = row.getBoundingClientRect();
      const x1 = a.right - g.left, y1 = a.top + a.height / 2 - g.top, x2 = b.left - g.left, y2 = b.top + b.height / 2 - g.top;
      const k = (i % 16) / 15, xm = x1 + (x2 - x1) * (0.25 + 0.5 * k);
      const len = Math.abs(x2 - x1) + Math.abs(y2 - y1) + 2;
      const gst = standings(m.seg, src[0]), done = gst.complete && !gst.undecided.has(+src[1] - 1);
      paths.push(`<path d="M${x1},${y1} H${xm} V${y2} H${x2}" data-from="G:${src[0]}" data-to="${m.id}" class="gw ${done ? 'won' : ''}" style="--len:${len.toFixed(0)};--i:${i++}"/>`);
    });
    for (const src of [m.src_a, m.src_b]) {
      if (!src.startsWith('W:')) continue;
      const fromId = src.slice(2);
      const from = grid.querySelector(`[data-node="${fromId}"]`); if (!from) continue;
      const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      const x1 = a.right - g.left, y1 = a.top + a.height / 2 - g.top, x2 = b.left - g.left, y2 = b.top + b.height / 2 - g.top, xm = (x1 + x2) / 2;
      const len = Math.abs(x2 - x1) + Math.abs(y2 - y1) + 2;
      paths.push(`<path d="M${x1},${y1} H${xm} V${y2} H${x2}" data-from="${fromId}" data-to="${m.id}" class="${winnerOf(fromId) ? 'won' : ''}" style="--len:${len.toFixed(0)};--i:${i++}"/>`);
    }
  }
  svg.innerHTML = paths.join('');
  svg.classList.toggle('draw', !!animate);
}

/* =============================================================== teams */
function teamsList() {
  const seg = state.seg, q = norm(state.teamQuery);
  const gs = seg === 'M' ? 'ABCDEFGH'.split('') : ['A', 'B'];
  const firstOf = name => MATCHES.filter(m => m.stage === 'group' && (m.a === name || m.b === name)).sort((x, y) => x.start - y.start)[0];
  const match = t => !q || norm(t.name).includes(q) || norm(t.p1).includes(q) || norm(t.p2).includes(q);
  const blocks = gs.map(g => {
    const ts = state.teams.filter(t => t.seg === seg && t.group === g && match(t));
    if (!ts.length) return '';
    const rows = ts.map(t => {
      const f = firstOf(t.name);
      return `<button type="button" class="trow hit" data-team="${esc(t.name)}">
        <span>${tn(t.name)}<span class="trow__players ${t.p1 ? '' : 'tbd'}">${t.p1 ? `${esc(t.p1)} and ${esc(t.p2)}` : 'Players to be confirmed'}</span></span>
        <span class="trow__side">${chipFor(t.desig)}${f ? `<span><b>${hm(f.start)}</b>first match, court ${f.court}</span>` : ''}</span></button>`;
    }).join('');
    return `<section class="tgroup"><div class="tgroup__head"><div class="plate ${seg === 'W' ? 'plate--w' : ''}"><span>${g}</span></div><h2 class="h3">Group ${g}</h2></div>${rows}</section>`;
  }).join('');
  return blocks || `<p class="empty">No team or player matches \u201c${esc(state.teamQuery)}\u201d. Check the spelling, or clear the search.</p>`;
}
function teamsPage() {
  const seg = state.seg;
  return `<div class="wrap page">
    ${head('Teams', `${seg === 'M' ? '32 male doubles teams' : '8 female doubles teams'} in draw order. GM marks a general member team, PM a probationary member team. Tap a team for its matches.`,
      `${segButtons(seg, false)}<label class="vh" for="tq">Find a team or player</label><input id="tq" class="search" type="search" enterkeyhint="search" placeholder="Find a team or player" value="${esc(state.teamQuery)}" autocomplete="off">`)}
    <div class="tgroups" data-part="teamlist">${teamsList()}</div>
  </div>`;
}

/* =============================================================== rules */
function rulesPage(sub) {
  const R = SEED.rules;
  const li = arr => arr.map(x => `<li>${esc(x)}</li>`).join('');
  const match = R.match.map((x, i) => `<li data-n="${String(i + 1).padStart(2, '0')}"><div>${esc(x.text)}${x.sub ? `<ul><li>${esc(x.sub)}</li></ul>` : ''}</div></li>`).join('');
  const ord = arr => arr.map((x, i) => `<li data-n="${i + 1}"><div>${esc(x)}</div></li>`).join('');
  const open = id => (!sub || sub === id) ? 'open' : '';
  const sec = (id, title, count, body, i) => `<details id="${id}" ${open(id)} ><summary><span class="acc__ico" aria-hidden="true"></span>${title}<small>${count}</small></summary><div class="acc__body">${body}</div></details>`;
  return `<div class="wrap page">
    ${head('Rules', 'The official rules of the Hustlers Badminton Tournament 2026, word for word. Open a section to read it.')}
    <div class="rules">
      <nav class="toc" aria-label="Rules sections"><a href="#/rules/format">Tournament format</a><a href="#/rules/match">Match rules</a><a href="#/rules/points">Group stage points system</a><a href="#/rules/verification">Verification process</a><a href="#/rules/notes">Important notes</a>
        <button class="btn btn--ghost" type="button" id="toggleall">Close all</button></nav>
      <div class="acc">
        ${sec('format', 'Tournament format', 'Groups and main stage', `<p class="subh">Segments</p><ul class="bul">${li(R.segments)}</ul>
          <p class="subh">Group stage: men’s segment (32 teams)</p><ul class="bul">${li(R.men_group)}</ul>
          <p class="subh">Group stage: women’s segment (8 teams)</p><ul class="bul">${li(R.women_group)}</ul>
          <p class="subh">Main stage: men’s segment</p><ul class="bul">${li(R.men_main)}</ul>
          <p class="subh">Main stage: women’s segment</p><ul class="bul">${li(R.women_main)}</ul>`, 0)}
        ${sec('match', 'Match rules', '17 rules', `<ol class="rl">${match}</ol>`, 1)}
        ${sec('points', 'Group stage points system', '3 points', `<ul class="bul">${li(R.points)}</ul>`, 2)}
        ${sec('verification', 'Verification process', '6 steps', `<ol class="rl">${ord(R.verification)}</ol>`, 3)}
        ${sec('notes', 'Important notes', '6 notes', `<ol class="rl">${ord(R.notes)}</ol>`, 4)}
      </div>
    </div>
  </div>`;
}

/* ============================================================== modals */
let lastFocus = null;
function openModal(html) {
  const m = document.getElementById('modal');
  document.getElementById('modalbody').innerHTML = html;
  if (m.hidden) lastFocus = document.activeElement;
  m.hidden = false; m.classList.remove('is-closing');
  document.body.style.overflow = 'hidden';
  (m.querySelector('[autofocus]') || m.querySelector('.modal__x')).focus();
}
function closeModal() {
  const m = document.getElementById('modal');
  if (m.hidden) return;
  m.classList.add('is-closing');
  setTimeout(() => { m.hidden = true; m.classList.remove('is-closing'); document.body.style.overflow = ''; lastFocus?.focus?.({ preventScroll: true }); }, REDUCED ? 0 : 190);
}
function matchModal(id) {
  const m = BY_ID.get(id); if (!m) return;
  const st = status(m);
  const [A, B] = [sideName(m, 0), sideName(m, 1)];
  const w = winnerOf(m.id);
  const sets = parseScore(r(m.id).score);
  const pl = s => { if (s.tbd) return ''; const t = teamOf(s.name); return t && t.p1 ? `<small>${esc(t.p1)}<br>${esc(t.p2)}</small>` : '<small>Players to be confirmed</small>'; };
  const side = s => `<div class="vs__t ${w && !s.tbd && norm(w) === norm(s.name) ? 'is-win' : ''}">${s.tbd ? `<span class="tn tn--tbd">${esc(s.name)}</span>` : `<button type="button" class="hit" data-team="${esc(s.name)}" style="padding:0;display:block;width:100%;text-align:inherit;background:none;border:0">${tn(s.name)}</button>`}${pl(s)}</div>`;
  const nx = nextOf(m.id);
  const stTxt = st === 'live' ? '<span class="chip chip--live">Live</span>' : st === 'done' ? '<span class="chip chip--done">Finished</span>' : '<span class="chip chip--sub">Scheduled</span>';
  openModal(`<p class="mk">${esc(label(m))}</p><h2 class="mh" id="modaltitle">${esc(code(m))}</h2>${stTxt}
    <div class="vs">${side(A)}<span class="vs__mid">v</span>${side(B)}</div>
    ${sets.length ? `<div class="sets">${sets.map((s, i) => `<span class="set">${s[0]}–${s[1]}</span>`).join('')}</div>` : ''}
    ${w ? `<p style="margin:8px 0 0"><b style="color:var(--shuttle)">${esc(w)}</b> won this match.</p>` : ''}
    <div class="facts"><div><b>${hm(m.start)}</b><span>Start time</span></div><div><b>Court ${m.court}</b><span>${m.seg === 'W' && m.court === 3 ? 'Women’s court' : 'NSU Indoor Ground'}</span></div><div><b>${m.bo3 ? 'Best of 3' : 'One set'}</b><span>${m.bo3 ? 'Sets to 21' : 'To 21 points'}</span></div></div>
    ${nx ? `<p class="note" style="margin-top:14px">The winner goes to <button type="button" data-match="${esc(nx.id)}" style="display:inline;padding:0;background:none;border:0;color:var(--shuttle);font-weight:700;cursor:pointer">${esc(code(nx))}</button> at ${hm(nx.start)}.</p>` : ''}
    ${m.stage === 'group' ? '<p class="note" style="margin-top:6px">A win is worth 2 points in the group table.</p>' : ''}`);
}
function teamModal(name) {
  const t = teamOf(name); if (!t) return;
  const st = standings(t.seg, t.group);
  const pos = st.rows.findIndex(x => x.name === t.name);
  const me = st.rows[pos];
  const ms = MATCHES.filter(m => sides(m).some(s => s && norm(s) === norm(t.name))).sort((x, y) => x.start - y.start);
  const lst = ms.map(m => {
    const [A, B] = sides(m); const opp = norm(A) === norm(t.name) ? B : A; const w = winnerOf(m.id);
    const res = w ? (norm(w) === norm(t.name) ? `<b class="w">Won ${esc(r(m.id).score)}</b>` : `<b>Lost ${esc(r(m.id).score)}</b>`) : status(m) === 'live' ? '<span class="chip chip--live">Live</span>' : `Court ${m.court}`;
    return `<button type="button" data-match="${esc(m.id)}"><span>${hm(m.start)}</span><span>v <b>${esc(opp || 'to be decided')}</b><br>${esc(code(m))}, ${esc(label(m))}</span><span>${res}</span></button>`;
  }).join('');
  openModal(`<div style="display:flex;gap:14px;align-items:center;margin-right:40px"><div class="plate ${t.seg === 'W' ? 'plate--w' : ''}"><span>${t.group}</span></div>
      <div><p class="mk" style="margin:0">${t.seg === 'W' ? 'Female' : 'Male'} doubles, group ${t.group}</p><h2 class="mh" id="modaltitle" style="margin:2px 0 0">${esc(t.name)}</h2></div></div>
    <p style="margin:14px 0 0;color:var(--soft)">${t.p1 ? `${esc(t.p1)} and ${esc(t.p2)}` : 'Players to be confirmed'} ${chipFor(t.desig)}</p>
    <div class="facts"><div><b>${st.played ? pos + 1 : '–'}</b><span>Group position</span></div><div><b>${me ? me.pts : 0}</b><span>Points</span></div><div><b>${me ? `${me.w}–${me.l}` : '0–0'}</b><span>Won and lost</span></div></div>
    <div class="mlist">${lst}</div>`);
}
function loginModal() {
  if (FRAMED) { openModal('<h2 class="mh" id="modaltitle">Admin login</h2><p>Open this site directly to sign in. The organiser panel does not work inside another page.</p>'); return; }
  if (!API_URL) { openModal('<h2 class="mh" id="modaltitle">Organiser login</h2><p>Score updates need the Google Sheet connection, which isn’t set up yet.</p>'); return; }
  openModal(`<p class="mk">Organisers only</p><h2 class="mh" id="modaltitle">Admin login</h2>
    <form id="login"><div class="field"><label for="pw">Password</label><input class="input" id="pw" type="password" autocomplete="current-password" maxlength="200" required autofocus></div>
    <div style="margin-top:16px;display:flex;gap:10px"><button class="btn" type="submit">Log in</button><button class="btn btn--ghost" type="button" data-close>Cancel</button></div>
    <p class="msg" id="loginmsg" role="alert"></p></form>`);
}

/* ============================================================== toasts */
function toast(msg, err, action) {
  const el = document.createElement('div'); el.className = `toast ${err ? 'toast--err' : ''} ${action ? 'toast--act' : ''}`;
  const span = document.createElement('span'); span.textContent = msg; el.appendChild(span);
  if (action) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'toast__btn'; b.textContent = action.label;
    b.addEventListener('click', () => { action.run(); el.remove(); }); el.appendChild(b);
  }
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, action ? 7000 : 2600);
}

/* =============================================================== admin */
const TICK = '<svg class="pick__tick" viewBox="0 0 24 24" aria-hidden="true"><polyline points="4,12.5 9.5,18 20,6"/></svg>';
function adminPage() {
  if (!API_URL) return `<div class="wrap page">${head('Organiser panel', 'Results need the Google Sheet connection, which isn’t set up yet.')}</div>`;
  if (FRAMED) return `<div class="wrap page">${head('Organiser panel', 'For safety, the organiser panel only works when this site is opened directly, not inside another page.')}</div>`;
  if (!signedIn()) {
    return `<div class="wrap page">${head('Organiser panel', 'Log in to record match winners.')}
      <div class="card" style="max-width:420px"><button class="btn" type="button" data-login>Log in</button></div></div>`;
  }
  const f = state.admin.filter, sg = state.admin.seg;
  const done = MATCHES.filter(m => status(m) === 'done').length;
  const seg = (attr, cur, opts, labelTxt) => `<div class="seg" role="group" aria-label="${labelTxt}"><span class="seg__thumb" aria-hidden="true"></span>${opts.map(([k, l]) => `<button type="button" data-${attr}="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div>`;
  return `<div class="wrap page">
    ${head('Organiser panel', `Tap the team that won, check the confirmation, then confirm. The result reaches the public site within ${REFRESH_SECONDS} seconds, and knockout places fill in by themselves. ${done} of ${MATCHES.length} matches have a winner.`, '<button class="btn btn--ghost" type="button" id="logout">Log out</button>')}
    <div class="admin-bar">${seg('afilter', f, [['next', 'To play'], ['done', 'Finished'], ['all', 'All']], 'Show')}${seg('aseg', sg, [['all', 'Both'], ['M', 'Male'], ['W', 'Female']], 'Segment')}
      <input class="search search--wide" id="aq" type="search" enterkeyhint="search" placeholder="Find a team, player or match" value="${esc(state.admin.q)}" aria-label="Find a team, player or match" autocomplete="off"></div>
    <datalist id="teamlist">${state.teams.map(t => `<option value="${esc(t.name)}">`).join('')}</datalist>
    <div class="picks" data-part="picklist">${adminList()}</div>
  </div>`;
}
function adminList() {
  const f = state.admin.filter, sg = state.admin.seg, q = norm(state.admin.q);
  let list = [...MATCHES].sort((x, y) => x.start - y.start || x.court - y.court);
  if (sg !== 'all') list = list.filter(m => m.seg === sg);
  if (q) {
    list = list.filter(m => hits(m, q));
    const open = list.filter(m => status(m) !== 'done').length;
    return `<p class="picks__note">${list.length ? `${list.length} ${list.length === 1 ? 'match' : 'matches'} for \u201c${esc(state.admin.q)}\u201d, ${open} still to play. Finished ones are included.` : `No match, team or player matches \u201c${esc(state.admin.q)}\u201d. Check the spelling.`}</p>${list.map(pickRow).join('')}`;
  }
  if (f === 'next') list = list.filter(m => status(m) !== 'done');
  if (f === 'done') list = list.filter(m => status(m) === 'done').reverse();
  return list.map(pickRow).join('') || `<p class="empty">${f === 'done' ? 'No winners recorded yet.' : 'Every match has a winner.'}</p>`;
}
function pickRow(m) {
  const x = r(m.id), ko = m.stage !== 'group';
  const [A, B] = [sideName(m, 0), sideName(m, 1)];
  const w = winnerOf(m.id);
  const busy = state.pending.has(m.id);
  const team = (s, i) => {
    if (s.tbd) return `<button type="button" class="pick__t" disabled>${esc(s.name)}</button>`;
    const won = w && norm(w) === norm(s.name), lost = w && !won;
    return `<button type="button" class="pick__t ${won ? 'is-win' : ''} ${lost ? 'is-lose' : ''}" data-win="${esc(m.id)}" data-side="${i}" aria-pressed="${!!won}" ${busy ? 'disabled' : ''}><span>${esc(s.name)}</span>${won ? TICK : ''}</button>`;
  };
  const stray = !w && (x.status === 'live' || x.score);
  const waits = ko && [m.src_a, m.src_b].filter((src, i) => !(i ? x.b : x.a) && groupTie(m.seg, src)).map(src => `group ${src[0]}`);
  return `<article class="pick ${w ? 'is-done' : ''}">
    <div class="pick__meta"><b>${hm(m.start)}</b><span>Court ${m.court}</span><span>${esc(code(m))}, ${esc(label(m))}</span>${busy ? '<span class="pick__busy">Saving</span>' : ''}</div>
    <div class="pick__teams">${team(A, 0)}<span class="pick__v">v</span>${team(B, 1)}</div>
    ${waits && waits.length ? `<p class="picks__note">${[...new Set(waits)].join(' and ')} finished with teams level on points. Once the committee decides, open <b>Set teams by hand</b> below and enter the team for this place.</p>` : ''}
    ${w || stray || ko ? `<div class="pick__foot">
      ${w || stray ? `<button type="button" class="pick__link" data-clear="${esc(m.id)}" ${busy ? 'disabled' : ''}>Clear result</button>` : ''}
      ${ko ? `<details class="pick__set"><summary>Set teams by hand</summary>
        <form class="ed" data-id="${esc(m.id)}"><input class="input" name="a" list="teamlist" value="${esc(x.a || '')}" placeholder="${esc(sideName(m, 0).name)}" aria-label="${esc(code(m))} first team"><input class="input" name="b" list="teamlist" value="${esc(x.b || '')}" placeholder="${esc(sideName(m, 1).name)}" aria-label="${esc(code(m))} second team"><button class="btn" type="submit">Save teams</button></form>
        <p class="note">Only needed if a group finishes level and the places must be set by the referee. Leave blank to fill in from results.</p></details>` : ''}
    </div>` : ''}
  </article>`;
}
async function saveNow(id) {
  const x = r(id), m = BY_ID.get(id);
  const body = { action: 'update', ...creds(), id, score: x.score || '', winner: x.winner || '', status: x.status || 'scheduled' };
  if (m.stage !== 'group') { body.a = x.a || ''; body.b = x.b || ''; }
  try {
    const out = await post(body);
    if (out.ok) { state.pending.delete(id); return true; }
    state.pending.delete(id);
    if (out.error === 'auth') { signOut('Your sign-in has expired. Log in again to keep saving.'); render(); return false; }
    toast(out.error || 'Not saved. Try again.', true); return false;
  } catch { state.pending.delete(id); toast('Not saved: no connection to the sheet. Check the internet and tap again.', true); return false; }
}
async function commit(id, next, okMsg) {
  const before = { ...r(id) };
  state.res[id] = next; state.pending.set(id, true); render();
  const ok = await saveNow(id);
  if (!ok) { state.res[id] = before; render(); return; }
  render();
  toast(okMsg, false, { label: 'Undo', run: () => commit(id, before, `${code(BY_ID.get(id))}: change undone`) });
}
let confirmOpenedAt = 0;
function confirmBox(m, title, bodyHtml, yesAttrs, yesLabel, noLabel) {
  openModal(`<p class="mk">${esc(code(m))}, ${hm(m.start)}, court ${m.court}</p><h2 class="mh" id="modaltitle">${title}</h2>${bodyHtml}
    <div class="confirm__btns"><button class="btn" type="button" ${yesAttrs}>${yesLabel}</button><button class="btn btn--ghost" type="button" data-close autofocus>${noLabel}</button></div>`);
  confirmOpenedAt = performance.now();
}
function pickWinner(id, side) {
  const m = BY_ID.get(id), [A, B] = sides(m), name = side ? B : A, other = side ? A : B, cur = winnerOf(id);
  if (!name) return;
  if (cur && norm(cur) === norm(name)) { toast(`${name} is already the winner of ${code(m)}.`); return; }
  const vs = `<div class="confirm__vs"><span class="is-win">${esc(name)}</span><span class="v">beat</span><span>${esc(other || '')}</span></div>`;
  confirmBox(m, cur ? 'Change the winner?' : 'Confirm the winner',
    `${vs}<p>${cur ? `${esc(cur)} is recorded as the winner now. ` : ''}Check the scoresheet before you confirm. This shows on the public site straight away.</p>`,
    `data-confirm-win="${esc(id)}" data-side="${side}"`, `Yes, ${esc(name)} won`, 'Cancel');
}
function askClear(id) {
  const m = BY_ID.get(id), w = winnerOf(id);
  confirmBox(m, 'Clear this result?', `<p>${w ? `${esc(w)} will no longer be the winner, and ` : 'The match '}goes back to not played. Knockout places that depend on it will empty again.</p>`,
    `data-confirm-clear="${esc(id)}"`, 'Yes, clear it', 'Keep it');
}
function updateAdminBtn() {
  const b = document.getElementById('adminbtn'), l = document.getElementById('adminlabel');
  b.classList.toggle('is-in', signedIn()); l.innerHTML = signedIn() ? 'Admin<span class="adminbtn__more"> panel</span>' : 'Admin';
}

/* =============================================================== router */
const PAGES = { home, fixtures, groups, bracket, teams: teamsPage, rules: rulesPage, admin: adminPage };
function route() { const h = location.hash.replace(/^#\/?/, ''); const [p, sub] = h.split('/'); return { page: PAGES[p] ? p : 'home', sub }; }
let lastPage = null, enterTimer = null;
function render() {
  const entering = route().page !== lastPage;
  if (entering && lastPage !== null && document.startViewTransition && !REDUCED) { document.startViewTransition(paint); return; }
  paint();
}
function paint() {
  const { page, sub } = route();
  const view = document.getElementById('view');
  const entering = page !== lastPage;
  const keep = document.activeElement && ['fq', 'tq', 'aq'].includes(document.activeElement.id) ? document.activeElement.id : null;
  const caret = keep ? document.activeElement.selectionStart : 0;
  view.innerHTML = page === 'rules' ? rulesPage(sub) : PAGES[page]();
  if (entering) { view.classList.add('is-entering'); clearTimeout(enterTimer); enterTimer = setTimeout(() => view.classList.remove('is-entering'), 1600); }
  document.body.dataset.page = page;
  document.querySelectorAll('[data-route]').forEach(a => a.removeAttribute('aria-current'));
  document.querySelectorAll(`[data-route="${page}"]`).forEach(a => a.setAttribute('aria-current', 'page'));
  document.title = page === 'home' ? 'Hustlers Badminton Tournament 2026' : `${page[0].toUpperCase() + page.slice(1)} | Hustlers Badminton Tournament 2026`;
  if (keep) { const el = document.getElementById(keep); if (el) { el.focus(); try { el.setSelectionRange(caret, caret); } catch { /* n/a */ } } }
  afterRender(page, entering);
  if (entering) {
    lastPage = page;
    if (page === 'rules' && sub) document.getElementById(sub)?.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth' });
    else { window.scrollTo(0, 0); view.focus({ preventScroll: true }); }
  }
}
function refresh() {
  const { page } = route();
  if (page === 'home') {
    const parts = { results: resultsPart, courtnote: courtNote, courts: courtsPart, next: nextPart, ruler: rulerPart };
    for (const [k, fn] of Object.entries(parts)) { const el = document.querySelector(`[data-part="${k}"]`); if (el) el.innerHTML = fn(); }
    document.querySelectorAll('[data-part="courts"] .court, [data-part="ruler"] .ruler').forEach(el => el.classList.add('is-in'));
    tickCount();
    return;
  }
  if (!document.getElementById('modal').hidden) return;
  if (page === 'admin' && (document.querySelector('[data-editing]') || state.pending.size)) return;
  const typing = SEARCH[document.activeElement?.id];
  if (typing) { updatePart(typing[1], typing[2]); return; }
  render();
}
const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('is-in'); seen.unobserve(e.target); } }), { threshold: 0.35 });
function watch() {
  document.querySelectorAll('.court, .ruler, .group, .net, .session, .hero:not(.is-in)').forEach(el => { if (!el.classList.contains('is-in')) seen.observe(el); });
}
function afterRender(page, entering) {
  moveInk(); placeThumbs(); watch();
  if (page === 'home') { if (!state.introDone) heroFlight(); tickCount(); state.introDone = true; }
  onScroll();
  if (page === 'bracket') requestAnimationFrame(() => drawWires(entering && !REDUCED));
  updateAdminBtn();
}

/* ======================================================== motion helpers */
function moveInk() {
  const nav = document.querySelector('.nav'), ink = document.querySelector('.nav__ink');
  const cur = nav?.querySelector('[aria-current="page"]');
  if (!ink) return;
  if (!cur) { ink.style.width = '0px'; return; }
  ink.style.width = `${cur.offsetWidth - 24}px`; ink.style.transform = `translateX(${cur.offsetLeft + 12}px)`;
}
function placeThumbs() {
  document.querySelectorAll('.seg').forEach(seg => {
    const on = seg.querySelector('[aria-pressed="true"]'), th = seg.querySelector('.seg__thumb');
    if (!on || !th) return;
    th.style.width = `${on.offsetWidth}px`; th.style.transform = `translateX(${on.offsetLeft}px)`;
    seg.dataset.w = on.dataset.seg === 'W' || on.dataset.fixseg === 'W';
  });
}
function tickCount() {
  const el = document.getElementById('count'); if (!el) return;
  const { now, today, before, after } = dayState();
  let html;
  if (before) {
    const mins = today ? FIRST_SERVE - now.min : Math.max(0, Math.ceil((Date.parse('2026-12-14T10:00:00+06:00') - Date.now()) / 60000));
    const h = Math.floor(mins / 60), m = mins % 60;
    html = `<span class="count__u"><span class="count__n">${h}</span><span class="count__l">${h === 1 ? 'hour' : 'hours'}</span></span><span class="count__sep">:</span><span class="count__u"><span class="count__n">${String(m).padStart(2, '0')}</span><span class="count__l">min</span></span><span class="count__cap">to the first serve at 10:00 AM</span>`;
  } else if (after) {
    html = '<span class="count__u count__u--word"><span class="count__n">Full time</span><span class="count__l">The bracket shows the champions</span></span>';
  } else {
    const live = MATCHES.filter(m => status(m) === 'live').length;
    html = `<span class="count__u count__u--word"><span class="count__n">${live ? `${live} live` : 'Play is on'}</span><span class="count__l">${live ? (live === 1 ? 'match on court now' : 'matches on court now') : 'until the finals at 7:50 PM'}</span></span>`;
  }
  if (el.innerHTML === html) return;
  const old = [...el.querySelectorAll('.count__n')].map(n => n.textContent);
  el.innerHTML = html;
  el.querySelectorAll('.count__n').forEach((n, i) => { if (old.length && old[i] !== n.textContent) n.classList.add('is-new'); });
}

/* the hero's one moment: a shuttle flies its arc toward the photograph, once per visit */
function heroFlight() {
  const hero = document.getElementById('hero'); if (!hero || REDUCED) return;
  const svg = hero.querySelector('.flightpath'), path = svg?.querySelector('path'), bird = hero.querySelector('.hero__bird');
  if (!path || !bird) return;
  const L = path.getTotalLength(), t0 = performance.now() + 450, dur = 1700;
  const ease = t => 1 - Math.pow(1 - t, 3);
  const frame = now => {
    if (!bird.isConnected) return;
    const t = Math.min(1, Math.max(0, (now - t0) / dur)), e = ease(t);
    const box = svg.getBoundingClientRect(), hb = hero.getBoundingClientRect();
    const sx = box.width / 1000, sy = box.height / 400;
    const p = path.getPointAtLength(e * L), q = path.getPointAtLength(Math.min(L, e * L + 2));
    const ang = Math.atan2((q.y - p.y) * sy, (q.x - p.x) * sx) * 180 / Math.PI;
    bird.style.transform = `translate(${box.left - hb.left + p.x * sx}px, ${box.top - hb.top + p.y * sy}px) rotate(${ang}deg)`;
    bird.style.opacity = t <= 0 ? 0 : t < .85 ? 1 : (1 - t) / .15;
    svg.style.clipPath = `inset(0 ${(100 - Math.min(100, (p.x / 10))).toFixed(1)}% 0 0)`;
    if (t < 1) requestAnimationFrame(frame); else svg.style.clipPath = 'none';
  };
  requestAnimationFrame(frame);
}

/* scroll progress shuttle under the header */
let scrollRaf = 0;
function onScroll() {
  cancelAnimationFrame(scrollRaf);
  scrollRaf = requestAnimationFrame(() => {
    const fl = document.querySelector('.flight'); if (!fl) return;
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 40 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
    fl.style.setProperty('--p', p.toFixed(4)); fl.classList.toggle('is-idle', p < .005);
  });
}
window.addEventListener('scroll', onScroll, { passive: true });

/* =============================================================== events */
document.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('[data-close]')) { closeModal(); return; }
  const cw = t.closest('[data-confirm-win]');
  const tooSoon = () => performance.now() - confirmOpenedAt < 400;
  if (cw) { if (tooSoon()) return; const id = cw.dataset.confirmWin, m = BY_ID.get(id), name = sides(m)[+cw.dataset.side]; closeModal(); commit(id, { ...r(id), winner: name, status: 'done' }, `${code(m)}: ${name} won`); return; }
  const pw = t.closest('[data-win]'); if (pw) { pickWinner(pw.dataset.win, +pw.dataset.side); return; }
  const cc = t.closest('[data-confirm-clear]'); if (cc) { if (tooSoon()) return; const id = cc.dataset.confirmClear; closeModal(); commit(id, { ...r(id), winner: '', status: 'scheduled', score: '' }, `${code(BY_ID.get(id))}: result cleared`); return; }
  const cl = t.closest('[data-clear]'); if (cl) { askClear(cl.dataset.clear); return; }
  const as = t.closest('[data-aseg]'); if (as) { state.admin.seg = as.dataset.aseg; render(); return; }
  const mt = t.closest('[data-match]'); if (mt) { matchModal(mt.dataset.match); return; }
  const tm = t.closest('[data-team]'); if (tm) { teamModal(tm.dataset.team); return; }
  if (t.closest('#adminbtn') || t.closest('[data-login]')) { if (signedIn()) location.hash = '#/admin'; else loginModal(); return; }
  const s = t.closest('[data-seg]'); if (s) { state.seg = s.dataset.seg; write('hbt.seg', state.seg); lastPage = null; render(); return; }
  const f = t.closest('[data-fixseg]'); if (f) { state.fixSeg = f.dataset.fixseg; render(); return; }
  const af = t.closest('[data-afilter]'); if (af) { state.admin.filter = af.dataset.afilter; render(); return; }
  const j = t.closest('[data-jump]'); if (j) { e.preventDefault(); document.getElementById(j.dataset.jump)?.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth' }); return; }
  const tg = t.closest('#toggleall');
  if (tg) { const ds = [...document.querySelectorAll('.acc details')]; const anyOpen = ds.some(d => d.open); ds.forEach(d => { d.open = !anyOpen; }); tg.textContent = anyOpen ? 'Open all' : 'Close all'; return; }
  if (t.closest('#logout')) { signOut('Logged out'); render(); }
});
document.addEventListener('keydown', e => {
  const m = document.getElementById('modal');
  if (m.hidden) return;
  if (e.key === 'Escape') { closeModal(); return; }
  if (e.key !== 'Tab') return;
  const f = [...m.querySelectorAll('button, [href], input, select, textarea')].filter(x => !x.disabled && x.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
const SEARCH = { fq: ['query', 'fixlist', () => fixturesList()], tq: ['teamQuery', 'teamlist', () => teamsList()], aq: [null, 'picklist', () => adminList()] };
function updatePart(name, fn) { const el = document.querySelector(`[data-part="${name}"]`); if (el) { el.innerHTML = fn(); watch(); } }
let searchTimer = 0;
document.addEventListener('input', e => {
  const cfg = SEARCH[e.target.id]; if (!cfg) return;
  if (cfg[0]) state[cfg[0]] = e.target.value; else state.admin.q = e.target.value;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => updatePart(cfg[1], cfg[2]), 120);
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && SEARCH[e.target.id]) e.target.blur(); });
document.addEventListener('focusin', e => { const f = e.target.closest('form.ed'); if (f) f.setAttribute('data-editing', ''); });
document.addEventListener('focusout', e => { const f = e.target.closest('form.ed'); if (f && !f.contains(e.relatedTarget)) f.removeAttribute('data-editing'); });
document.addEventListener('mouseover', e => {
  const grid = document.getElementById('bgrid'); if (!grid) return;
  const tm = e.target.closest('#bgrid [data-t]');
  grid.querySelectorAll('.hl').forEach(x => x.classList.remove('hl'));
  grid.querySelectorAll('path.hot').forEach(x => x.classList.remove('hot'));
  if (!tm) return;
  const nodes = new Set();
  grid.querySelectorAll(`[data-t="${CSS.escape(tm.dataset.t)}"]`).forEach(x => { x.classList.add('hl'); nodes.add(x.closest('[data-node]').dataset.node); });
  grid.querySelectorAll('path').forEach(p => { if (nodes.has(p.dataset.from) && nodes.has(p.dataset.to)) p.classList.add('hot'); });
});
document.addEventListener('submit', async e => {
  if (e.target.id === 'login') {
    e.preventDefault();
    const pw = e.target.querySelector('#pw').value, msg = e.target.querySelector('#loginmsg'), btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; msg.textContent = '';
    try {
      const out = await post({ action: 'login', password: pw });
      if (out.ok) { if (out.token) { state.admin.token = out.token; writeSession('hbt.tok', out.token); } else state.admin.legacyPass = pw; closeModal(); updateAdminBtn(); toast('Logged in as organiser'); if (route().page === 'admin') render(); else location.hash = '#/admin'; }
      else { msg.className = 'msg msg--err'; msg.textContent = out.error === 'locked' ? 'Too many wrong passwords were tried, so sign-in is paused for 15 minutes. Organisers already signed in can keep working.' : out.error && out.error !== 'auth' ? out.error : 'That password is not right. Check it and try again.'; }
    } catch { msg.className = 'msg msg--err'; msg.textContent = 'Could not reach the Google Sheet. Check your connection and try again.'; }
    btn.disabled = false; return;
  }
  const form = e.target.closest('form.ed'); if (!form) return;
  e.preventDefault();
  const id = form.dataset.id, fd = new FormData(form), m = BY_ID.get(id);
  const next = { ...r(id), a: (fd.get('a') || '').trim(), b: (fd.get('b') || '').trim() };
  const known = n => !n || state.teams.some(t => norm(t.name) === norm(n));
  if (!known(next.a) || !known(next.b)) { toast('Pick team names from the list so they match the sheet exactly.', true); return; }
  form.removeAttribute('data-editing');
  commit(id, next, `${code(m)}: teams saved`);
});
window.addEventListener('online', () => { setSync(); load(); });
window.addEventListener('offline', setSync);
window.addEventListener('hashchange', () => { closeModal(); render(); });
window.addEventListener('resize', () => { moveInk(); placeThumbs(); if (route().page === 'bracket') drawWires(false); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
document.fonts?.ready?.then(() => { moveInk(); placeThumbs(); if (route().page === 'bracket') drawWires(false); });

render();
load();
if (API_URL) setInterval(() => { if (!document.hidden) load(); }, Math.max(10, REFRESH_SECONDS) * 1000);
setInterval(() => { if (!document.hidden && route().page === 'home') tickCount(); }, 15000);
setInterval(() => { if (!document.hidden && route().page === 'home' && !state.connected) refresh(); }, 60000);
