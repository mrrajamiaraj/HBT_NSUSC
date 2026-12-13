import { SEED } from './data.js?v=20261214034857';
import { API_URL, REFRESH_SECONDS } from './config.js?v=20261214034857';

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
  admin: { pass: readSession('hbt.pass'), filter: 'next', q: '' },
  pending: new Map(),
};

function read(k) { try { return localStorage.getItem(k); } catch { return null; } }
function write(k, v) { try { localStorage.setItem(k, v); } catch { /* storage off */ } }
function readSession(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function writeSession(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { /* storage off */ } }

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
const initials = n => String(n).replace(/^team\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const ICON = {
  go: '<span class="go" aria-hidden="true"><svg viewBox="0 0 24 24"><polyline points="9,5 16,12 9,19"/></svg></span>',
  trophy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/><line x1="12" y1="14" x2="12" y2="18"/><path d="M8 21h8l-1-3H9z"/></svg>',
  teams: '<svg viewBox="0 0 48 48"><circle cx="18" cy="17" r="6"/><circle cx="32" cy="19" r="5"/><path d="M6 38c0-7 5-11 12-11s12 4 12 11"/><path d="M28 30c1-.6 2.4-1 4-1 5 0 9 3 9 8"/></svg>',
  shuttle: '<svg viewBox="0 0 48 48"><circle cx="14" cy="34" r="6"/><path d="M18 30 34 8M18 30l20-12M18 30l23-2"/><path d="M34 8l7 20"/></svg>',
  court: '<svg viewBox="0 0 48 48"><rect x="5" y="12" width="38" height="24"/><line x1="24" y1="12" x2="24" y2="36"/><line x1="16" y1="12" x2="16" y2="36"/><line x1="32" y1="12" x2="32" y2="36"/><line x1="5" y1="24" x2="16" y2="24"/><line x1="32" y1="24" x2="43" y2="24"/></svg>',
  clock: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="17"/><polyline points="24,13 24,24 32,29"/></svg>',
};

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
  return { rows: list, complete: done === ms.length && ms.length > 0, played: done, total: ms.length };
}
function placeholder(src) {
  if (src.startsWith('W:')) return `Winner ${src.slice(2).replace(/^WSF/, 'SF').replace(/^WF$/, 'final')}`;
  return `Group ${src[0]} ${src[1] === '1' ? 'winner' : 'runner-up'}`;
}
function slot(seg, src) {
  if (src.startsWith('W:')) return winnerOf(src.slice(2));
  const st = standings(seg, src[0]);
  return st.complete ? (st.rows[+src[1] - 1]?.name || null) : null;
}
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
function sideName(m, i) { const s = sides(m)[i]; return s ? { name: s, tbd: false } : { name: placeholder(i ? m.src_b : m.src_a), tbd: true }; }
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
  if (state.error) { el.className = 'sync'; el.innerHTML = '<span class="dot"></span>Reconnecting'; return; }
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
const head = (title, lede, tools = '') => `<div class="page__head"><div><h1 class="h1"><span>${title}</span></h1>${lede ? `<p class="lede rv" style="--i:1">${lede}</p>` : ''}</div>${tools ? `<div class="tools rv" style="--i:2">${tools}</div>` : ''}</div>`;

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
  return `<button type="button" class="row hit rvx ${st === 'live' ? 'is-live' : ''} ${m.seg === 'W' ? 'is-w' : ''}" style="--i:${i}" data-match="${esc(m.id)}" aria-label="${esc(code(m))}: ${esc(A.name)} versus ${esc(B.name)}, ${hm(m.start)}, court ${m.court}">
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
  <section class="hero" id="hero">
    <div class="hero__par"><img class="hero__img" src="assets/img/hero.jpg" alt="" width="1600" height="992"></div>
    <canvas id="sparks" aria-hidden="true"></canvas>
    <div class="wrap hero__in">
      <h1 class="hero__title"><span class="ln"><span>Hustlers</span></span><span class="ln"><span>badminton</span></span><span class="ln"><span>2026</span></span></h1>
      <p class="hero__meta">Monday 14 December at NSU Indoor Ground. Forty doubles teams, three courts and one long day, from the first serve at 10:00 AM to both finals tonight.</p>
      <div class="hero__row"><div class="count" id="count"></div>
        <a class="cta" href="#/fixtures">See the fixtures</a><a class="cta cta--ghost" href="#/bracket">Open the bracket</a></div>
    </div>
  </section>
  <div data-part="ticker">${tickerPart()}</div>
  <div class="wrap page">
    <section class="stats" aria-label="Tournament in numbers">
      ${[[40, 'Teams', ICON.teams], [80, 'Players', ICON.shuttle], [78, 'Matches', ICON.clock], [3, 'Courts', ICON.court]].map(([n, l, ic], i) =>
        `<div class="stat rv" style="--i:${i}"><span class="stat__ico" aria-hidden="true">${ic}</span><div class="stat__n" data-to="${n}">${n}</div><div class="stat__l">${l}</div><span class="stat__bar" style="--i:${i}"></span></div>`).join('')}
    </section>
    <section class="section" aria-labelledby="oc">
      <div class="page__head"><h2 class="h2 rv" id="oc">On court</h2><p class="note rv" style="--i:1">Tap a court for the match details. ${state.connected ? 'Organisers update each court as matches start and end.' : 'Shown from the official schedule.'}</p></div>
      <div class="courts" data-part="courts">${courtsPart()}</div>
    </section>
    <section class="section" aria-labelledby="un">
      <h2 class="h2 rv" id="un">Coming up</h2>
      <div class="list" data-part="next">${nextPart()}</div>
      <p class="note rv" style="margin-top:14px"><a href="#/fixtures">See every match of the day</a></p>
    </section>
    <section class="section" aria-labelledby="dy">
      <h2 class="h2 rv" id="dy">The day at a glance</h2>
      <div data-part="ruler">${rulerPart()}</div>
      <p class="note">Report at least 30 minutes before your scheduled match.</p>
    </section>
  </div>`;
}

function tickerPart() {
  const done = MATCHES.filter(m => status(m) === 'done' && winnerOf(m.id)).sort((x, y) => y.start - x.start).slice(0, 14);
  const live = MATCHES.filter(m => status(m) === 'live');
  let items;
  if (done.length || live.length) {
    items = [
      ...live.map(m => { const [A, B] = sides(m); return `<span class="ticker__item"><span class="chip chip--live">Live</span>${esc(code(m))} <b>${esc(A || '')}</b> v <b>${esc(B || '')}</b> <span class="sc">${esc(r(m.id).score || '')}</span></span>`; }),
      ...done.map(m => { const w = winnerOf(m.id); const [A, B] = sides(m); const l = norm(w) === norm(A) ? B : A;
        return `<span class="ticker__item">${esc(code(m))} <b class="w">${esc(w)}</b> beat <b>${esc(l || '')}</b> <span class="sc">${esc(r(m.id).score || '')}</span></span>`; }),
    ];
  } else {
    items = [[600, 'First serve, men’s groups on all three courts'], [840, 'Court 3 becomes the women’s court'], [960, 'Men’s Round of 16 begins'], [1080, 'Semi-finals, best of 3'], [1190, 'Both finals'], [1245, 'Awards ceremony']]
      .map(([t, s]) => `<span class="ticker__item"><span class="sc">${hm(t)}</span> ${esc(s)}</span>`);
  }
  const lab = done.length || live.length ? 'Results' : 'Today';
  return `<div class="ticker" aria-label="${lab}"><span class="ticker__lab">${lab}</span><div class="ticker__track" style="padding-left:110px">${items.join('')}${items.join('')}</div></div>`;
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
    const moving = st === 'live' || st === 'now';
    const rally = `<svg class="rally" viewBox="0 0 134 61" preserveAspectRatio="none" aria-hidden="true">
      <circle class="player" cx="24" cy="18" r="2.4"/><circle class="player" cx="30" cy="44" r="2.4" style="animation-delay:.3s"/>
      <circle class="player player--b" cx="106" cy="20" r="2.4" style="animation-delay:.15s"/><circle class="player player--b" cx="100" cy="42" r="2.4" style="animation-delay:.45s"/>
      ${moving && !REDUCED ? `<circle r="1.5" fill="#fff"><animateMotion dur="2.4s" repeatCount="indefinite" path="M30,42 Q67,-6 104,20 Q67,8 26,18 Q67,-2 100,42 Q67,10 30,42" /></circle>` : ''}</svg>`;
    return `<article class="court rvp ${st === 'done' ? 'court--idle' : ''} ${st === 'live' ? 'court--live' : ''} ${st === 'now' ? 'court--now' : ''}" style="--i:${i}">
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
        ${rally}${side(A, 0)}${side(B, 1)}
        <button class="court__open" type="button" data-match="${esc(m.id)}" aria-label="Court ${c}: ${esc(code(m))}, ${esc(A.name)} versus ${esc(B.name)}. Open match details"></button>
      </div>
      <div class="court__meta"><span>${esc(code(m))}, ${esc(label(m))}</span><span>${m.bo3 ? 'Best of 3' : 'One set to 21'}</span></div>
    </article>`;
  }).join('');
}

function nextPart() {
  const { now, before, after } = dayState();
  const all = [...MATCHES].sort((x, y) => x.start - y.start || x.court - y.court);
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
  const marks = keys.map(([t, b, w], i) => `<div class="ruler__mark ${w ? 'is-w' : ''} ${i % 2 ? 'lo' : ''} ${t < nowMin && !before ? 'past' : ''}" style="left:${pos(t)}%"><b>${hm(t)}</b><span>${esc(b)}</span></div>`).join('');
  const needle = today && !before && !after ? `<div class="ruler__fill" style="width:${pos(now.min)}%"></div><div class="ruler__now" style="left:${pos(now.min)}%"><span>Now ${hm(now.min)}</span></div>` : after ? '<div class="ruler__fill" style="width:100%"></div>' : '';
  return `<div class="ruler"><div class="ruler__track">${hours.join('')}${needle}${marks}</div></div>`;
}

/* ============================================================ fixtures */
function fixtures() {
  const q = norm(state.query);
  const list = MATCHES.filter(m => state.fixSeg === 'all' || m.seg === state.fixSeg)
    .filter(m => !q || sides(m).some(s => s && norm(s).includes(q)) || norm(m.id).includes(q))
    .sort((x, y) => x.start - y.start || x.court - y.court);
  const sessions = [['morning', 'Morning', 600, 840, 'All three courts, men’s groups.'], ['afternoon', 'Afternoon', 840, 1080, 'Men’s groups end at 4:00 PM, then the Round of 16. Court 3 is the women’s court.'], ['finals', 'Finals', 1080, 1440, 'Semi-finals and finals are best of 3.']];
  let n = 0;
  const body = sessions.map(([id, name, a, b, note]) => {
    const ms = list.filter(m => m.start >= a && m.start < b);
    if (!ms.length) return '';
    return `<section class="session" id="s-${id}"><div class="session__head rv"><h2 class="h2">${name}</h2><span class="session__count">${ms.length}</span><p class="note">${hm(a)} to ${hm(Math.min(b, LAST_END))}. ${esc(note)}</p></div><div class="list">${ms.map(m => row(m, n++)).join('')}</div></section>`;
  }).join('');
  const jump = `<nav class="jump" aria-label="Jump to session">${sessions.map(([id, name]) => `<a href="#s-${id}" data-jump="s-${id}">${name}</a>`).join('')}</nav>`;
  return `<div class="wrap page">
    ${head('Fixtures', 'Every match of the day in order. Tap a match for teams, players and scores. One-set matches are planned at 20 minutes each, including the changeover.',
      `${segButtons(state.fixSeg, true, 'fixseg')}<label class="vh" for="fq">Find a team</label><input id="fq" class="search" type="search" placeholder="Find a team" value="${esc(state.query)}" autocomplete="off">`)}
    ${jump}
    ${body || `<p class="empty">No matches for “${esc(state.query)}”. Check the spelling, or clear the search to see every match.</p>`}
  </div>`;
}

/* ============================================================== groups */
function groups() {
  const seg = state.seg;
  const gs = seg === 'M' ? 'ABCDEFGH'.split('') : ['A', 'B'];
  const cards = gs.map((g, gi) => {
    const st = standings(seg, g);
    const ms = groupMatches(seg, g).sort((x, y) => x.start - y.start);
    const rows = st.rows.map((t, ti) => `<button type="button" class="stand__row hit ${st.played && ti < 2 ? 'q' : ''}" data-team="${esc(t.name)}">
      <span>${tn(t.name)}<span class="bar"><i style="--w:${(t.pts / 6 * 100).toFixed(0)}%"></i></span></span><span>${t.p}</span><span>${t.w}</span><span>${t.l}</span><span class="pts">${t.pts}</span></button>`).join('');
    const mini = ms.map(m => {
      const w = winnerOf(m.id);
      const nm = x => `<b class="${w && norm(w) === norm(x) ? 'w' : ''}">${esc(x)}</b>`;
      const s2 = status(m);
      return `<button type="button" class="mini__row hit" data-match="${esc(m.id)}"><span class="mini__t">${hm(m.start).replace(' ', ' ')}</span><span>${nm(m.a)} v ${nm(m.b)}</span><span>${s2 === 'live' ? '<span class="chip chip--live">Live</span>' : esc(r(m.id).score || `C${m.court}`)}</span></button>`;
    }).join('');
    return `<section class="group rvp" style="--i:${gi}"><div class="group__head"><div class="plate ${seg === 'W' ? 'plate--w' : ''}"><span>${g}</span></div><h2 class="h3">Group ${g}</h2><span class="group__prog">${st.played} of ${st.total}<br>played</span></div>
      <div class="stand"><div class="stand__row head"><span>Team</span><span title="Played">P</span><span title="Won">W</span><span title="Lost">L</span><span title="Points">Pts</span></div>${rows}</div>
      <div class="mini">${mini}</div></section>`;
  }).join('');
  return `<div class="wrap page">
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
    return `<section class="round rv" style="--i:${ri}"><h2 class="round__name">${name}</h2><p class="round__time">From ${hm(t0)}${ms[0].bo3 ? ', best of 3' : ', one set to 21'}</p>
      <div class="round__col">${ms.map(node).join('')}${champ}</div></section>`;
  }).join('');
  return `<div class="wrap page">
    ${head('Bracket', `${seg === 'M' ? 'Group winners meet runners-up from the paired group: A with H, B with G, C with F, D with E.' : 'Each group winner meets the other group’s runner-up.'} Names fill in as groups and matches finish. Point at a team to trace its path.`, segButtons(seg, false))}
    <div class="bracket"><div class="bracket__grid" id="bgrid"><svg class="bracket__wires" id="wires" aria-hidden="true"></svg>${cols}</div></div>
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
function teamsPage() {
  const seg = state.seg, q = norm(state.teamQuery);
  const gs = seg === 'M' ? 'ABCDEFGH'.split('') : ['A', 'B'];
  const firstOf = name => MATCHES.filter(m => m.stage === 'group' && (m.a === name || m.b === name)).sort((x, y) => x.start - y.start)[0];
  const items = gs.flatMap(g => state.teams.filter(t => t.seg === seg && t.group === g))
    .filter(t => !q || norm(t.name).includes(q) || norm(t.p1).includes(q) || norm(t.p2).includes(q))
    .map((t, i) => {
      const f = firstOf(t.name);
      return `<button type="button" class="team hit rvp" style="--i:${Math.min(i, 12)}" data-team="${esc(t.name)}">
        <span class="mono ${seg === 'W' ? 'mono--w' : ''}"><span>${esc(initials(t.name))}</span></span>
        <span><span class="team__top">${tn(t.name)}${chipFor(t.desig)}</span>
        <span class="team__players" style="display:block">${t.p1 ? `${esc(t.p1)} and ${esc(t.p2)}` : 'Players to be confirmed'}</span>
        <span class="team__meta" style="display:block">Group ${t.group}. First match ${f ? `${hm(f.start)} on court ${f.court}` : ''}</span></span></button>`;
    }).join('');
  return `<div class="wrap page">
    ${head('Teams', `${seg === 'M' ? '32 male doubles teams' : '8 female doubles teams'}, listed by group. GM is a general member team, PM a probationary member team. Tap a team for its matches.`,
      `${segButtons(seg, false)}<label class="vh" for="tq">Find a team or player</label><input id="tq" class="search" type="search" placeholder="Find a team or player" value="${esc(state.teamQuery)}" autocomplete="off">`)}
    <div class="teams">${items || `<p class="empty">No team or player matches “${esc(state.teamQuery)}”.</p>`}</div>
  </div>`;
}

/* =============================================================== rules */
function rulesPage(sub) {
  const R = SEED.rules;
  const li = arr => arr.map(x => `<li>${esc(x)}</li>`).join('');
  const match = R.match.map((x, i) => `<li data-n="${String(i + 1).padStart(2, '0')}"><div>${esc(x.text)}${x.sub ? `<ul><li>${esc(x.sub)}</li></ul>` : ''}</div></li>`).join('');
  const ord = arr => arr.map((x, i) => `<li data-n="${i + 1}"><div>${esc(x)}</div></li>`).join('');
  const open = id => (!sub || sub === id) ? 'open' : '';
  const sec = (id, title, count, body, i) => `<details id="${id}" ${open(id)} class="rv" style="--i:${i}"><summary><span class="acc__ico" aria-hidden="true"></span>${title}<small>${count}</small></summary><div class="acc__body">${body}</div></details>`;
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
    ${sets.length ? `<div class="sets">${sets.map((s, i) => `<span class="set" style="--i:${i}">${s[0]}–${s[1]}</span>`).join('')}</div>` : ''}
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
  openModal(`<div style="display:flex;gap:14px;align-items:center;margin-right:40px"><span class="mono ${t.seg === 'W' ? 'mono--w' : ''}"><span>${esc(initials(t.name))}</span></span>
      <div><p class="mk" style="margin:0">${t.seg === 'W' ? 'Female' : 'Male'} doubles, group ${t.group}</p><h2 class="mh" id="modaltitle" style="margin:2px 0 0">${esc(t.name)}</h2></div></div>
    <p style="margin:14px 0 0;color:var(--soft)">${t.p1 ? `${esc(t.p1)} and ${esc(t.p2)}` : 'Players to be confirmed'} ${chipFor(t.desig)}</p>
    <div class="facts"><div><b>${st.played ? pos + 1 : '–'}</b><span>Group position</span></div><div><b>${me ? me.pts : 0}</b><span>Points</span></div><div><b>${me ? `${me.w}–${me.l}` : '0–0'}</b><span>Won and lost</span></div></div>
    <div class="mlist">${lst}</div>`);
}
function loginModal() {
  if (!API_URL) { openModal('<h2 class="mh" id="modaltitle">Organiser login</h2><p>Score updates need the Google Sheet connection, which isn’t set up yet.</p>'); return; }
  openModal(`<p class="mk">Organisers only</p><h2 class="mh" id="modaltitle">Admin login</h2>
    <form id="login"><div class="field"><label for="pw">Password</label><input class="input" id="pw" type="password" autocomplete="current-password" required autofocus></div>
    <div style="margin-top:16px;display:flex;gap:10px"><button class="btn" type="submit">Log in</button><button class="btn btn--ghost" type="button" data-close>Cancel</button></div>
    <p class="msg" id="loginmsg" role="alert"></p></form>`);
}

/* ============================================================== toasts */
function toast(msg, err) {
  const el = document.createElement('div'); el.className = `toast ${err ? 'toast--err' : ''}`; el.textContent = msg;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 2600);
}

/* =============================================================== admin */
function deskMatch(c) {
  const ms = MATCHES.filter(m => m.court === c).sort((x, y) => x.start - y.start);
  return ms.filter(m => status(m) === 'live').pop() || ms.find(m => status(m) === 'scheduled') || null;
}
function deskPart() {
  return [1, 2, 3].map(c => {
    const m = deskMatch(c);
    if (!m) return `<div class="dk"><div class="dk__top"><span class="court__no">Court <b>${c}</b></span></div><p class="dk__sub">All matches on this court are finished.</p></div>`;
    const st = status(m);
    const [A, B] = [sideName(m, 0), sideName(m, 1)];
    let sets = parseScore(r(m.id).score); if (!sets.length) sets = [[0, 0]];
    const cur = sets[sets.length - 1];
    const ready = !A.tbd && !B.tbd;
    const off = st !== 'live' ? 'disabled' : '';
    const side = (s, i) => `<div class="dk__side">${tnS(s)}<div class="dk__pts" data-dkpts="${m.id}-${i}">${cur[i]}</div>
      <div class="dk__btns"><button type="button" data-dk="minus" data-id="${m.id}" data-side="${i}" aria-label="Take a point from ${esc(s.name)}" ${off}>−</button><button type="button" data-dk="plus" data-id="${m.id}" data-side="${i}" aria-label="Point to ${esc(s.name)}" ${off}>+1</button></div></div>`;
    return `<div class="dk ${st === 'live' ? 'is-live' : ''}">
      <div class="dk__top"><span class="court__no">Court <b>${c}</b></span><span class="dk__sub">${st === 'live' ? '<span class="pulse"></span>Live' : `Next, ${hm(m.start)}`}</span></div>
      <div class="dk__sub">${esc(code(m))}, ${esc(label(m))}. ${m.bo3 ? 'Best of 3.' : 'One set to 21.'}</div>
      <div class="dk__score">${side(A, 0)}${side(B, 1)}</div>
      ${m.bo3 ? `<div class="dk__sets">${sets.map((s, i) => `<span class="${i === sets.length - 1 ? 'cur' : ''}">Set ${i + 1}: ${s[0]}–${s[1]}</span>`).join('')}</div>` : ''}
      <div class="dk__act">${st !== 'live'
        ? `<button class="btn" type="button" data-dk="start" data-id="${m.id}" ${ready ? '' : 'disabled title="Both teams must be known first"'}>Start match</button>`
        : `${m.bo3 && sets.length < 3 ? `<button class="btn btn--ghost" type="button" data-dk="newset" data-id="${m.id}">Next set</button>` : ''}<button class="btn btn--green" type="button" data-dk="finish" data-id="${m.id}">Finish match</button>`}</div>
      <div class="dk__save" data-dksave="${m.id}">${state.pending.has(m.id) ? 'Saving…' : ''}</div>
    </div>`;
  }).join('');
}
function adminPage() {
  if (!API_URL) return `<div class="wrap page">${head('Organiser panel', 'Score updates need the Google Sheet connection, which isn’t set up yet.')}</div>`;
  if (!state.admin.pass) {
    return `<div class="wrap page">${head('Organiser panel', 'Log in to update scores, match status and the bracket.')}
      <div class="card rv" style="max-width:420px"><button class="btn" type="button" data-login>Log in</button></div></div>`;
  }
  const f = state.admin.filter, q = norm(state.admin.q);
  let list = [...MATCHES].sort((x, y) => x.start - y.start || x.court - y.court);
  if (f === 'next') list = list.filter(m => status(m) !== 'done');
  else if (f === 'ko') list = list.filter(m => m.stage !== 'group');
  else if (f === 'M' || f === 'W') list = list.filter(m => m.seg === f);
  if (q) list = list.filter(m => norm(m.id).includes(q) || sides(m).some(s => s && norm(s).includes(q)));
  const filters = [['next', 'Not finished'], ['all', 'All'], ['M', 'Male'], ['W', 'Female'], ['ko', 'Knockouts']];
  return `<div class="wrap page">
    ${head('Organiser panel', `Changes reach the public site within ${REFRESH_SECONDS} seconds. Knockout names fill in by themselves from group results and winners.`, '<button class="btn btn--ghost" type="button" id="logout">Log out</button>')}
    <h2 class="h2 rv">Live desk</h2>
    <p class="note rv" style="margin-top:-6px">Start the match on each court, tap +1 for every point, then finish it. Each tap saves to the sheet.</p>
    <div class="desk" data-part="desk">${deskPart()}</div>
    <h2 class="h2">All matches</h2>
    <div class="admin-bar"><div class="seg" role="group" aria-label="Show"><span class="seg__thumb" aria-hidden="true"></span>${filters.map(([k, l]) => `<button type="button" data-afilter="${k}" aria-pressed="${f === k}">${l}</button>`).join('')}</div>
      <input class="search" id="aq" type="search" placeholder="Find a team or match" value="${esc(state.admin.q)}" aria-label="Find a team or match"></div>
    <datalist id="teamlist">${state.teams.map(t => `<option value="${esc(t.name)}">`).join('')}</datalist>
    <div class="list">${list.map(editor).join('') || '<p class="empty">Nothing to show for this filter.</p>'}</div>
  </div>`;
}
function editor(m) {
  const x = r(m.id); const [a, b] = sides(m); const ko = m.stage !== 'group';
  const auto = i => ko ? (slot(m.seg, i ? m.src_b : m.src_a) || placeholder(i ? m.src_b : m.src_a)) : '';
  const st = x.status || (x.winner ? 'done' : 'scheduled');
  const winOpts = [a, b].filter(Boolean).map(n => `<option value="${esc(n)}" ${x.winner && norm(x.winner) === norm(n) ? 'selected' : ''}>${esc(n)}</option>`).join('');
  return `<form class="ed" data-id="${esc(m.id)}">
    <div class="ed__id">${esc(code(m))}<small>${hm(m.start)}, court ${m.court}<br>${esc(label(m))}</small></div>
    <div class="ed__teams">${ko ? `<input class="input" name="a" list="teamlist" value="${esc(x.a || '')}" placeholder="${esc(auto(0))}" aria-label="${esc(code(m))} first team"><input class="input" name="b" list="teamlist" value="${esc(x.b || '')}" placeholder="${esc(auto(1))}" aria-label="${esc(code(m))} second team">` : `${tn(m.a)}<span class="note">v</span>${tn(m.b)}`}</div>
    <div class="ed__ctrl"><input class="input" name="score" value="${esc(x.score || '')}" placeholder="${m.bo3 ? '21-18, 19-21, 21-15' : '21-18'}" aria-label="${esc(code(m))} score">
      <select class="input" name="winner" aria-label="${esc(code(m))} winner"><option value="">No winner yet</option>${winOpts}</select>
      <select class="input" name="status" aria-label="${esc(code(m))} status"><option value="scheduled" ${st === 'scheduled' ? 'selected' : ''}>Scheduled</option><option value="live" ${st === 'live' ? 'selected' : ''}>Live</option><option value="done" ${st === 'done' ? 'selected' : ''}>Finished</option></select></div>
    <div class="ed__save"><button class="btn" type="submit">Save</button><span class="msg" role="status"></span></div>
  </form>`;
}
const saveTimers = new Map();
function queueSave(id, immediate) {
  state.pending.set(id, true);
  const mark = document.querySelector(`[data-dksave="${id}"]`); if (mark) mark.textContent = 'Saving…';
  clearTimeout(saveTimers.get(id));
  saveTimers.set(id, setTimeout(() => saveNow(id), immediate ? 0 : 700));
}
async function saveNow(id) {
  const x = r(id), m = BY_ID.get(id);
  const body = { action: 'update', password: state.admin.pass, id, score: x.score || '', winner: x.winner || '', status: x.status || 'scheduled' };
  if (m.stage !== 'group') { body.a = x.a || ''; body.b = x.b || ''; }
  try {
    const out = await post(body);
    if (out.ok) { state.pending.delete(id); const mark = document.querySelector(`[data-dksave="${id}"]`); if (mark) mark.textContent = 'Saved'; }
    else if (out.error === 'auth') { state.pending.delete(id); state.admin.pass = null; writeSession('hbt.pass', null); updateAdminBtn(); toast('Your login has expired. Log in again.', true); render(); }
    else { toast(out.error || 'Not saved. Try again.', true); state.pending.delete(id); }
  } catch { toast('Not saved: no connection to the sheet. Retrying.', true); setTimeout(() => saveNow(id), 4000); }
}
function deskAction(act, id, side) {
  const m = BY_ID.get(id); const x = { ...r(id) };
  let sets = parseScore(x.score); if (!sets.length) sets = [[0, 0]];
  const [A, B] = sides(m);
  if (act === 'start') { x.status = 'live'; if (!x.score) x.score = '0-0'; toast(`${code(m)} started on court ${m.court}`); }
  if (act === 'plus' || act === 'minus') { const cur = sets[sets.length - 1]; cur[side] = Math.max(0, cur[side] + (act === 'plus' ? 1 : -1)); x.score = fmtScore(sets); }
  if (act === 'newset') { sets.push([0, 0]); x.score = fmtScore(sets); }
  if (act === 'finish') {
    let wa = 0, wb = 0; sets.forEach(([p, q]) => { if (p > q) wa++; else if (q > p) wb++; });
    if (wa === wb) { toast('The score is level. Add the deciding points first.', true); return; }
    const w = wa > wb ? A : B;
    openModal(`<p class="mk">Confirm result</p><h2 class="mh" id="modaltitle">Finish ${esc(code(m))}?</h2><p><b style="color:var(--shuttle)">${esc(w)}</b> win ${esc(fmtScore(sets))}.</p>
      <div style="display:flex;gap:10px;margin-top:16px"><button class="btn btn--green" type="button" data-confirm-finish="${esc(id)}" data-w="${esc(w)}" autofocus>Finish match</button><button class="btn btn--ghost" type="button" data-close>Keep playing</button></div>`);
    return;
  }
  state.res[id] = x;
  queueSave(id);
  const desk = document.querySelector('[data-part="desk"]');
  if (desk) { desk.innerHTML = deskPart(); if (act === 'plus') desk.querySelector(`[data-dkpts="${id}-${side}"]`)?.classList.add('bump'); }
}
function updateAdminBtn() {
  const b = document.getElementById('adminbtn'), l = document.getElementById('adminlabel');
  b.classList.toggle('is-in', !!state.admin.pass); l.textContent = state.admin.pass ? 'Admin panel' : 'Admin';
}

/* =============================================================== router */
const PAGES = { home, fixtures, groups, bracket, teams: teamsPage, rules: rulesPage, admin: adminPage };
function route() { const h = location.hash.replace(/^#\/?/, ''); const [p, sub] = h.split('/'); return { page: PAGES[p] ? p : 'home', sub }; }
let lastPage = null, enterTimer = null;
function render() {
  const { page, sub } = route();
  const view = document.getElementById('view');
  const entering = page !== lastPage;
  const keep = document.activeElement && ['fq', 'tq', 'aq'].includes(document.activeElement.id) ? document.activeElement.id : null;
  const caret = keep ? document.activeElement.selectionStart : 0;
  view.innerHTML = page === 'rules' ? rulesPage(sub) : PAGES[page]();
  if (entering) { view.classList.add('is-entering'); clearTimeout(enterTimer); enterTimer = setTimeout(() => view.classList.remove('is-entering'), 1800); }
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
    const parts = { ticker: tickerPart, courts: courtsPart, next: nextPart, ruler: rulerPart };
    for (const [k, fn] of Object.entries(parts)) { const el = document.querySelector(`[data-part="${k}"]`); if (el) el.innerHTML = fn(); }
    tickCount(false);
    return;
  }
  if (!document.getElementById('modal').hidden) return;
  if (page === 'admin' && (document.querySelector('[data-editing]') || state.pending.size)) return;
  render();
}
function afterRender(page, entering) {
  moveInk(); placeThumbs();
  if (page === 'home') { startHero(); tickCount(true); if (entering) countUp(); }
  else stopHero();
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
function countUp() {
  if (REDUCED) return;
  document.querySelectorAll('.stat__n[data-to]').forEach((el, i) => {
    const to = +el.dataset.to, t0 = performance.now() + i * 120, dur = 1300;
    el.textContent = '0';
    const step = now => { const p = Math.min(1, Math.max(0, (now - t0) / dur)); el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
function tickCount(force) {
  const el = document.getElementById('count'); if (!el) return;
  const { now, today, before, after } = dayState();
  if (before) {
    let secs;
    if (today) secs = Math.max(0, (FIRST_SERVE - now.min) * 60 - now.sec);
    else secs = Math.max(0, Math.floor((Date.parse('2026-12-14T10:00:00+06:00') - Date.now()) / 1000));
    const h = Math.floor(secs / 3600), m = Math.floor(secs % 3600 / 60), s = secs % 60;
    const vals = [[h, 'hours'], [m, 'min'], [s, 'sec']];
    if (force || !el.querySelector('[data-u]')) {
      el.innerHTML = vals.map(([v, l], i) => `${i ? '<span class="count__sep">:</span>' : ''}<span class="count__u"><span class="count__n" data-u="${i}">${String(v).padStart(2, '0')}</span><span class="count__l">${l}</span></span>`).join('') + '<span class="count__cap">until the first serve at 10:00 AM</span>';
    } else {
      vals.forEach(([v], i) => { const n = el.querySelector(`[data-u="${i}"]`); const txt = String(v).padStart(2, '0'); if (n && n.textContent !== txt) { n.textContent = txt; n.classList.remove('tick'); void n.offsetWidth; n.classList.add('tick'); } });
    }
  } else {
    const live = MATCHES.filter(m => status(m) === 'live').length;
    const html = after ? '<span class="count__u"><span class="count__n">Full time</span><span class="count__l">see the bracket for the champions</span></span>'
      : `<span class="count__u"><span class="count__n">${live ? `${live} live` : 'On now'}</span><span class="count__l">${live ? 'matches on court' : 'play runs until the finals'}</span></span>`;
    if (el.innerHTML !== html) el.innerHTML = html;
  }
}

/* hero sparks and parallax */
let heroRAF = null, heroBound = false;
function startHero() {
  const hero = document.getElementById('hero'), cv = document.getElementById('sparks');
  if (!hero || !cv) return;
  cancelAnimationFrame(heroRAF);
  if (!heroBound) {
    heroBound = true;
    const move = (dx, dy) => { const p = document.querySelector('.hero__par'); if (p && !REDUCED) p.style.transform = `translate3d(${dx}px, ${dy + Math.min(scrollY, 600) * .22}px, 0)`; };
    let mx = 0, my = 0;
    window.addEventListener('mousemove', e => { mx = -(e.clientX / innerWidth - .5) * 18; my = -(e.clientY / innerHeight - .5) * 12; move(mx, my); }, { passive: true });
    window.addEventListener('scroll', () => move(mx, my), { passive: true });
  }
  if (REDUCED) return;
  const ctx = cv.getContext('2d');
  let W = 0, H = 0;
  const size = () => { const dpr = Math.min(2, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  size();
  const N = innerWidth < 700 ? 28 : 56;
  const mk = () => ({ x: W * (.45 + Math.random() * .55), y: H * (.25 + Math.random() * .6), vx: .3 + Math.random() * 1.1, vy: -(.2 + Math.random() * .9), life: 0, max: 80 + Math.random() * 140, r: .6 + Math.random() * 1.8 });
  const ps = Array.from({ length: N }, () => { const p = mk(); p.life = Math.random() * p.max; return p; });
  const frame = () => {
    if (!cv.isConnected) return;
    if (document.hidden) { heroRAF = requestAnimationFrame(frame); return; }
    if (cv.clientWidth !== W) size();
    ctx.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.life++; p.x += p.vx; p.y += p.vy; p.vy -= .004;
      if (p.life > p.max || p.x > W + 10 || p.y < -10) Object.assign(p, mk());
      const a = Math.sin(Math.PI * p.life / p.max);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(251, ${120 + Math.floor(p.r * 30)}, 60, ${(a * .85).toFixed(3)})`; ctx.fill();
    }
    heroRAF = requestAnimationFrame(frame);
  };
  heroRAF = requestAnimationFrame(frame);
}
function stopHero() { cancelAnimationFrame(heroRAF); }

/* =============================================================== events */
document.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('[data-close]')) { closeModal(); return; }
  const fin = t.closest('[data-confirm-finish]');
  if (fin) {
    const id = fin.dataset.confirmFinish;
    state.res[id] = { ...r(id), winner: fin.dataset.w, status: 'done' };
    closeModal(); queueSave(id, true); toast(`${code(BY_ID.get(id))} finished: ${fin.dataset.w} win`);
    const desk = document.querySelector('[data-part="desk"]'); if (desk) desk.innerHTML = deskPart();
    return;
  }
  const dk = t.closest('[data-dk]'); if (dk) { deskAction(dk.dataset.dk, dk.dataset.id, +dk.dataset.side); return; }
  const mt = t.closest('[data-match]'); if (mt && !t.closest('form.ed')) { matchModal(mt.dataset.match); return; }
  const tm = t.closest('[data-team]'); if (tm) { teamModal(tm.dataset.team); return; }
  if (t.closest('#adminbtn') || t.closest('[data-login]')) { if (state.admin.pass) location.hash = '#/admin'; else loginModal(); return; }
  const s = t.closest('[data-seg]'); if (s) { state.seg = s.dataset.seg; write('hbt.seg', state.seg); lastPage = null; render(); return; }
  const f = t.closest('[data-fixseg]'); if (f) { state.fixSeg = f.dataset.fixseg; render(); return; }
  const af = t.closest('[data-afilter]'); if (af) { state.admin.filter = af.dataset.afilter; render(); return; }
  const j = t.closest('[data-jump]'); if (j) { e.preventDefault(); document.getElementById(j.dataset.jump)?.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth' }); return; }
  const tg = t.closest('#toggleall');
  if (tg) { const ds = [...document.querySelectorAll('.acc details')]; const anyOpen = ds.some(d => d.open); ds.forEach(d => { d.open = !anyOpen; }); tg.textContent = anyOpen ? 'Open all' : 'Close all'; return; }
  if (t.closest('#logout')) { state.admin.pass = null; writeSession('hbt.pass', null); updateAdminBtn(); toast('Logged out'); render(); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
document.addEventListener('input', e => {
  if (e.target.id === 'fq') { state.query = e.target.value; render(); }
  if (e.target.id === 'tq') { state.teamQuery = e.target.value; render(); }
  if (e.target.id === 'aq') { state.admin.q = e.target.value; render(); }
});
document.addEventListener('focusin', e => { const f = e.target.closest('form.ed'); if (f) f.setAttribute('data-editing', ''); });
document.addEventListener('focusout', e => { const f = e.target.closest('form.ed'); if (f && !f.contains(e.relatedTarget)) f.removeAttribute('data-editing'); });
document.addEventListener('mouseover', e => {
  const grid = document.getElementById('bgrid'); if (!grid) return;
  const tm = e.target.closest('.node__team[data-t]');
  grid.querySelectorAll('.hl').forEach(x => x.classList.remove('hl'));
  grid.querySelectorAll('path.hot').forEach(x => x.classList.remove('hot'));
  if (!tm) return;
  const nodes = new Set();
  grid.querySelectorAll(`.node__team[data-t="${CSS.escape(tm.dataset.t)}"]`).forEach(x => { x.classList.add('hl'); nodes.add(x.closest('[data-node]').dataset.node); });
  grid.querySelectorAll('path').forEach(p => { if (nodes.has(p.dataset.from) && nodes.has(p.dataset.to)) p.classList.add('hot'); });
});
document.addEventListener('submit', async e => {
  if (e.target.id === 'login') {
    e.preventDefault();
    const pw = e.target.querySelector('#pw').value, msg = e.target.querySelector('#loginmsg'), btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true; msg.textContent = '';
    try {
      const out = await post({ action: 'login', password: pw });
      if (out.ok) { state.admin.pass = pw; writeSession('hbt.pass', pw); closeModal(); updateAdminBtn(); toast('Logged in as organiser'); if (route().page === 'admin') render(); else location.hash = '#/admin'; }
      else { msg.className = 'msg msg--err'; msg.textContent = out.error && out.error !== 'auth' ? out.error : 'That password is not right. Check it and try again.'; }
    } catch { msg.className = 'msg msg--err'; msg.textContent = 'Could not reach the Google Sheet. Check your connection and try again.'; }
    btn.disabled = false; return;
  }
  const form = e.target.closest('form.ed'); if (!form) return;
  e.preventDefault();
  const id = form.dataset.id, fd = new FormData(form);
  let st = fd.get('status'); const winner = fd.get('winner') || '';
  if (winner && st === 'scheduled') st = 'done';
  const x = { ...r(id), score: (fd.get('score') || '').trim(), winner, status: st };
  if (fd.has('a')) { x.a = (fd.get('a') || '').trim(); x.b = (fd.get('b') || '').trim(); }
  state.res[id] = x;
  const btn = form.querySelector('button'), msg = form.querySelector('.msg');
  btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Saving';
  state.pending.set(id, true);
  await saveNow(id);
  btn.disabled = false;
  if (!state.pending.has(id) && state.admin.pass) { msg.className = 'msg msg--ok'; msg.textContent = 'Saved'; form.removeAttribute('data-editing'); toast(`${code(BY_ID.get(id))} saved`); setTimeout(() => refresh(), 700); }
});
window.addEventListener('hashchange', () => { closeModal(); render(); });
window.addEventListener('resize', () => { moveInk(); placeThumbs(); if (route().page === 'bracket') drawWires(false); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
document.fonts?.ready?.then(() => { moveInk(); placeThumbs(); if (route().page === 'bracket') drawWires(false); });

render();
load();
if (API_URL) setInterval(() => { if (!document.hidden) load(); }, Math.max(10, REFRESH_SECONDS) * 1000);
setInterval(() => { if (!document.hidden && route().page === 'home') tickCount(false); }, 1000);
setInterval(() => { if (!document.hidden && route().page === 'home' && !state.connected) refresh(); }, 60000);
