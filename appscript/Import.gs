/* ---------- Reading the Power Automate files from Drive ----------
   Same route as the Attendance app: Power BI → Power Automate → CSV in a Drive folder → here.
   Nightly, from the attendance data: behaviour-codes-<stamp>.csv and behaviour-students-<stamp>.csv
   (and optionally behaviour-lessons-<stamp>.csv and behaviour-classlists-<stamp>.csv), with
   behaviour-manifest-<stamp>.csv written last.
   Timetables and the staff list are Synergy's own exports, dropped in when they change (Reference.gs). */

const LESSON_HEAD = ['date', 'period', 'class_id', 'staff_id', 'room', 'students', 'n6', 'n5', 'n4', 'n3', 'n2', 'n1', 'n0', 'nL', 'nN'];
const CODES_HEAD = ['date', 'period', 'class_id', 'student_id', 'staff_id', 'code', 'last_modified', 'subject'];
const HEADS = {
  codes: CODES_HEAD, lessons: LESSON_HEAD, timetable: ['class_id', 'day', 'period', 'staff_id', 'room'],
  classes: ['class_id', 'subject', 'department', 'year', 'set', 'teacher_id', 'room'], classstudents: ['class_id', 'student_id'],
  students: ['student_id', 'first_name', 'last_name', 'year', 'form', 'sen', 'pupil_premium', 'adno'],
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
  const spec = FILES[key], o = objects_(readCsv_(file), spec.cols, spec.need, file.getName()), out = o.map(x => tidy_(key, x));
  out.matched = o.matched; return out;
}
/** Class codes start with the year (9h/Ma1); anything else is kept. */
function inYears_(cls) { const m = String(cls).match(/^(\d+)/); return !m || YEARS_IN_APP.includes(Number(m[1])); }
function toRows_(key, objs) { return objs.map(o => HEADS[key].map(h => o[h] == null ? '' : o[h])); }

/** Settings → Data import → Test connection, and the editor's testConnection(). */
function describeSet_() {
  const sets = listFiles_(), keys = Object.keys(FILES), stamp = newest_(sets, ['manifest']) || Object.keys(sets).sort().pop(), lines = [];
  if (!stamp) lines.push('No behaviour-…csv files from the flow yet. Run the Power Automate flow once.');
  else {
    const set = sets[stamp], man = set.manifest ? manifest_(set.manifest) : {};
    lines.push('Newest run: ' + stamp + (set.manifest ? '' : ' (no manifest yet, so the import would wait)'));
    keys.forEach(k => {
      if (!set[k]) { lines.push((NIGHTLY_NEED.includes(k) ? '✗ ' : '– ') + k + ': ' + (NIGHTLY_NEED.includes(k) ? 'missing' : 'not sent (worked out from codes and the timetable)')); return; }
      try { const o = readKey_(k, set[k]); lines.push((man[k] != null && man[k] !== o.length ? '✗ ' : '✓ ') + k + ': ' + o.length + ' rows' + (man[k] != null ? ' (manifest says ' + man[k] + ')' : '') + '. ' + o.matched); }
      catch (e) { lines.push('✗ ' + k + ': ' + e.message); }
    });
  }
  if (stamp && sets[stamp].classlists) { try { lines.push('✓ classlists: ' + readClassLists_(sets[stamp].classlists).length + ' places (used instead of the student timetable)'); } catch (e) { lines.push('✗ ' + e.message); } }
  let ref = {}; try { ref = referenceFiles_(); } catch (e) { lines.push('✗ ' + e.message); }
  [['wholett', 'Whole-school timetable', r => parseWholeTT_(r).length + ' lessons in Years ' + YEARS_IN_APP.join(', ')],
   ['studenttt', 'Student timetable', r => (r.length - 3) + ' rows'],
   ['stafflist', 'Staff list', r => parseStaffList_(r, 'Staff list').length + ' staff'],
   ['staffemails', 'Staff emails', r => parseEmails_(r).length + ' addresses']].forEach(([k, label, f]) => {
    if (!ref[k]) { lines.push((k === 'staffemails' ? '– ' : '✗ ') + label + ': not in the folder' + (k === 'staffemails' ? ' (optional if the staff list has emails; else set them in Settings → Staff)' : '')); return; }
    try { lines.push('✓ ' + label + ': ' + ref[k].file.getName() + ', ' + f(ref[k].rows)); } catch (e) { lines.push('✗ ' + label + ': ' + e.message); }
  });
  const today = newest_(sets, ['todaycodes']);
  lines.push(today ? 'Newest daytime file: ' + today : 'No daytime files (optional).');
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
  if (!isSchoolDay_(todayISO_(), holidays_())) return;
  importIfNew_();
}

/** Imports the newest complete set of files if it hasn't been already. A flow that runs late is picked up by the
    15-minute timer, later that evening or before school. No new files isn't an error: the banner says how old the codes
    are once a school day has been missed. */
function importIfNew_() {
  const p = props_();
  try {
    const sets = listFiles_(), stamp = newest_(sets, ['manifest']);
    if (!stamp) { if (!p.getProperty('LAST_IMPORT')) throw new Error('No complete set of files (no behaviour-manifest file) in the import folder. Check the flow ran.'); return; }
    const id = sets[stamp].manifest.getId();
    if (id === p.getProperty('DRIVE_LAST_FILE')) return;
    const t = (p.getProperty('IMPORT_TRIES') || '').split('|'), n = t[0] === id ? Number(t[1]) : 0;
    if (n >= IMPORT_TRIES) return;
    p.setProperty('IMPORT_TRIES', id + '|' + (n + 1));
    nightlyImport_(false);
  } catch (e) { p.setProperty('LAST_IMPORT_ERROR', e.message); console.error(e); }
}

function readClassLists_(file) {
  return objects_(readCsv_(file), CLASSLIST_COLS, ['class_id', 'student_id'], file.getName()).filter(r => r.class_id && r.student_id && inYears_(r.class_id));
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
      if (!set[k]) { if (NIGHTLY_NEED.includes(k)) throw new Error('behaviour-' + k + '-' + stamp + '.csv is missing.'); return; }
      got[k] = readKey_(k, set[k]);
      if (man[k] != null && man[k] !== got[k].length) throw new Error(k + ' has ' + got[k].length + ' rows but the manifest says ' + man[k] + '. The file may be cut short.');
    });
    // Years 7 to 11 only: sixth formers, and their codes and classes, are left out
    got.students = got.students.filter(r => YEARS_IN_APP.includes(yearNum_(r.year)));
    if (!got.students.length) throw new Error('The students file has nobody in Years ' + YEARS_IN_APP[0] + ' to ' + YEARS_IN_APP[YEARS_IN_APP.length - 1] + '. Check the year column.');
    const inApp = new Set(got.students.map(r => r.student_id));
    got.codes = got.codes.filter(r => inApp.has(r.student_id));
    if (got.lessons) got.lessons = got.lessons.filter(r => inYears_(r.class_id));
    // attendance marks that aren't behaviour codes (I, B, M, …) are skipped, not fatal
    const bad = [...new Set(got.codes.map(r => r.code).filter(c => !CODE_LIST.includes(c)))];
    if (bad.length) { got.codes = got.codes.filter(r => CODE_LIST.includes(r.code)); warnings.push('skipped marks that aren\'t behaviour codes: ' + bad.slice(0, 8).join(', ')); }
    const allCodes = got.codes;
    got.codes = allCodes.filter(r => r.code !== '4');
    // compared for each school day in the file, because a file after a holiday covers fewer days
    const perDay = Math.round(got.codes.length / Math.max(1, new Set(allCodes.map(r => r.date)).size)), last = Number(p.getProperty('LAST_CODES_DAY') || 0);
    if (!manual && last > 40 && perDay < last * MIN_CODES_SHARE)
      throw new Error('Tonight\'s codes file has about ' + perDay + ' codes a day, under ' + Math.round(MIN_CODES_SHARE * 100) + '% of the last import\'s ' + last + '. Kept the data from before. Use Import now to accept it anyway.');

    const dates = allCodes.map(r => r.date).concat((got.lessons || []).map(r => r.date)).filter(Boolean).sort();
    const from = man._from || dates[0] || todayISO_(), to = dates[dates.length - 1] || todayISO_();
    const newest = readTab_('Codes').rows.reduce((a, r) => r[0] > a ? r[0] : a, '');
    if (!manual && to < newest) throw new Error('Tonight\'s file stops at ' + prettyDate_(to) + ' but the app already has codes up to ' + prettyDate_(newest) + '. Check the Power BI refresh worked. Use Import now to accept it anyway.');

    // 2. codes before the file's first day are kept for WEEKS_KEPT school weeks; older weeks become weekly counts first
    const keepFrom = pickWeeks_(todayISO_(), holidays_())[0], frozen = freeze_(keepFrom < from ? keepFrom : mondayOf_(from));
    const kept = readObjs_('Codes').filter(r => r.date >= keepFrom && r.date < from);

    // 3. students, then timetables, class lists, staff and forms from the newest exports
    const ref = computeReference_(got.students, kept.concat(allCodes));   // stops here, with nothing written, if one of them is wrong
    writeTab_('Students', HEADS.students, toRows_('students', got.students));
    writeReference_(ref);
    warnings.push.apply(warnings, ref.warnings);
    if (!readTab_('Staff').rows.some(r => r[4])) warnings.push('the staff list has no emails, so nobody can sign in');

    // 4. replace the codes from the file's first day on; lessons (from the file, or counted from the codes) are kept for the whole year
    writeTab_('Codes', CODES_HEAD, toRows_('codes', kept.concat(got.codes).sort((a, b) => (a.date + a.period).localeCompare(b.date + b.period))));
    const lessons = got.lessons || lessonsFromCodes_(allCodes, from, to);
    replaceLessonsFrom_(from, toRows_('lessons', lessons));
    got.lessons = lessons;
    Object.assign(got, { timetable: { length: ref.counts.timetable }, classes: { length: ref.counts.classes }, staff: { length: ref.counts.staff } });

    // 5. record, tidy, rebuild what the pages load
    const rows = {}; Object.keys(got).forEach(k => rows[k] = got[k].length); Object.assign(rows, ref.counts);
    p.setProperties({
      DRIVE_LAST_FILE: set.manifest.getId(), WINDOW_FROM: from, LAST_CODES_DAY: String(perDay),
      LAST_IMPORT: JSON.stringify({ at: prettyWhen_(new Date()), date: stamp.slice(0, 10), file: set.manifest.getName(), rows: rows, frozen: frozen, warnings: warnings })
    });
    p.deleteProperty('LAST_IMPORT_ERROR');
    try { tidyFolder_(); } catch (e) { console.warn(e); }
    buildPayload_();
    return 'Imported ' + got.codes.length + ' codes, ' + got.lessons.length + ' lessons, ' + got.students.length + ' students, ' + (ref.counts.classes || 0) + ' classes and ' + (ref.counts.staff || 0) + ' staff from ' + stamp +
      (frozen.length ? '. Froze week' + (frozen.length > 1 ? 's ' : ' ') + frozen.join(', ') : '') + (warnings.length ? '. ' + warnings.join('; ') : '') + '.';
  });
}

/** Weeks starting before `before` (a Monday) leave the Codes tab, so they are counted from it as it is now.
    Doubles are merged first: a count can't be split again. Removals, patrol calls and skips also go to the Incidents
    tab with their date, so the student vault keeps them all year. */
function freeze_(before) {
  const old = readObjs_('Codes'); if (!old.length) return [];
  const done = {}; readTab_('WeeklyCounts').rows.forEach(r => done[r[0]] = 1);
  const weeks = [...new Set(old.map(r => mondayOf_(r.date)))].filter(m => m < before && !done[m]).sort();
  if (!weeks.length) return [];
  const slotSet = {}; readObjs_('Timetable').forEach(r => slotSet[r.class_id + '|' + r.day + '|' + r.period] = 1);
  const cnt = {}, merged = mergeDoubles_(old.filter(r => weeks.includes(mondayOf_(r.date))), slotSet);
  merged.forEach(r => { const k = [mondayOf_(r.date), r.student_id, r.class_id, r.code].join('\u0001'); cnt[k] = (cnt[k] || 0) + 1; });
  appendRows_('Incidents', INCIDENT_HEAD, merged.filter(r => INCIDENT_CODES.includes(r.code)).map(r => INCIDENT_HEAD.map(h => r[h])));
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
  }
  replaceRows_(sh, keep + 2, rows.sort((a, b) => (a[0] + a[1]).localeCompare(b[0] + b[1])), LESSON_HEAD.length);
}

function tidyFolder_() {
  const cut = Date.now() - KEEP_FILES_DAYS * 864e5, it = folder_().getFiles();
  while (it.hasNext()) { const f = it.next(); if (/^behaviour-/i.test(f.getName()) && f.getDateCreated().getTime() < cut) f.setTrashed(true); }
}

/* ---------- Optional: codes during the day ("Behaviour today" model, about 5 runs a day) ---------- */

/** Timer, every 15 minutes. In school hours it looks for the daytime files; in the evening and before school it
    picks up a nightly set that came after nightlyImport ran. Does nothing if there's no new file. */
function todayImport() {
  ownerOnly_();
  const d = todayISO_(), hm = nowHM_();
  if (CATCH_UP.some(t => hm >= t[0] && hm <= t[1])) { importIfNew_(); return; }
  if (hm < TODAY_FROM || hm > TODAY_TO || !isSchoolDay_(d, holidays_())) return;
  try { todayImport_(); } catch (e) { props_().setProperty('TODAY_IMPORT', 'Failed at ' + hm + ': ' + e.message); console.error(e); }
}

function todayImport_() {
  const p = props_(), today = todayISO_(), sets = listFiles_(), stamp = newest_(sets, ['todaycodes']);
  if (!stamp || stamp.slice(0, 10) !== today || stamp <= (p.getProperty('TODAY_LAST_STAMP') || '')) return;
  const inApp = new Set(readTab_('Students').rows.map(r => String(r[0])));
  const all = readKey_('codes', sets[stamp].todaycodes).filter(r => r.date === today && CODE_LIST.includes(r.code) && inApp.has(String(r.student_id)));
  const codes = all.filter(r => r.code !== '4');
  const lessons = sets[stamp].todaylessons ? readKey_('lessons', sets[stamp].todaylessons).filter(r => r.date === today && inYears_(r.class_id))
    : lessonsFromCodes_(all, today, today).filter(l => l.period <= 'P' + Math.min(5, all.reduce((m, c) => Math.max(m, Number(c.period.slice(1)) || 0), 0)));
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
  const from = [props_().getProperty('WINDOW_FROM') || todayISO_(), (readTab_('Codes').rows[0] || [])[0]].filter(Boolean).sort()[0];
  const rows = objects_(readCsv_(sets[stamp].historyweekly), HISTORY_COLS, ['week_start', 'student_id', 'class_id', 'code', 'count'], 'history')
    .map(o => [mondayOf_(normDate_(o.week_start)), o.student_id, o.class_id, normCode_(o.code), o.count])
    .filter(r => r[0] < from && r[3] !== '4' && CODE_LIST.includes(r[3]) && inYears_(r[2]));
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
  ['codes', 'lessons', 'students', 'timetable', 'classes', 'classstudents', 'staff', 'forms'].forEach(k => tab_(k === 'classstudents' ? 'ClassStudents' : k[0].toUpperCase() + k.slice(1), HEADS[k]));
  tab_('WeeklyCounts', WEEKLY_HEAD); tab_('Incidents', INCIDENT_HEAD); tab_('Archive', STORE_HEAD); tab_('Contacts', ['student_id', 'json']); tab_('IdMap', ['kind', 'real_id', 'n']);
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
