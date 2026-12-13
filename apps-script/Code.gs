/**
 * Hustlers Badminton Tournament 2026: live data for the website.
 * Attach this script to the registration spreadsheet (Extensions > Apps Script),
 * then Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
 * The script reads and writes only the two tabs it creates: "HBT Matches" and "HBT Teams".
 * Phone numbers, NSU IDs and payment details in the form responses are never sent to the site.
 *
 * @OnlyCurrentDoc
 */
// The admin password lives in Project Settings > Script Properties as ADMIN_PASSWORD,
// so it never appears in this code or on GitHub.
function adminPassword_() {
  return PropertiesService.getScriptProperties().getProperty('ADMIN_PASSWORD') || '';
}

// Organisers sign in once and get a session token; the password itself is never sent again.
const SESSION_SECONDS = 21600;      // 6 hours, renewed every time the token is used
const MAX_FAILED_LOGINS = 20;       // across everyone, within FAIL_WINDOW_SECONDS
const FAIL_WINDOW_SECONDS = 900;
const LOCK_SECONDS = 900;           // new logins pause for 15 minutes; signed-in organisers keep working
const LOG_TAB = 'HBT Log';

const MATCH_TAB = 'HBT Matches';
const TEAM_TAB = 'HBT Teams';
const MATCH_HEAD = ['Match', 'Segment', 'Stage', 'Group', 'Team A', 'Team B', 'Time', 'Court', 'Score', 'Winner', 'Status', 'Updated'];
const TEAM_HEAD = ['Team', 'Segment', 'Group', 'Player 1', 'Player 2', 'Designation'];
const MATCH_SEED = [["M01", "Male", "group", "A", "Vortex", "DUO DESTROYERS", "10:00 AM", 1, "", "", "scheduled", ""], ["M02", "Male", "group", "H", "Smash Syndicate", "The Backcourt", "10:00 AM", 2, "", "", "scheduled", ""], ["M03", "Male", "group", "H", "Falcon Flyers", "Hornets", "10:00 AM", 3, "", "", "scheduled", ""], ["M04", "Male", "group", "E", "Sync Smashers", "El Galacticos", "10:20 AM", 1, "", "", "scheduled", ""], ["M05", "Male", "group", "F", "Felconn", "Team Kochi", "10:20 AM", 2, "", "", "scheduled", ""], ["M06", "Male", "group", "F", "ORE BAP RE BAP", "DOUBLE TROUBLE", "10:20 AM", 3, "", "", "scheduled", ""], ["M07", "Male", "group", "A", "NFP", "DUO DESTROYERS", "10:40 AM", 1, "", "", "scheduled", ""], ["M08", "Male", "group", "H", "Smash Syndicate", "Hornets", "10:40 AM", 2, "", "", "scheduled", ""], ["M09", "Male", "group", "H", "Falcon Flyers", "The Backcourt", "10:40 AM", 3, "", "", "scheduled", ""], ["M10", "Male", "group", "E", "Sync Smashers", "Team Cheers", "11:00 AM", 1, "", "", "scheduled", ""], ["M11", "Male", "group", "F", "Felconn", "ORE BAP RE BAP", "11:00 AM", 2, "", "", "scheduled", ""], ["M12", "Male", "group", "F", "Team Kochi", "DOUBLE TROUBLE", "11:00 AM", 3, "", "", "scheduled", ""], ["M13", "Male", "group", "A", "NFP", "Vortex", "11:20 AM", 1, "", "", "scheduled", ""], ["M14", "Male", "group", "H", "Smash Syndicate", "Falcon Flyers", "11:20 AM", 2, "", "", "scheduled", ""], ["M15", "Male", "group", "H", "The Backcourt", "Hornets", "11:20 AM", 3, "", "", "scheduled", ""], ["M16", "Male", "group", "E", "Bedbeton pillars", "El Galacticos", "11:40 AM", 1, "", "", "scheduled", ""], ["M17", "Male", "group", "F", "Felconn", "DOUBLE TROUBLE", "11:40 AM", 2, "", "", "scheduled", ""], ["M18", "Male", "group", "F", "Team Kochi", "ORE BAP RE BAP", "11:40 AM", 3, "", "", "scheduled", ""], ["M19", "Male", "group", "A", "Team Screen Shot", "DUO DESTROYERS", "12:00 PM", 1, "", "", "scheduled", ""], ["M20", "Male", "group", "D", "Kung fu Shaolin", "Panel 23", "12:00 PM", 2, "", "", "scheduled", ""], ["M21", "Male", "group", "D", "SC SMASHERS", "WHITE SMASHERS", "12:00 PM", 3, "", "", "scheduled", ""], ["M22", "Male", "group", "E", "Bedbeton pillars", "Sync Smashers", "12:20 PM", 1, "", "", "scheduled", ""], ["M23", "Male", "group", "E", "Team Cheers", "El Galacticos", "12:20 PM", 2, "", "", "scheduled", ""], ["M24", "Male", "group", "G", "Team Spartans", "Team AlphaQ", "12:20 PM", 3, "", "", "scheduled", ""], ["M25", "Male", "group", "A", "Vortex", "Team Screen Shot", "12:40 PM", 1, "", "", "scheduled", ""], ["M26", "Male", "group", "D", "Kung fu Shaolin", "WHITE SMASHERS", "12:40 PM", 2, "", "", "scheduled", ""], ["M27", "Male", "group", "D", "Panel 23", "SC SMASHERS", "12:40 PM", 3, "", "", "scheduled", ""], ["M28", "Male", "group", "E", "Bedbeton pillars", "Team Cheers", "1:00 PM", 1, "", "", "scheduled", ""], ["M29", "Male", "group", "G", "Team Spartans", "Team Blacky", "1:00 PM", 2, "", "", "scheduled", ""], ["M30", "Male", "group", "G", "Team Bilai", "Team AlphaQ", "1:00 PM", 3, "", "", "scheduled", ""], ["M31", "Male", "group", "A", "NFP", "Team Screen Shot", "1:20 PM", 1, "", "", "scheduled", ""], ["M32", "Male", "group", "D", "Kung fu Shaolin", "SC SMASHERS", "1:20 PM", 2, "", "", "scheduled", ""], ["M33", "Male", "group", "D", "Panel 23", "WHITE SMASHERS", "1:20 PM", 3, "", "", "scheduled", ""], ["M34", "Male", "group", "C", "Team Tabahi", "Trouble for double", "1:40 PM", 1, "", "", "scheduled", ""], ["M35", "Male", "group", "G", "Team Spartans", "Team Bilai", "1:40 PM", 2, "", "", "scheduled", ""], ["M36", "Male", "group", "G", "Team Blacky", "Team AlphaQ", "1:40 PM", 3, "", "", "scheduled", ""], ["M37", "Male", "group", "B", "Nora", "TEAM KOTHOR", "2:00 PM", 1, "", "", "scheduled", ""], ["M38", "Male", "group", "B", "Team Alumni", "Team duo", "2:00 PM", 2, "", "", "scheduled", ""], ["W01", "Female", "group", "A", "Women", "TEAM MOON", "2:00 PM", 3, "", "", "scheduled", ""], ["M39", "Male", "group", "C", "White Claw", "Project Smash", "2:20 PM", 1, "", "", "scheduled", ""], ["M40", "Male", "group", "G", "Team Blacky", "Team Bilai", "2:20 PM", 2, "", "", "scheduled", ""], ["W02", "Female", "group", "B", "Smash & Slay", "Elite Strikers", "2:20 PM", 3, "", "", "scheduled", ""], ["M41", "Male", "group", "B", "Nora", "Team duo", "2:40 PM", 1, "", "", "scheduled", ""], ["M42", "Male", "group", "B", "Team Alumni", "TEAM KOTHOR", "2:40 PM", 2, "", "", "scheduled", ""], ["W03", "Female", "group", "A", "Queens of Chaos", "Smasher", "2:40 PM", 3, "", "", "scheduled", ""], ["M43", "Male", "group", "C", "Team Tabahi", "White Claw", "3:00 PM", 1, "", "", "scheduled", ""], ["M44", "Male", "group", "C", "Trouble for double", "Project Smash", "3:00 PM", 2, "", "", "scheduled", ""], ["W04", "Female", "group", "B", "Slayminton", "Team Heartbreaker", "3:00 PM", 3, "", "", "scheduled", ""], ["M45", "Male", "group", "B", "Nora", "Team Alumni", "3:20 PM", 1, "", "", "scheduled", ""], ["M46", "Male", "group", "B", "TEAM KOTHOR", "Team duo", "3:20 PM", 2, "", "", "scheduled", ""], ["W05", "Female", "group", "A", "Women", "Queens of Chaos", "3:20 PM", 3, "", "", "scheduled", ""], ["M47", "Male", "group", "C", "Team Tabahi", "Project Smash", "3:40 PM", 1, "", "", "scheduled", ""], ["M48", "Male", "group", "C", "White Claw", "Trouble for double", "3:40 PM", 2, "", "", "scheduled", ""], ["W06", "Female", "group", "B", "Smash & Slay", "Slayminton", "3:40 PM", 3, "", "", "scheduled", ""], ["R16-1", "Male", "r16", "", "", "", "4:00 PM", 1, "", "", "scheduled", ""], ["R16-2", "Male", "r16", "", "", "", "4:00 PM", 2, "", "", "scheduled", ""], ["W07", "Female", "group", "A", "TEAM MOON", "Smasher", "4:00 PM", 3, "", "", "scheduled", ""], ["R16-3", "Male", "r16", "", "", "", "4:20 PM", 1, "", "", "scheduled", ""], ["R16-4", "Male", "r16", "", "", "", "4:20 PM", 2, "", "", "scheduled", ""], ["W08", "Female", "group", "B", "Elite Strikers", "Team Heartbreaker", "4:20 PM", 3, "", "", "scheduled", ""], ["R16-5", "Male", "r16", "", "", "", "4:40 PM", 1, "", "", "scheduled", ""], ["R16-6", "Male", "r16", "", "", "", "4:40 PM", 2, "", "", "scheduled", ""], ["W09", "Female", "group", "A", "Women", "Smasher", "4:40 PM", 3, "", "", "scheduled", ""], ["R16-7", "Male", "r16", "", "", "", "5:00 PM", 1, "", "", "scheduled", ""], ["R16-8", "Male", "r16", "", "", "", "5:00 PM", 2, "", "", "scheduled", ""], ["W10", "Female", "group", "B", "Smash & Slay", "Team Heartbreaker", "5:00 PM", 3, "", "", "scheduled", ""], ["QF1", "Male", "qf", "", "", "", "5:20 PM", 1, "", "", "scheduled", ""], ["QF2", "Male", "qf", "", "", "", "5:20 PM", 2, "", "", "scheduled", ""], ["W11", "Female", "group", "A", "TEAM MOON", "Queens of Chaos", "5:20 PM", 3, "", "", "scheduled", ""], ["QF3", "Male", "qf", "", "", "", "5:40 PM", 1, "", "", "scheduled", ""], ["QF4", "Male", "qf", "", "", "", "5:40 PM", 2, "", "", "scheduled", ""], ["W12", "Female", "group", "B", "Elite Strikers", "Slayminton", "5:40 PM", 3, "", "", "scheduled", ""], ["SF1", "Male", "sf", "", "", "", "6:00 PM", 1, "", "", "scheduled", ""], ["WSF1", "Female", "sf", "", "", "", "6:00 PM", 3, "", "", "scheduled", ""], ["SF2", "Male", "sf", "", "", "", "6:20 PM", 2, "", "", "scheduled", ""], ["WSF2", "Female", "sf", "", "", "", "6:55 PM", 3, "", "", "scheduled", ""], ["F", "Male", "final", "", "", "", "7:50 PM", 1, "", "", "scheduled", ""], ["WF", "Female", "final", "", "", "", "7:50 PM", 3, "", "", "scheduled", ""]];
const TEAM_SEED = [["NFP", "Male", "A", "Muhammed Sadman Wafi", "Shahta Sharar Alam", "GM"], ["Vortex", "Male", "A", "Md Mehedi Hasan Siyam", "ISTIAK A.Jihad", "GM"], ["Team Screen Shot", "Male", "A", "Zawadul Kabir", "Mehrab Mathin", "SUB-EB"], ["DUO DESTROYERS", "Male", "A", "Sifat Ullah Saikat", "NH Shawon", "GM"], ["Nora", "Male", "B", "Tahsin Rahman", "Sakib Ahammed", "GM"], ["Team Alumni", "Male", "B", "", "", ""], ["TEAM KOTHOR", "Male", "B", "Mir Shajid Hossain", "Ishmam Shahriar Joy", "GM"], ["Team duo", "Male", "B", "Nowshad Islam", "Munjurul Ahsan Rahin", "GM"], ["Team Tabahi", "Male", "C", "Md. Naimuzzaman Shiam", "Md. Abdullah Muid Siam", "PM"], ["White Claw", "Male", "C", "Sharafat Hossain Tamim", "Nabil Ahmed", "PM"], ["Trouble for double", "Male", "C", "", "", ""], ["Project Smash", "Male", "C", "Md.Tasin Hossain", "Mohammad Mejbah Uddin", "PM"], ["Kung fu Shaolin", "Male", "D", "", "", ""], ["Panel 23", "Male", "D", "", "", ""], ["SC SMASHERS", "Male", "D", "Md Abdullah Bin Jubair", "Md Rishad Alam", "PM"], ["WHITE SMASHERS", "Male", "D", "RAHMATUL HAMIM", "SHEIKH AHNAF RAHMAN", "GM"], ["Bedbeton pillars", "Male", "E", "Shafkat Hossain", "Mahibul Hossain Adib", "GM"], ["Sync Smashers", "Male", "E", "Muhtasin Osman Safin", "Sadman Rahman Zidan", "GM"], ["Team Cheers", "Male", "E", "MD Abdullah Ar Rafi Roudro", "Qazi Faiyaad Ayman", "GM"], ["El Galacticos", "Male", "E", "", "", ""], ["Felconn", "Male", "F", "Iftekher al Jafry", "Mohib howlader", "PM"], ["Team Kochi", "Male", "F", "Khan Taj", "Sohanur Rahman Sohan", "GM"], ["ORE BAP RE BAP", "Male", "F", "AFIF ABDULLAH", "Musfiqur Rahman Emon", "GM"], ["DOUBLE TROUBLE", "Male", "F", "SHAH MD ALFAZ IMAM", "RIZWAN MRIDHA", "PM"], ["Team Spartans", "Male", "G", "Md.Abu Talha Enam", "Abrar Ahmad", "PM"], ["Team Blacky", "Male", "G", "Sagor", "Mamun", "SUB-EB"], ["Team Bilai", "Male", "G", "Jawad Al Hamid", "Shah Mohammed Abu Nacer (Naim)", "SUB-EB"], ["Team AlphaQ", "Male", "G", "Saif yasir", "Abdullah al moontasir", "PM"], ["Smash Syndicate", "Male", "H", "", "", ""], ["Falcon Flyers", "Male", "H", "Mahin Hossen Moon", "MD Raiyan Chowdhury", "PM"], ["The Backcourt", "Male", "H", "Ratul mazumder", "Mursalin Mafim", "PM"], ["Hornets", "Male", "H", "Md.Saiful Islam", "Ashza Naiyear Darda", "PM"], ["Women", "Female", "A", "Rufaida", "Maisha Malia", "GM"], ["TEAM MOON", "Female", "A", "", "", ""], ["Queens of Chaos", "Female", "A", "Oziha Afroz Oishi", "Sumaiya Bhuiyan Opi", "PM"], ["Smasher", "Female", "A", "", "", ""], ["Smash & Slay", "Female", "B", "Proma Priyontika Sarker", "Jannatul ferdous nody", "PM"], ["Elite Strikers", "Female", "B", "SAMIA ZAMAN", "Nadia Sultana Shapla", "PM"], ["Slayminton", "Female", "B", "Urmi Humeyra Sanjana", "Nabila Salsabil Ananna", "SUB-EB"], ["Team Heartbreaker", "Female", "B", "Faijaha Islam", "Shams Saleh Noor", "GM"]];

function setup() { ensureTabs_(); }

function ensureTabs_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  [[MATCH_TAB, MATCH_HEAD, MATCH_SEED], [TEAM_TAB, TEAM_HEAD, TEAM_SEED]].forEach(function (d) {
    let sh = ss.getSheetByName(d[0]);
    if (!sh) {
      sh = ss.insertSheet(d[0]);
      sh.getRange(1, 1, 1, d[1].length).setValues([d[1]]).setFontWeight('bold');
      sh.getRange(2, 1, d[2].length, d[1].length).setValues(d[2]);
      sh.setFrozenRows(1);
      if (d[0] === MATCH_TAB) {
        sh.getRange(2, 7, d[2].length, 1).setNumberFormat('@');
        const rule = SpreadsheetApp.newDataValidation().requireValueInList(['scheduled', 'live', 'done'], true).build();
        sh.getRange(2, 11, d[2].length, 1).setDataValidation(rule);
      }
      sh.autoResizeColumns(1, d[1].length);
    }
  });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function status_(s) {
  s = String(s || '').trim().toLowerCase();
  if (s === 'finished' || s === 'final' || s === 'complete' || s === 'completed') return 'done';
  if (s === 'playing' || s === 'in play') return 'live';
  return s === 'live' || s === 'done' ? s : 'scheduled';
}

function payload_() {
  ensureTabs_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const m = ss.getSheetByName(MATCH_TAB).getDataRange().getDisplayValues().slice(1);
  const t = ss.getSheetByName(TEAM_TAB).getDataRange().getDisplayValues().slice(1);
  return {
    ok: true,
    updated: new Date().toISOString(),
    matches: m.filter(function (r) { return r[0]; }).map(function (r) {
      return { id: r[0], a: r[4], b: r[5], score: r[8], winner: r[9], status: status_(r[10]) };
    }),
    // Only these four team columns are ever published. Anything else in the sheet stays private.
    teams: t.filter(function (r) { return r[0]; }).map(function (r) {
      return { name: r[0], p1: r[3], p2: r[4], desig: r[5] };
    })
  };
}

function doGet() {
  try {
    const cache = CacheService.getScriptCache();
    const hit = cache.get('payload');
    if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);
    const out = JSON.stringify(payload_());
    cache.put('payload', out, 10);
    return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    console.error('doGet failed: ' + err);
    return json_({ ok: false, error: 'Results are unavailable for a moment.' });
  }
}

/* ---------- sign-in, sessions and the guess budget ---------- */
function digest_(v) {
  return Utilities.base64Encode(Utilities.computeHmacSha256Signature(String(v), 'hbt-compare'));
}
function samePassword_(given, real) {
  const a = digest_(given), b = digest_(real);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0 && a.length === b.length;
}
function loginLocked_() { return CacheService.getScriptCache().get('login-locked') === '1'; }
function recordFailure_() {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get('login-fails') || 0) + 1;
  cache.put('login-fails', String(n), FAIL_WINDOW_SECONDS);
  if (n >= MAX_FAILED_LOGINS) {
    cache.put('login-locked', '1', LOCK_SECONDS);
    cache.remove('login-fails');
    log_('login paused', '', n + ' wrong passwords in ' + FAIL_WINDOW_SECONDS / 60 + ' minutes');
  }
}
function newSession_() {
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put('session:' + token, '1', SESSION_SECONDS);
  return token;
}
function validSession_(token) {
  if (!token || !/^[0-9a-f]{64}$/.test(String(token))) return false;
  const cache = CacheService.getScriptCache();
  if (cache.get('session:' + token) !== '1') return false;
  cache.put('session:' + token, '1', SESSION_SECONDS);
  return true;
}

/* ---------- audit trail: one row per change, never passwords or tokens ---------- */
function log_(action, match, detail) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(LOG_TAB);
    if (!sh) {
      sh = ss.insertSheet(LOG_TAB);
      sh.getRange(1, 1, 1, 4).setValues([['Time', 'Action', 'Match', 'Detail']]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
    sh.appendRow([new Date(), action, match, plain_(detail).slice(0, 300)]);
  } catch (err) { console.error('log failed: ' + err); }
}

/* ---------- input checks ---------- */
// A cell value that starts with = + - or @ would become a live formula; store it as text instead.
function plain_(v) {
  v = String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim();
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}
const SCORE_RE = /^\d{1,2}\s*-\s*\d{1,2}(\s*,\s*\d{1,2}\s*-\s*\d{1,2}){0,2}$/;
function teamNames_() {
  const t = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(TEAM_TAB).getDataRange().getDisplayValues().slice(1);
  return t.map(function (r) { return String(r[0]).trim(); }).filter(String);
}
function sameName_(a, b) { return String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'Bad request' }); }
  if (!body || typeof body !== 'object') return json_({ ok: false, error: 'Bad request' });
  try {
    return handle_(body);
  } catch (err) {
    console.error('doPost failed: ' + err);
    return json_({ ok: false, error: 'Not saved. Try again in a moment.' });
  }
}

function handle_(body) {
  const pw = adminPassword_();
  if (!pw) return json_({ ok: false, error: 'The admin password is not set. Add ADMIN_PASSWORD in Apps Script > Project Settings > Script Properties.' });

  if (body.action === 'logout') {
    if (body.token && /^[0-9a-f]{64}$/.test(String(body.token))) CacheService.getScriptCache().remove('session:' + body.token);
    return json_({ ok: true });
  }

  // Signed-in organisers use their token. A password is only accepted while login is not paused.
  let authed = validSession_(body.token);
  if (!authed && body.password !== undefined) {
    if (loginLocked_()) return json_({ ok: false, error: 'locked' });
    if (samePassword_(body.password, pw)) authed = true;
    else { recordFailure_(); Utilities.sleep(800); return json_({ ok: false, error: 'auth' }); }
  }
  if (!authed) return json_({ ok: false, error: 'auth' });

  if (body.action === 'login') { log_('login', '', 'organiser signed in'); return json_({ ok: true, token: newSession_() }); }
  if (body.action !== 'update') return json_({ ok: false, error: 'Unknown action' });

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return json_({ ok: false, error: 'The sheet is busy. Try again.' });
  try {
    ensureTabs_();
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MATCH_TAB);
    const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getDisplayValues().map(function (r) { return r[0]; });
    const i = ids.indexOf(String(body.id));
    if (i < 0) return json_({ ok: false, error: 'That match is not in the sheet.' });
    const row = i + 2;
    const cur = sh.getRange(row, 1, 1, 12).getDisplayValues()[0];
    const isGroup = cur[2] === 'group';
    const names = teamNames_();
    const known = function (n) { return n === '' || names.some(function (x) { return sameName_(x, n); }); };

    const next = { a: cur[4], b: cur[5], score: cur[8], winner: cur[9], status: status_(cur[10]) };
    if (!isGroup && body.a !== undefined) {
      next.a = String(body.a || '').trim(); next.b = String(body.b || '').trim();
      if (!known(next.a) || !known(next.b)) return json_({ ok: false, error: 'Use team names exactly as they appear in the team list.' });
    }
    if (body.score !== undefined) {
      next.score = String(body.score || '').trim();
      if (next.score && !SCORE_RE.test(next.score)) return json_({ ok: false, error: 'Write the score like 21-18, or 21-18, 19-21, 21-15.' });
    }
    if (body.winner !== undefined) {
      next.winner = String(body.winner || '').trim();
      if (next.winner && !known(next.winner)) return json_({ ok: false, error: 'The winner must be one of the teams.' });
      if (next.winner && isGroup && !sameName_(next.winner, cur[4]) && !sameName_(next.winner, cur[5])) return json_({ ok: false, error: 'The winner must be one of the two teams in this match.' });
    }
    if (body.status !== undefined) next.status = status_(body.status);

    const changes = [];
    const put = function (col, key, label) {
      const v = plain_(next[key]);
      if (String(cur[col - 1]) === String(next[key])) return;
      sh.getRange(row, col).setNumberFormat('@').setValue(v);
      changes.push(label + ': ' + (cur[col - 1] || '(blank)') + ' > ' + (next[key] || '(blank)'));
    };
    if (!isGroup) { put(5, 'a', 'Team A'); put(6, 'b', 'Team B'); }
    put(9, 'score', 'Score'); put(10, 'winner', 'Winner'); put(11, 'status', 'Status');
    if (changes.length) {
      sh.getRange(row, 12).setValue(new Date());
      CacheService.getScriptCache().remove('payload');
      log_('update', cur[0], changes.join('; '));
    }
    return json_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}
