/* ---------- Reading the Power Automate files from Drive ----------
   Same route as the Attendance app: Power BI → Power Automate → CSV in a Drive folder → here.
   File names: behaviour-<what>-<yyyy-MM-dd-HHmm>.csv, all from one run sharing one stamp,
   with behaviour-manifest-<stamp>.csv written last. */

const LESSON_HEAD = ['date', 'period', 'class_id', 'staff_id', 'room', 'students', 'n6', 'n5', 'n4', 'n3', 'n2', 'n1', 'n0', 'nL', 'nN'];
const CODES_HEAD = ['date', 'period', 'class_id', 'student_id', 'staff_id', 'code', 'last_modified'];
const HEADS = {
  codes: CODES_HEAD, lessons: LESSON_HEAD, timetable: ['class_id', 'day', 'period', 'staff_id', 'room'],
  classes: ['class_id', 'subject', 'department', 'year', 'set', 'teacher_id', 'room'], classstudents: ['class_id', 'student_id'],
  students: ['student_id', 'first_name', 'last_name', 'year', 'form', 'sen', 'pupil_premium'],
  staff: ['staff_id', 'title', 'first_name', 'last_name', 'email', 'department'], forms: ['form', 'year', 'tutor_id', 'room']
};

function folderId_(link) {
  const f = String(link || '').trim();
  return (f.match(/folders\/([\w-]{10,})/) || f.match(/[?&]id=([\w-]{10,})/) || f.match(/^([\w-]{20,})$/) || [])[1] || '';
}
function folder_() {
  const id = props_().getProperty('DRIVE_FOLDER');
  if (!id) throw new Error('No import folder saved. Paste the folder link in Settings → Data import (or in SETUP and run setup()).');
  try { return DriveApp.getFolderById(id); }
  catch (e) { throw new Error('Can\'t open the Google Drive folder. It must belong to, or be shared with, the account that deployed the app.'); }
}

/** Groups the folder's files by run stamp: {stamp: {codes: File, lessons: File, …, manifest: File}}. */
function listFiles_() {
  const sets = {}, it = folder_().getFiles();
  while (it.hasNext()) {
    const f = it.next(), m = f.getName().toLowerCase().match(/^behaviour-(.+)-(\d{4}-\d{2}-\d{2}-\d{4})\.csv$/);
    if (!m) continue;
    const key = m[1].replace(/[^a-z]/g, '');
    (sets[m[2]] = sets[m[2]] || {})[key] = f;
  }
  return sets;
}
function newest_(sets, needKeys) {
  return Object.keys(sets).filter(s => needKeys.every(k => sets[s][k])).sort().pop() || null;
}

function readCsv_(file) {
  return cleanRows_(Utilities.parseCsv(file.getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/, '')));
}

/** Finds each column by heading and returns objects with our own column names, tidied. */
function objects_(rows, cols, need, label) {
  const norm = h => String(h).toLowerCase().replace(/[^a-z0-9]/g, '');
  let hi = -1, map = {};
  for (let i = 0; i < Math.min(5, rows.length) && hi < 0; i++) {
    const m = {}; rows[i].forEach((h, j) => { const k = Object.keys(cols).find(k => m[k] == null && cols[k].test(norm(h))); if (k) m[k] = j; });
    if (need.every(k => m[k] != null)) { hi = i; map = m; }
  }
  if (hi < 0) {
    const got = (rows[0] || []).join(', ');
    throw new Error(label + ': can\'t find the columns ' + need.join(', ') + '. Headings were: ' + (got || 'none') + '.');
  }
  const out = rows.slice(hi + 1).filter(r => r.some(v => v !== '')).map(r => { const o = {}; Object.keys(map).forEach(k => o[k] = r[map[k]]); return o; });
  out.matched = Object.keys(map).map(k => k + ' ← ' + rows[hi][map[k]]).join(', ');
  return out;
}

function tidy_(key, o) {
  if ('date' in o) o.date = normDate_(o.date);
  if ('period' in o) o.period = normPeriod_(o.period);
  if ('day' in o) o.day = normDay_(o.day);
  if ('code' in o) o.code = normCode_(o.code);
  if ('year' in o) o.year = String(yearNum_(o.year) || o.year || '');
  if ('email' in o) o.email = String(o.email || '').toLowerCase();
  return o;
}

function readKey_(key, file) {
  const spec = FILES[key];
  return objects_(readCsv_(file), spec.cols, spec.need, file.getName()).map(o => tidy_(key, o));
}
function toRows_(key, objs) { return objs.map(o => HEADS[key].map(h => o[h] == null ? '' : o[h])); }

/** Settings → Data import → Test connection, and the editor's testConnection(). */
function describeSet_() {
  const sets = listFiles_(), keys = Object.keys(FILES), stamp = newest_(sets, ['manifest']) || Object.keys(sets).sort().pop();
  if (!stamp) return 'The folder "' + folder_().getName() + '" has no behaviour-…csv files yet. Run the Power Automate flow once.';
  const set = sets[stamp], lines = ['Newest run: ' + stamp + (set.manifest ? '' : ' (no manifest yet, so the import would wait)')];
  const man = set.manifest ? manifest_(set.manifest) : {};
  keys.forEach(k => {
    if (!set[k]) { lines.push('✗ ' + k + ': missing'); return; }
    try { const o = readKey_(k, set[k]); lines.push((man[k] != null && man[k] !== o.length ? '✗ ' : '✓ ') + k + ': ' + o.length + ' rows' + (man[k] != null ? ' (manifest says ' + man[k] + ')' : '') + '. ' + o.matched); }
    catch (e) { lines.push('✗ ' + k + ': ' + e.message); }
  });
  const today = newest_(sets, ['todaycodes', 'todaylessons']);
  lines.push(today ? 'Newest daytime files: ' + today : 'No daytime files (optional).');
  return lines.join('\n');
}

function manifest_(file) {
  const o = objects_(readCsv_(file), { file: /^(file|name|table)$/, rows: /^(rows|count|n)$/, window_from: /^(windowfrom|from)$/ }, ['file', 'rows'], file.getName());
  const out = {};
  o.forEach(r => { const k = String(r.file).toLowerCase().replace(/behaviour|\.csv|[^a-z]/g, ''); out[k] = Number(r.rows); if (r.window_from) out._from = normDate_(r.window_from); });
  return out;
}

/* ---------- The nightly import ---------- */

/** Timer (about 22:00 on weekdays). */
function nightlyImport() {
  ownerOnly_();
  const d = todayISO_(), hols = holidays_();
  if (!isSchoolDay_(d, hols)) return;
  try { nightlyImport_(false); }
  catch (e) { props_().setProperty('LAST_IMPORT_ERROR', e.message); console.error(e); }
}

function nightlyImport_(manual) {
  return withLock_(() => {
    const p = props_(), sets = listFiles_(), stamp = newest_(sets, ['manifest']);
    if (!stamp) throw new Error('No complete set of files (no behaviour-manifest file) in the import folder. Check the flow ran.');
    const set = sets[stamp];
    if (!manual && set.manifest.getId() === p.getProperty('DRIVE_LAST_FILE'))
      throw new Error('No new files since the last import (newest is ' + stamp + '). Check the flow ran tonight in Power Automate.');
    const man = manifest_(set.manifest), got = {}, warnings = [];

    // 1. read and check every file before touching anything
    Object.keys(FILES).forEach(k => {
      if (!set[k]) throw new Error('behaviour-' + k + '-' + stamp + '.csv is missing.');
      got[k] = readKey_(k, set[k]);
      if (man[k] != null && man[k] !== got[k].length) throw new Error(k + ' has ' + got[k].length + ' rows but the manifest says ' + man[k] + '. The file may be cut short.');
    });
    const bad = [...new Set(got.codes.map(r => r.code).filter(c => !CODE_LIST.includes(c)))];
    if (bad.length) throw new Error('Codes file has codes the app doesn\'t know: ' + bad.slice(0, 5).join(', ') + '.');
    got.codes = got.codes.filter(r => r.code !== '4');
    const last = Number(p.getProperty('LAST_CODES_ROWS') || 0);
    if (!manual && last > 200 && got.codes.length < last * MIN_CODES_SHARE)
      throw new Error('Tonight\'s codes file has ' + got.codes.length + ' rows, under 60% of last night\'s ' + last + '. Kept yesterday\'s data. Use Import now to accept it anyway.');
    if (!got.staff.some(r => r.email)) warnings.push('staff file has no emails, so nobody can sign in');

    const dates = got.codes.map(r => r.date).concat(got.lessons.map(r => r.date)).filter(Boolean).sort();
    const from = man._from || dates[0] || todayISO_();

    // 2. freeze weeks leaving the window, from the CURRENT tabs, before overwriting them
    const frozen = freeze_(from);

    // 3. replace the 3-week window, keep lessons for the whole year, replace the reference tabs
    writeTab_('Codes', CODES_HEAD, toRows_('codes', got.codes.sort((a, b) => (a.date + a.period).localeCompare(b.date + b.period))));
    replaceLessonsFrom_(from, toRows_('lessons', got.lessons));
    ['timetable', 'classes', 'classstudents', 'students', 'staff', 'forms'].forEach(k => writeTab_(FILES[k].tab, HEADS[k], toRows_(k, got[k])));
    CacheService.getScriptCache().remove('staffEmails');

    // 4. record, tidy, rebuild what the pages load
    const rows = {}; Object.keys(got).forEach(k => rows[k] = got[k].length);
    p.setProperties({
      DRIVE_LAST_FILE: set.manifest.getId(), WINDOW_FROM: from, LAST_CODES_ROWS: String(got.codes.length),
      LAST_IMPORT: JSON.stringify({ at: prettyWhen_(new Date()), date: todayISO_(), file: set.manifest.getName(), rows: rows, frozen: frozen, warnings: warnings })
    });
    p.deleteProperty('LAST_IMPORT_ERROR');
    try { compactStore_(); } catch (e) { console.warn(e); }
    try { tidyFolder_(); } catch (e) { console.warn(e); }
    buildPayload_();
    return 'Imported ' + got.codes.length + ' codes, ' + got.lessons.length + ' lessons, ' + got.students.length + ' students and ' + got.staff.length + ' staff from ' + stamp +
      (frozen.length ? '. Froze week' + (frozen.length > 1 ? 's ' : ' ') + frozen.join(', ') : '') + (warnings.length ? '. ' + warnings.join('; ') : '') + '.';
  });
}

/** Weeks whose Monday is before the new window start, counted from the Codes tab as it is now.
    Doubles are merged first: a frozen count can't be split again. */
function freeze_(from) {
  const old = readObjs_('Codes'); if (!old.length) return [];
  const done = {}; readTab_('WeeklyCounts').rows.forEach(r => done[r[0]] = 1);
  const weeks = [...new Set(old.map(r => mondayOf_(r.date)))].filter(m => m < from && !done[m]).sort();
  if (!weeks.length) return [];
  const slotSet = {}; readObjs_('Timetable').forEach(r => slotSet[r.class_id + '|' + r.day + '|' + r.period] = 1);
  const cnt = {};
  mergeDoubles_(old.filter(r => weeks.includes(mondayOf_(r.date))), slotSet).forEach(r => {
    const k = [mondayOf_(r.date), r.student_id, r.class_id, r.code].join('\u0001'); cnt[k] = (cnt[k] || 0) + 1; });
  appendRows_('WeeklyCounts', WEEKLY_HEAD, Object.keys(cnt).map(k => k.split('\u0001').concat(cnt[k])));
  return weeks;
}

/** Lessons tab keeps the whole year: drop rows dated on or after `from`, then add the new ones. */
function replaceLessonsFrom_(from, rows) {
  const sh = tab_('Lessons', LESSON_HEAD), n = sh.getLastRow() - 1;
  let keep = n;
  if (n > 0) {
    const d = sh.getRange(2, 1, n, 1).getDisplayValues().map(r => r[0]);
    if (d.some((x, i) => i && x < d[i - 1])) {   // not in date order: sort the tab once
      const all = sh.getRange(2, 1, n, LESSON_HEAD.length).getDisplayValues().sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1]));
      writeRows_(sh, 2, all, LESSON_HEAD.length); d.splice(0, d.length, ...all.map(r => r[0]));
    }
    keep = d.findIndex(x => x >= from); if (keep < 0) keep = n;
    if (keep < n) sh.getRange(keep + 2, 1, n - keep, LESSON_HEAD.length).clearContent();
  }
  writeRows_(sh, keep + 2, rows.sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1])), LESSON_HEAD.length);
}

function tidyFolder_() {
  const cut = Date.now() - KEEP_FILES_DAYS * 864e5, it = folder_().getFiles();
  while (it.hasNext()) { const f = it.next(); if (/^behaviour-/i.test(f.getName()) && f.getDateCreated().getTime() < cut) f.setTrashed(true); }
}

/* ---------- Optional: codes during the day ("Behaviour today" model, about 5 runs a day) ---------- */

/** Timer, every 15 minutes. Does nothing outside school hours or if there's no new file. */
function todayImport() {
  ownerOnly_();
  const d = todayISO_(), hm = nowHM_();
  if (hm < TODAY_FROM || hm > TODAY_TO || !isSchoolDay_(d, holidays_())) return;
  try { todayImport_(); } catch (e) { props_().setProperty('TODAY_IMPORT', 'Failed at ' + hm + ': ' + e.message); console.error(e); }
}

function todayImport_() {
  const p = props_(), today = todayISO_(), sets = listFiles_(), stamp = newest_(sets, ['todaycodes', 'todaylessons']);
  if (!stamp || stamp.slice(0, 10) !== today || stamp <= (p.getProperty('TODAY_LAST_STAMP') || '')) return;
  const codes = readKey_('codes', sets[stamp].todaycodes).filter(r => r.date === today && r.code !== '4' && CODE_LIST.includes(r.code));
  const lessons = readKey_('lessons', sets[stamp].todaylessons).filter(r => r.date === today);
  withLock_(() => {
    const keep = readTab_('Codes').rows.filter(r => normDate_(r[0]) !== today);
    writeTab_('Codes', CODES_HEAD, keep.concat(toRows_('codes', codes)));
    replaceLessonsFrom_(today, toRows_('lessons', lessons));
    buildPayload_();
  });
  p.setProperties({ TODAY_LAST_STAMP: stamp, TODAY_IMPORT: 'Codes up to ' + stamp.slice(11, 13) + ':' + stamp.slice(13) + ' today (' + codes.length + ' codes, ' + lessons.length + ' lessons)' });
}

/* ---------- One-off: weeks before go-live ---------- */

/** Run once from the editor after the first nightly import. Reads the newest behaviour-history-weekly-<stamp>.csv
    (Power BI merges doubles in this file itself, see README) and, if there is one, behaviour-history-lessons-<stamp>.csv
    (same columns as the nightly lessons file). Only weeks before the nightly window are kept. */
function runImportHistory() {
  ownerOnly_();
  const sets = listFiles_(), stamp = newest_(sets, ['historyweekly']);
  if (!stamp) throw new Error('No behaviour-history-weekly-<stamp>.csv in the import folder.');
  const from = props_().getProperty('WINDOW_FROM') || todayISO_();
  const rows = objects_(readCsv_(sets[stamp].historyweekly), HISTORY_COLS, ['week_start', 'student_id', 'class_id', 'code', 'count'], 'history')
    .map(o => [mondayOf_(normDate_(o.week_start)), o.student_id, o.class_id, normCode_(o.code), o.count])
    .filter(r => r[0] < from && r[3] !== '4' && CODE_LIST.includes(r[3]));
  const weeks = new Set(rows.map(r => r[0]));
  // optional: lesson counts for the same weeks, so class trends work from day one
  const lstamp = newest_(sets, ['historylessons']);
  const lessons = lstamp ? readKey_('lessons', sets[lstamp].historylessons).filter(r => r.date < from) : [];
  withLock_(() => {
    const keep = readTab_('WeeklyCounts').rows.filter(r => !weeks.has(r[0]));
    writeTab_('WeeklyCounts', WEEKLY_HEAD, keep.concat(rows));
    if (lessons.length) {
      const old = readTab_('Lessons').rows.filter(r => r[0] >= from);
      writeTab_('Lessons', LESSON_HEAD, toRows_('lessons', lessons).concat(old).sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1])));
    }
    buildPayload_();
  });
  console.log('History: ' + rows.length + ' rows over ' + weeks.size + ' weeks (' + [...weeks].sort()[0] + ' to ' + [...weeks].sort().pop() + ')' +
    (lstamp ? ', and ' + lessons.length + ' lessons.' : '. No behaviour-history-lessons file, so class trends fill in over the next 3 weeks.'));
}

/* ---------- Set-up and timers (run from the editor) ---------- */

/** Only the deploying account (in the editor or a timer) may run these. */
function ownerOnly_() {
  const a = Session.getActiveUser().getEmail(), e = Session.getEffectiveUser().getEmail();
  if (a && e && a.toLowerCase() !== e.toLowerCase()) throw new Error('Only the account that owns the app can run this.');
}

function setup() {
  ownerOnly_();
  const p = props_();
  if (!p.getProperty('SHEET_ID')) {
    const ss = SpreadsheetApp.create('Behaviour app data (private)');
    p.setProperty('SHEET_ID', ss.getId());
    ss.getSheets()[0].setName('Store');
  }
  tab_('Store', STORE_HEAD);
  Object.keys(FILES).forEach(k => tab_(FILES[k].tab, HEADS[k]));
  tab_('WeeklyCounts', WEEKLY_HEAD); tab_('Contacts', ['student_id', 'json']); tab_('IdMap', ['kind', 'real_id', 'n']);
  if (SETUP.folder && !/PASTE/.test(SETUP.folder)) p.setProperty('DRIVE_FOLDER', folderId_(SETUP.folder));
  if (SETUP.adminEmails && !/PASTE/.test(SETUP.adminEmails)) p.setProperty('ADMIN_EMAILS', SETUP.adminEmails);
  console.log('Data sheet: ' + book_().getUrl());
  console.log(p.getProperty('DRIVE_FOLDER') ? describeSet_() : 'Paste the folder link into SETUP.folder and run setup() again.');
}
function testConnection() { ownerOnly_(); console.log(describeSet_()); }
function runFirstImport() { ownerOnly_(); console.log(nightlyImport_(true)); }
function turnTimersOn() { ownerOnly_(); setTimers_(true); console.log('Timers: ' + ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction()).join(', ')); }
function turnTimersOff() { ownerOnly_(); setTimers_(false); }

function setTimers_(on) {
  const mine = ['nightlyImport', 'todayImport', 'rebuildPayload'];
  ScriptApp.getProjectTriggers().filter(t => mine.includes(t.getHandlerFunction())).forEach(t => ScriptApp.deleteTrigger(t));
  if (!on) return;
  const [h, m] = IMPORT_TIME.split(':').map(Number);
  ScriptApp.newTrigger('nightlyImport').timeBased().everyDays(1).atHour(h).nearMinute(m).inTimezone(TZ).create();
  ScriptApp.newTrigger('todayImport').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('rebuildPayload').timeBased().everyDays(1).atHour(6).inTimezone(TZ).create();
}
