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
    teams: t.filter(function (r) { return r[0]; }).map(function (r) {
      return { name: r[0], p1: r[3], p2: r[4], desig: r[5] };
    })
  };
}

function doGet() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('payload');
  if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);
  const out = JSON.stringify(payload_());
  cache.put('payload', out, 10);
  return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'Bad request' }); }
  const pw = adminPassword_();
  if (!pw) return json_({ ok: false, error: 'The admin password is not set. Add ADMIN_PASSWORD in Apps Script > Project Settings > Script Properties.' });
  if (!body || body.password !== pw) {
    Utilities.sleep(800);
    return json_({ ok: false, error: 'auth' });
  }
  if (body.action === 'login') return json_({ ok: true });
  if (body.action !== 'update') return json_({ ok: false, error: 'Unknown action' });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    ensureTabs_();
    const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(MATCH_TAB);
    const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getDisplayValues().map(function (r) { return r[0]; });
    const i = ids.indexOf(String(body.id));
    if (i < 0) return json_({ ok: false, error: 'Match ' + body.id + ' is not in the sheet' });
    const row = i + 2;
    const cell = function (col, v) { if (v !== undefined) sh.getRange(row, col).setValue(String(v).slice(0, 120)); };
    if (body.a !== undefined && sh.getRange(row, 3).getValue() !== 'group') { cell(5, body.a); cell(6, body.b); }
    cell(9, body.score);
    cell(10, body.winner);
    cell(11, status_(body.status));
    sh.getRange(row, 12).setValue(new Date());
    CacheService.getScriptCache().remove('payload');
    return json_({ ok: true });
  } finally {
    lock.releaseLock();
  }
}
