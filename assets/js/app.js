import { SEED } from './data.js?v=202612140335';
import { API_URL, REFRESH_SECONDS } from './config.js?v=202612140335';

/* ------------------------------------------------------------------ state */
const EVENT_DATE = '2026-12-14';
const FIRST_SERVE = 600;
const MATCHES = SEED.matches;
const BY_ID = new Map(MATCHES.map(m => [m.id, m]));
const LAST_END = Math.max(...MATCHES.map(m => m.start + m.dur));

const state = {
  teams: SEED.teams.map(t => ({ ...t })),
  res: {},                 // id -> { a, b, score, winner, status }
  connected: false,
  error: false,
  updated: null,
  seg: read('hbt.seg') || 'M',
  fixSeg: 'all',
  query: '',
  teamQuery: '',
  admin: { pass: readSession('hbt.pass'), filter: 'next', q: '' },
};

function read(k) { try { return localStorage.getItem(k); } catch { return null; } }
function write(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } }
function readSession(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function writeSession(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { /* storage unavailable */ } }

/* ---------------------------------------------------------------- helpers */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
function clock(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return { t: `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')}`, ap: h < 12 ? 'AM' : 'PM' };
}
const hm = min => { const c = clock(min); return `${c.t} ${c.ap}`; };

function dhakaNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: (+p.hour) * 60 + (+p.minute) };
}

const r = id => state.res[id] || {};
const teamOf = name => state.teams.find(t => norm(t.name) === norm(name));

function parseScore(s) {
  if (!s) return [];
  return String(s).split(/[,;/]+/).map(x => x.trim().match(/^(\d+)\s*[-–:]\s*(\d+)$/)).filter(Boolean).map(x => [+x[1], +x[2]]);
}

/* ------------------------------------------------- standings and bracket */
function groupMatches(seg, g) { return MATCHES.filter(m => m.seg === seg && m.stage === 'group' && m.group === g); }

function standings(seg, g) {
  const ms = groupMatches(seg, g);
  const rows = new Map(state.teams.filter(t => t.seg === seg && t.group === g).map(t => [t.name, { name: t.name, p: 0, w: 0, l: 0, pts: 0, diff: 0 }]));
  let done = 0;
  for (const m of ms) {
    const w = r(m.id).winner;
    if (!w) continue;
    const A = rows.get(m.a), B = rows.get(m.b);
    if (!A || !B) continue;
    done++;
    const aWon = norm(w) === norm(m.a);
    A.p++; B.p++;
    (aWon ? A : B).w++; (aWon ? B : A).l++;
    (aWon ? A : B).pts += 2;
    const sets = parseScore(r(m.id).score);
    const d = sets.reduce((s, [x, y]) => s + x - y, 0);
    A.diff += d; B.diff -= d;
  }
  const list = [...rows.values()];
  const order = new Map([...rows.keys()].map((k, i) => [k, i]));
  const h2h = (x, y) => {
    const m = ms.find(m => (m.a === x.name && m.b === y.name) || (m.a === y.name && m.b === x.name));
    const w = m && r(m.id).winner;
    if (!w) return 0;
    return norm(w) === norm(x.name) ? -1 : 1;
  };
  list.sort((x, y) => {
    if (y.pts !== x.pts) return y.pts - x.pts;
    const tied = list.filter(z => z.pts === x.pts);
    if (tied.length === 2) { const h = h2h(x, y); if (h) return h; }
    return (y.diff - x.diff) || (order.get(x.name) - order.get(y.name));
  });
  return { rows: list, complete: done === ms.length && ms.length > 0, played: done };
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

function status(m) {
  const x = r(m.id);
  if (x.status === 'live') return 'live';
  if (x.status === 'done' || x.winner) return 'done';
  return 'scheduled';
}

/* ---------------------------------------------------------------- data io */
async function load() {
  if (!API_URL) { setSync(); return; }
  try {
    const res = await fetch(`${API_URL}?t=${Date.now()}`, { cache: 'no-store' });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Bad response');
    const next = {};
    for (const m of data.matches || []) {
      next[m.id] = { a: m.a || '', b: m.b || '', score: m.score || '', winner: m.winner || '', status: (m.status || '').toLowerCase() };
    }
    state.res = next;
    for (const t of data.teams || []) {
      const own = teamOf(t.name);
      if (own) Object.assign(own, { p1: t.p1 ?? own.p1, p2: t.p2 ?? own.p2, desig: t.desig ?? own.desig });
    }
    state.connected = true; state.error = false; state.updated = new Date();
  } catch (e) {
    state.error = true;
  }
  setSync();
  if (!document.querySelector('[data-editing]')) render();
}

async function post(body) {
  const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify(body) });
  return res.json();
}

function setSync() {
  const el = document.getElementById('sync');
  if (!el) return;
  if (!API_URL) { el.className = 'sync'; el.innerHTML = ''; return; }
  if (state.error) { el.className = 'sync'; el.innerHTML = '<span class="dot"></span>Results paused, retrying'; return; }
  if (state.connected) {
    const t = state.updated.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Dhaka' });
    el.className = 'sync is-live'; el.innerHTML = `<span class="dot"></span>Live results, updated ${esc(t)}`;
  }
}

/* --------------------------------------------------------------- partials */
function tn(name, cls = '') {
  return name ? `<span class="tn ${cls}">${esc(name)}</span>` : '';
}
function sideName(m, i) {
  const s = sides(m)[i];
  if (s) return { name: s, tbd: false };
  return { name: placeholder(i ? m.src_b : m.src_a), tbd: true };
}
function chipFor(desig) {
  if (desig === 'GM') return '<span class="chip chip--gm" title="General member">GM</span>';
  if (desig === 'PM') return '<span class="chip chip--pm" title="Probationary member">PM</span>';
  if (desig === 'SUB-EB') return '<span class="chip chip--sub" title="Sub-executive body">SUB-EB</span>';
  return '';
}
function label(m) {
  if (m.stage === 'group') return `${m.seg === 'W' ? 'Women' : 'Men'}, group ${m.group}`;
  const names = { r16: 'Round of 16', qf: 'Quarter-final', sf: 'Semi-final', final: 'Final' };
  return `${m.seg === 'W' ? "Women's" : "Men's"} ${names[m.stage].toLowerCase()}`;
}
function code(m) { return m.id.replace(/^WSF/, 'SF').replace(/^WF$/, 'Final').replace(/^F$/, 'Final'); }

function row(m) {
  const st = status(m);
  const [A, B] = [sideName(m, 0), sideName(m, 1)];
  const w = winnerOf(m.id);
  const nm = (s) => s.tbd ? `<span class="tn tn--tbd">${esc(s.name)}</span>` : tn(s.name, w && norm(w) === norm(s.name) ? 'is-win' : '');
  const score = r(m.id).score;
  const right = st === 'live' ? `<span class="chip chip--live">Live</span>${score ? `<span class="row__score">${esc(score)}</span>` : ''}`
    : st === 'done' ? `<span class="row__score">${esc(score || 'Finished')}</span>`
    : `<span class="row__code">${m.bo3 ? 'Best of 3' : 'One set to 21'}</span>`;
  const c = clock(m.start);
  return `<div class="row ${st === 'live' ? 'is-live' : ''} ${m.seg === 'W' ? 'is-w' : ''}">
    <div class="row__time">${c.t}<small>${c.ap} <span class="mob">C${m.court}</span></small></div>
    <div class="row__court">Court ${m.court}</div>
    <div class="row__teams">${nm(A)}<span class="v">v</span>${nm(B)}</div>
    <div class="row__side"><span class="row__code">${esc(code(m))}, ${esc(label(m))}</span>${right}</div>
  </div>`;
}

/* ------------------------------------------------------------------ pages */
function home() {
  const now = dhakaNow();
  const today = now.date === EVENT_DATE;
  const before = now.date < EVENT_DATE || (today && now.min < FIRST_SERVE);
  const after = now.date > EVENT_DATE || (today && now.min >= LAST_END);
  const liveCount = MATCHES.filter(m => status(m) === 'live').length;
  let big, small;
  if (before) {
    if (today) { const d = FIRST_SERVE - now.min; big = `${Math.floor(d / 60)}h ${d % 60}m`; small = 'until first serve at 10:00 AM'; }
    else { big = 'Mon 14 Dec'; small = 'first serve at 10:00 AM'; }
  } else if (after) { big = 'Full time'; small = 'see the bracket for the champions'; }
  else { big = liveCount ? `${liveCount} live` : 'On now'; small = liveCount ? `match${liveCount > 1 ? 'es' : ''} on court right now` : 'play runs until the finals tonight'; }

  const courts = [1, 2, 3].map(c => courtCard(c, now, today, before, after)).join('');
  const upcoming = nextMatches(now, today, before, after, 6);

  const keys = [
    [600, 'First serve', 'Men’s groups on all three courts', false],
    [840, 'Court 3 goes to the women', 'Women’s group stage', true],
    [960, 'Round of 16', 'Courts 1 and 2', false],
    [1040, 'Quarter-finals', 'Courts 1 and 2', false],
    [1080, 'Semi-finals', 'Best of 3, men and women', false],
    [1190, 'Both finals', 'Court 1 men, Court 3 women', false],
    [1245, 'Awards', 'Straight after the finals', false],
  ];
  const span = 1260 - 600;
  const pos = t => ((t - 600) / span * 100).toFixed(2);
  const hours = [];
  for (let h = 10; h <= 21; h++) hours.push(`<span class="ruler__hour" style="left:${pos(h * 60)}%">${((h + 11) % 12) + 1}${h < 12 ? 'am' : 'pm'}</span><span class="ruler__tick" style="left:${pos(h * 60)}%"></span>`);
  const marks = keys.map(([t, b, s, w], i) => `<div class="ruler__mark ${w ? 'is-w' : ''} ${i % 2 ? 'lo' : ''}" style="left:${pos(t)}%"><b>${hm(t)}</b><span>${esc(b)}</span></div>`).join('');

  return `
  <section class="hero">
    <img class="hero__img" src="assets/img/hero.jpg" alt="" width="1600" height="992">
    <div class="wrap hero__in">
      <h1 class="hero__title">Hustlers <span>badminton</span> 2026</h1>
      <p class="hero__meta">Monday 14 December at NSU Indoor Ground. Forty doubles teams, three courts, one long day, from the first serve at 10:00 AM to the finals tonight.</p>
      <div class="status"><span class="status__big">${esc(big)}</span><span class="status__small">${esc(small)}</span></div>
    </div>
  </section>
  <div class="wrap page">
    <section aria-labelledby="oc">
      <div class="page__head"><h2 class="h2" id="oc">On court</h2>
        <p class="note">${state.connected ? 'Updated by the organisers as each match starts and ends.' : 'Shown from the official schedule. Times can move if play runs long.'}</p></div>
      <div class="courts">${courts}</div>
    </section>
    <section class="section" aria-labelledby="un">
      <h2 class="h2" id="un">${after ? 'Last matches' : 'Coming up'}</h2>
      <div class="list">${upcoming.map(row).join('') || '<p class="empty">No more matches today.</p>'}</div>
      <p class="note" style="margin-top:12px"><a href="#/fixtures">See the full day of fixtures</a></p>
    </section>
    <section class="section" aria-labelledby="dy">
      <h2 class="h2" id="dy">The day at a glance</h2>
      <div class="ruler"><div class="ruler__track">${hours.join('')}${marks}</div></div>
      <p class="note">Report at least 30 minutes before your scheduled match.</p>
    </section>
  </div>`;
}

function courtMatch(c, now, today, before, after) {
  const ms = MATCHES.filter(m => m.court === c).sort((x, y) => x.start - y.start);
  const live = ms.filter(m => status(m) === 'live').pop();
  if (live) return { m: live, state: 'live' };
  if (state.connected) {
    const next = ms.find(m => status(m) === 'scheduled');
    if (next) return { m: next, state: 'next' };
    return { m: ms[ms.length - 1], state: 'done' };
  }
  if (before) return { m: ms[0], state: 'next' };
  if (after) return { m: ms[ms.length - 1], state: 'done' };
  const cur = ms.find(m => m.start <= now.min && now.min < m.start + m.dur);
  if (cur) return { m: cur, state: 'now' };
  const next = ms.find(m => m.start > now.min);
  return next ? { m: next, state: 'next' } : { m: ms[ms.length - 1], state: 'done' };
}

function courtCard(c, now, today, before, after) {
  const { m, state: st } = courtMatch(c, now, today, before, after);
  const [A, B] = [sideName(m, 0), sideName(m, 1)];
  const w = winnerOf(m.id);
  const sets = parseScore(r(m.id).score);
  const last = sets[sets.length - 1];
  const stateText = st === 'live' ? '<span class="pulse"></span>Live' : st === 'now' ? `Scheduled now, ${hm(m.start)}` : st === 'next' ? `Next at ${hm(m.start)}` : 'Finished for the day';
  const side = (s, i) => `<div class="court__side ${i ? 'court__side--b' : ''} ${w && !s.tbd && norm(w) === norm(s.name) ? 'is-win' : ''}">
      ${s.tbd ? `<span class="tn tn--tbd">${esc(s.name)}</span>` : tn(s.name)}
      ${last && (st === 'live' || st === 'done') ? `<span class="pts">${last[i]}</span>` : ''}</div>`;
  return `<article class="court ${st === 'done' ? 'court--idle' : ''}" aria-label="Court ${c}">
    <div class="court__label"><span class="court__no">Court <b>${c}</b></span><span class="court__state">${stateText}</span></div>
    <div class="court__floor">
      <svg class="lines" viewBox="0 0 134 61" preserveAspectRatio="none" aria-hidden="true">
        <g fill="none" stroke="rgba(238,241,234,.55)" stroke-width=".5" vector-effect="non-scaling-stroke">
          <rect x="1" y="1" width="132" height="59"/>
          <line x1="1" y1="5.6" x2="133" y2="5.6"/><line x1="1" y1="55.4" x2="133" y2="55.4"/>
          <line x1="8.6" y1="1" x2="8.6" y2="60"/><line x1="125.4" y1="1" x2="125.4" y2="60"/>
          <line x1="47.2" y1="1" x2="47.2" y2="60"/><line x1="86.8" y1="1" x2="86.8" y2="60"/>
          <line x1="1" y1="30.5" x2="47.2" y2="30.5"/><line x1="86.8" y1="30.5" x2="133" y2="30.5"/>
        </g>
        <line x1="67" y1="0" x2="67" y2="61" stroke="#fb923c" stroke-width="1.2" stroke-dasharray="1.2 1.2" vector-effect="non-scaling-stroke"/>
      </svg>
      ${side(A, 0)}${side(B, 1)}
    </div>
    <div class="court__meta"><span>${esc(code(m))}, ${esc(label(m))}</span><span>${m.bo3 ? 'Best of 3' : 'One set to 21'}</span></div>
  </article>`;
}

function nextMatches(now, today, before, after, n) {
  const all = [...MATCHES].sort((x, y) => x.start - y.start || x.court - y.court);
  if (after && !state.connected) return all.slice(-n);
  if (state.connected) {
    const open = all.filter(m => status(m) !== 'done');
    return open.length ? open.slice(0, n) : all.slice(-n);
  }
  if (before) return all.slice(0, n);
  return all.filter(m => m.start + m.dur > now.min).slice(0, n);
}

function segButtons(cur, withAll, attr = 'seg') {
  const opts = withAll ? [['all', 'All'], ['M', 'Male'], ['W', 'Female']] : [['M', 'Male doubles'], ['W', 'Female doubles']];
  return `<div class="seg" role="group" aria-label="Segment">${opts.map(([k, l]) => `<button type="button" data-${attr}="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div>`;
}

function fixtures() {
  const q = norm(state.query);
  const list = MATCHES.filter(m => state.fixSeg === 'all' || m.seg === state.fixSeg)
    .filter(m => !q || sides(m).some(s => s && norm(s).includes(q)) || norm(m.id).includes(q))
    .sort((x, y) => x.start - y.start || x.court - y.court);
  const sessions = [['Morning', 600, 840, 'All three courts, men’s groups'], ['Afternoon', 840, 1080, 'Men’s groups end at 4:00 PM, then the Round of 16. Court 3 is the women’s court.'], ['Finals', 1080, 1440, 'Semi-finals and finals are best of 3']];
  const body = sessions.map(([name, a, b, note]) => {
    const ms = list.filter(m => m.start >= a && m.start < b);
    if (!ms.length) return '';
    return `<section class="session"><div class="session__head"><h2 class="h2">${name}</h2><p class="note">${hm(a)} to ${hm(Math.min(b, LAST_END))}. ${esc(note)}</p></div><div class="list">${ms.map(row).join('')}</div></section>`;
  }).join('');
  return `<div class="wrap page">
    <div class="page__head"><div><h1 class="h1">Fixtures</h1><p class="lede">Every match of the day in order. One-set matches are planned at 20 minutes each, including the changeover.</p></div>
      <div class="tools">${segButtons(state.fixSeg, true, 'fixseg')}<label class="vh" for="fq">Find a team</label><input id="fq" class="search" type="search" placeholder="Find a team" value="${esc(state.query)}" autocomplete="off"></div></div>
    ${body || `<p class="empty">No matches for “${esc(state.query)}”. Check the spelling, or clear the search to see every match.</p>`}
  </div>`;
}

function groups() {
  const seg = state.seg;
  const gs = seg === 'M' ? 'ABCDEFGH'.split('') : ['A', 'B'];
  const cards = gs.map(g => {
    const st = standings(seg, g);
    const ms = groupMatches(seg, g).sort((x, y) => x.start - y.start);
    const rows = st.rows.map((t, i) => `<tr class="${st.played && i < 2 ? 'q' : ''}"><td>${tn(t.name)}</td><td>${t.p}</td><td>${t.w}</td><td>${t.l}</td><td class="pts">${t.pts}</td></tr>`).join('');
    const mini = ms.map(m => {
      const w = winnerOf(m.id);
      const nm = x => `<b class="${w && norm(w) === norm(x) ? 'w' : ''}">${esc(x)}</b>`;
      const st2 = status(m);
      return `<div class="mini__row"><span class="mini__t">${hm(m.start).replace(' ', ' ')}</span><span>${nm(m.a)} v ${nm(m.b)}</span><span>${st2 === 'live' ? '<span class="chip chip--live">Live</span>' : esc(r(m.id).score || `C${m.court}`)}</span></div>`;
    }).join('');
    return `<section class="group"><div class="group__head"><div class="plate ${seg === 'W' ? 'plate--w' : ''}"><span>${g}</span></div><h2 class="h3">Group ${g}</h2></div>
      <table class="table ${seg === 'W' ? 'table--w' : ''}"><caption class="vh">Group ${g} table</caption><thead><tr><th scope="col">Team</th><th scope="col" title="Played">P</th><th scope="col" title="Won">W</th><th scope="col" title="Lost">L</th><th scope="col" title="Points">Pts</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="mini">${mini}</div></section>`;
  }).join('');
  return `<div class="wrap page">
    <div class="page__head"><div><h1 class="h1">Groups</h1><p class="lede">${seg === 'M' ? 'Eight groups of four. The top two in each group reach the Round of 16.' : 'Two groups of four. The top two in each group reach the semi-finals.'} A win is worth 2 points. Teams level on points are separated by their head-to-head result.</p></div>
      <div class="tools">${segButtons(seg, false)}</div></div>
    <div class="groups ${seg === 'M' ? 'groups--m' : ''}">${cards}</div>
  </div>`;
}

function node(m) {
  const st = status(m);
  const w = winnerOf(m.id);
  const sets = parseScore(r(m.id).score);
  const team = i => {
    const s = sideName(m, i);
    const cls = w ? (norm(w) === norm(s.name) ? 'is-win' : 'is-out') : '';
    const sc = sets.length ? sets.map(x => x[i]).join(' ') : '';
    return `<div class="node__team ${cls}">${s.tbd ? `<span class="tn tn--tbd">${esc(s.name)}</span>` : tn(s.name)}<span class="sc">${esc(sc)}</span></div>`;
  };
  return `<div class="node ${m.seg === 'W' ? 'node--w' : ''} ${m.stage === 'final' ? 'node--final' : ''} ${st === 'live' ? 'is-live' : ''}">
    <div class="node__top"><b>${esc(code(m))}</b><span>${st === 'live' ? '<span class="pulse"></span>Live' : `${hm(m.start)}, court ${m.court}`}</span></div>
    ${team(0)}${team(1)}</div>`;
}

function bracket() {
  const seg = state.seg;
  const rounds = seg === 'M'
    ? [['Round of 16', 'r16'], ['Quarter-finals', 'qf'], ['Semi-finals', 'sf'], ['Final', 'final']]
    : [['Semi-finals', 'sf'], ['Final', 'final']];
  const cols = rounds.map(([name, stg]) => {
    const ms = MATCHES.filter(m => m.seg === seg && m.stage === stg).sort((x, y) => x.id.localeCompare(y.id, 'en', { numeric: true }));
    const t0 = Math.min(...ms.map(m => m.start));
    const champ = stg === 'final' ? (() => { const w = winnerOf(ms[0].id); return w ? `<div class="champ"><span class="champ__k">Champions</span>${tn(w)}</div>` : ''; })() : '';
    return `<section class="round"><h2 class="round__name">${name}</h2><p class="round__time">From ${hm(t0)}${ms[0].bo3 ? ', best of 3' : ', one set to 21'}</p>
      <div class="round__col">${ms.map(node).join('')}${champ}</div></section>`;
  }).join('');
  return `<div class="wrap page">
    <div class="page__head"><div><h1 class="h1">Bracket</h1><p class="lede">${seg === 'M' ? 'Group winners meet runners-up from the paired group: A with H, B with G, C with F, D with E.' : 'Each group winner meets the other group’s runner-up.'} Names fill in as soon as a group or match is decided.</p></div>
      <div class="tools">${segButtons(seg, false)}</div></div>
    <div class="bracket"><div class="bracket__grid">${cols}</div></div>
  </div>`;
}

function teamsPage() {
  const seg = state.seg, q = norm(state.teamQuery);
  const gs = seg === 'M' ? 'ABCDEFGH'.split('') : ['A', 'B'];
  const firstOf = name => MATCHES.filter(m => m.stage === 'group' && (m.a === name || m.b === name)).sort((x, y) => x.start - y.start)[0];
  const items = gs.flatMap(g => state.teams.filter(t => t.seg === seg && t.group === g))
    .filter(t => !q || norm(t.name).includes(q) || norm(t.p1).includes(q) || norm(t.p2).includes(q))
    .map(t => {
      const f = firstOf(t.name);
      const players = t.p1 ? `${esc(t.p1)} and ${esc(t.p2)}` : 'Players to be confirmed';
      return `<article class="team"><div class="team__top">${tn(t.name)}${chipFor(t.desig)}</div>
        <p class="team__players">${players}</p>
        <p class="team__meta">Group ${t.group}. First match ${f ? `${hm(f.start)} on court ${f.court}` : ''}</p></article>`;
    }).join('');
  return `<div class="wrap page">
    <div class="page__head"><div><h1 class="h1">Teams</h1><p class="lede">${seg === 'M' ? '32 male doubles teams' : '8 female doubles teams'}, listed by group. GM is a general member team, PM a probationary member team.</p></div>
      <div class="tools">${segButtons(seg, false)}<label class="vh" for="tq">Find a team or player</label><input id="tq" class="search" type="search" placeholder="Find a team or player" value="${esc(state.teamQuery)}" autocomplete="off"></div></div>
    <div class="teams">${items || `<p class="empty">No team or player matches “${esc(state.teamQuery)}”.</p>`}</div>
  </div>`;
}

function rulesPage() {
  const R = SEED.rules;
  const li = arr => arr.map(x => `<li>${esc(x)}</li>`).join('');
  const match = R.match.map((x, i) => `<li data-n="${String(i + 1).padStart(2, '0')}"><div>${esc(x.text)}${x.sub ? `<ul><li>${esc(x.sub)}</li></ul>` : ''}</div></li>`).join('');
  const ord = (arr) => arr.map((x, i) => `<li data-n="${i + 1}"><div>${esc(x)}</div></li>`).join('');
  return `<div class="wrap page">
    <div class="page__head"><div><h1 class="h1">Rules</h1><p class="lede">The official rules of the Hustlers Badminton Tournament 2026, word for word.</p></div></div>
    <div class="rules">
      <nav class="toc" aria-label="Rules sections"><a href="#/rules/format">Tournament format</a><a href="#/rules/match">Match rules</a><a href="#/rules/points">Group stage points system</a><a href="#/rules/verification">Verification process</a><a href="#/rules/notes">Important notes</a></nav>
      <div>
        <section class="rulesec"><h2 class="h2" id="format">Tournament format</h2>
          <p class="subh">Segments</p><ul class="bul">${li(R.segments)}</ul>
          <p class="subh">Group stage: men’s segment (32 teams)</p><ul class="bul">${li(R.men_group)}</ul>
          <p class="subh">Group stage: women’s segment (8 teams)</p><ul class="bul">${li(R.women_group)}</ul>
          <p class="subh">Main stage: men’s segment</p><ul class="bul">${li(R.men_main)}</ul>
          <p class="subh">Main stage: women’s segment</p><ul class="bul">${li(R.women_main)}</ul></section>
        <section class="rulesec"><h2 class="h2" id="match">Match rules</h2><ol class="rl">${match}</ol></section>
        <section class="rulesec"><h2 class="h2" id="points">Group stage points system</h2><ul class="bul">${li(R.points)}</ul></section>
        <section class="rulesec"><h2 class="h2" id="verification">Verification process</h2><ol class="rl">${ord(R.verification)}</ol></section>
        <section class="rulesec"><h2 class="h2" id="notes">Important notes</h2><ol class="rl">${ord(R.notes)}</ol></section>
      </div>
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ admin */
function adminPage() {
  if (!API_URL) {
    return `<div class="wrap page"><h1 class="h1">Organiser panel</h1>
      <div class="card login" style="margin-top:22px"><p style="margin-top:0">Score updates need the Google Sheet connection, which isn’t set up yet.</p>
      <p class="note">Follow the steps in <code>apps-script/README.md</code>, then add the web app address to <code>assets/js/config.js</code>.</p></div></div>`;
  }
  if (!state.admin.pass) {
    return `<div class="wrap page"><h1 class="h1">Organiser panel</h1>
      <form class="card login" id="login" style="margin-top:22px">
        <p style="margin:0">Log in to update scores, match status and the bracket.</p>
        <div class="field"><label for="pw">Password</label><input class="input" id="pw" type="password" autocomplete="current-password" required></div>
        <div style="margin-top:16px"><button class="btn" type="submit">Log in</button></div>
        <p class="msg" id="loginmsg" role="alert"></p>
      </form></div>`;
  }
  const f = state.admin.filter, q = norm(state.admin.q);
  let list = [...MATCHES].sort((x, y) => x.start - y.start || x.court - y.court);
  if (f === 'next') list = list.filter(m => status(m) !== 'done');
  else if (f === 'ko') list = list.filter(m => m.stage !== 'group');
  else if (f === 'M' || f === 'W') list = list.filter(m => m.seg === f);
  if (q) list = list.filter(m => norm(m.id).includes(q) || sides(m).some(s => s && norm(s).includes(q)));
  const filters = [['next', 'Not finished'], ['all', 'All'], ['M', 'Male'], ['W', 'Female'], ['ko', 'Knockouts']];
  return `<div class="wrap page">
    <div class="page__head"><div><h1 class="h1">Organiser panel</h1><p class="lede">Changes appear on the public site within ${REFRESH_SECONDS} seconds. Knockout names fill in by themselves from group results and winners; type a name only to override.</p></div>
      <button class="btn btn--ghost" type="button" id="logout">Log out</button></div>
    <div class="admin-bar"><div class="seg" role="group" aria-label="Show">${filters.map(([k, l]) => `<button type="button" data-afilter="${k}" aria-pressed="${f === k}">${l}</button>`).join('')}</div>
      <input class="search" id="aq" type="search" placeholder="Find a team or match" value="${esc(state.admin.q)}" aria-label="Find a team or match"></div>
    <datalist id="teamlist">${state.teams.map(t => `<option value="${esc(t.name)}">`).join('')}</datalist>
    <div class="list">${list.map(editor).join('') || '<p class="empty">Nothing to show for this filter.</p>'}</div>
  </div>`;
}

function editor(m) {
  const x = r(m.id);
  const [a, b] = sides(m);
  const ko = m.stage !== 'group';
  const auto = i => ko ? (slot(m.seg, i ? m.src_b : m.src_a) || placeholder(i ? m.src_b : m.src_a)) : '';
  const st = x.status || (x.winner ? 'done' : 'scheduled');
  const winOpts = [a, b].filter(Boolean).map(n => `<option value="${esc(n)}" ${x.winner && norm(x.winner) === norm(n) ? 'selected' : ''}>${esc(n)}</option>`).join('');
  return `<form class="ed" data-id="${esc(m.id)}">
    <div class="ed__id">${esc(code(m))}<small>${hm(m.start)}, court ${m.court}<br>${esc(label(m))}</small></div>
    <div class="ed__teams">${ko
      ? `<input class="input" name="a" list="teamlist" value="${esc(x.a || '')}" placeholder="${esc(auto(0))}" aria-label="${esc(code(m))} first team">
         <input class="input" name="b" list="teamlist" value="${esc(x.b || '')}" placeholder="${esc(auto(1))}" aria-label="${esc(code(m))} second team">`
      : `${tn(m.a)}<span class="note">v</span>${tn(m.b)}`}</div>
    <div class="ed__ctrl">
      <input class="input" name="score" value="${esc(x.score || '')}" placeholder="${m.bo3 ? '21-18, 19-21, 21-15' : '21-18'}" aria-label="${esc(code(m))} score">
      <select class="input" name="winner" aria-label="${esc(code(m))} winner"><option value="">No winner yet</option>${winOpts}</select>
      <select class="input" name="status" aria-label="${esc(code(m))} status">
        <option value="scheduled" ${st === 'scheduled' ? 'selected' : ''}>Scheduled</option>
        <option value="live" ${st === 'live' ? 'selected' : ''}>Live</option>
        <option value="done" ${st === 'done' ? 'selected' : ''}>Finished</option></select>
    </div>
    <div class="ed__save"><button class="btn" type="submit">Save</button><span class="msg" role="status"></span></div>
  </form>`;
}

/* ----------------------------------------------------------------- router */
const PAGES = { home, fixtures, groups, bracket, teams: teamsPage, rules: rulesPage, admin: adminPage };
function route() { const h = location.hash.replace(/^#\/?/, ''); const [p, sub] = h.split('/'); return { page: PAGES[p] ? p : 'home', sub }; }

let lastPage = null;
function render() {
  const { page, sub } = route();
  const view = document.getElementById('view');
  const keepFocus = document.activeElement && document.activeElement.id;
  const caret = document.activeElement && document.activeElement.selectionStart;
  view.innerHTML = PAGES[page]();
  document.querySelectorAll('[data-route]').forEach(a => a.toggleAttribute('aria-current', false));
  document.querySelectorAll(`[data-route="${page}"]`).forEach(a => a.setAttribute('aria-current', 'page'));
  document.title = page === 'home' ? 'Hustlers Badminton Tournament 2026' : `${page[0].toUpperCase() + page.slice(1)} | Hustlers Badminton Tournament 2026`;
  if (keepFocus && ['fq', 'tq', 'aq'].includes(keepFocus)) {
    const el = document.getElementById(keepFocus);
    if (el) { el.focus(); try { el.setSelectionRange(caret, caret); } catch { /* not a text input */ } }
  }
  if (page !== lastPage) {
    lastPage = page;
    if (page === 'rules' && sub) document.getElementById(sub)?.scrollIntoView();
    else { window.scrollTo(0, 0); view.focus({ preventScroll: true }); }
  } else if (page === 'rules' && sub) document.getElementById(sub)?.scrollIntoView();
}

/* ----------------------------------------------------------------- events */
document.addEventListener('click', e => {
  const s = e.target.closest('[data-seg]');
  if (s) { state.seg = s.dataset.seg; write('hbt.seg', state.seg); render(); return; }
  const f = e.target.closest('[data-fixseg]');
  if (f) { state.fixSeg = f.dataset.fixseg; render(); return; }
  const af = e.target.closest('[data-afilter]');
  if (af) { state.admin.filter = af.dataset.afilter; render(); return; }
  if (e.target.closest('#logout')) { state.admin.pass = null; writeSession('hbt.pass', null); render(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'fq') { state.query = e.target.value; render(); }
  if (e.target.id === 'tq') { state.teamQuery = e.target.value; render(); }
  if (e.target.id === 'aq') { state.admin.q = e.target.value; render(); }
});
document.addEventListener('focusin', e => { const f = e.target.closest('form.ed'); if (f) f.setAttribute('data-editing', ''); });
document.addEventListener('focusout', e => { const f = e.target.closest('form.ed'); if (f && !f.contains(e.relatedTarget)) f.removeAttribute('data-editing'); });

document.addEventListener('submit', async e => {
  if (e.target.id === 'login') {
    e.preventDefault();
    const pw = e.target.querySelector('#pw').value;
    const msg = e.target.querySelector('#loginmsg');
    const btn = e.target.querySelector('button'); btn.disabled = true; msg.textContent = '';
    try {
      const out = await post({ action: 'login', password: pw });
      if (out.ok) { state.admin.pass = pw; writeSession('hbt.pass', pw); render(); }
      else { msg.className = 'msg msg--err'; msg.textContent = 'That password is not right. Check it and try again.'; }
    } catch { msg.className = 'msg msg--err'; msg.textContent = 'Could not reach the Google Sheet. Check your connection and try again.'; }
    btn.disabled = false;
    return;
  }
  const form = e.target.closest('form.ed');
  if (!form) return;
  e.preventDefault();
  const id = form.dataset.id;
  const fd = new FormData(form);
  let status = fd.get('status'); const winner = fd.get('winner') || '';
  if (winner && status === 'scheduled') status = 'done';
  const body = { action: 'update', password: state.admin.pass, id, score: (fd.get('score') || '').trim(), winner, status };
  if (fd.has('a')) { body.a = (fd.get('a') || '').trim(); body.b = (fd.get('b') || '').trim(); }
  const btn = form.querySelector('button'), msg = form.querySelector('.msg');
  btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Saving';
  try {
    const out = await post(body);
    if (out.ok) {
      state.res[id] = { ...r(id), ...body, a: body.a ?? r(id).a, b: body.b ?? r(id).b };
      delete state.res[id].password; delete state.res[id].action;
      form.removeAttribute('data-editing');
      msg.className = 'msg msg--ok'; msg.textContent = 'Saved';
      setTimeout(() => render(), 700);
    } else if (out.error === 'auth') {
      state.admin.pass = null; writeSession('hbt.pass', null); render();
    } else { msg.className = 'msg msg--err'; msg.textContent = out.error || 'Not saved. Try again.'; }
  } catch { msg.className = 'msg msg--err'; msg.textContent = 'Not saved: no connection to the sheet. Try again.'; }
  btn.disabled = false;
});

window.addEventListener('hashchange', render);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });

render();
load();
if (API_URL) setInterval(() => { if (!document.hidden) load(); }, Math.max(10, REFRESH_SECONDS) * 1000);
setInterval(() => { if (!API_URL && !document.hidden && route().page === 'home') render(); }, 60000);
