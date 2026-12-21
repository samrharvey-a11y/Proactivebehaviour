/* Runs the Apps Script code (appscript/*.gs) in Node against the dummy data, with small
   stand-ins for Google's services, then writes the page it would serve to /tmp/live.html.
   Usage: node tools/appscript_test.js            (needs only Node; no Google account)
   It plays two nights: Thu 17 Dec (first import + history), then Fri 18 Dec. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), DD = path.join(ROOT, 'dummy-data');

/* ---------- a fixed clock ---------- */
let NOW = new Date('2026-12-17T22:00:00Z');
const RealDate = Date;
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW.getTime()); } static now() { return NOW.getTime(); } }

/* ---------- CSV ---------- */
function parseCsv(t) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const toCsv = rows => rows.map(r => r.map(v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v)).join(',')).join('\r\n') + '\r\n';
const readDD = n => { const r = parseCsv(fs.readFileSync(path.join(DD, n), 'utf8').trim()); const h = r[0]; return r.slice(1).map(x => Object.fromEntries(h.map((k, i) => [k, x[i]]))); };

/* ---------- Google stand-ins ---------- */
let idn = 0; const newId = p => p + (++idn).toString().padStart(24, '0');
class Range {
  constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
  getValues() { return this.getDisplayValues(); }
  getDisplayValues() { const out = []; for (let i = 0; i < this.nr; i++) { const row = this.sh.data[this.r - 1 + i] || []; out.push(Array.from({ length: this.nc }, (_, j) => row[this.c - 1 + j] == null ? '' : String(row[this.c - 1 + j]))); } return out; }
  setValues(v) { v.forEach((row, i) => { const R = this.sh.data[this.r - 1 + i] = this.sh.data[this.r - 1 + i] || []; row.forEach((x, j) => R[this.c - 1 + j] = x); }); return this; }
  setNumberFormat() { return this; }
  clearContent() { for (let i = 0; i < this.nr; i++) { const R = this.sh.data[this.r - 1 + i]; if (R) for (let j = 0; j < this.nc; j++) R[this.c - 1 + j] = ''; } return this; }
}
class Sheet {
  constructor(name) { this.name = name; this.data = []; this.maxR = 1000; this.maxC = 26; }
  getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc); }
  getLastRow() { for (let i = this.data.length - 1; i >= 0; i--) if (this.data[i] && this.data[i].some(v => v !== '' && v != null)) return i + 1; return 0; }
  getLastColumn() { return Math.max(0, ...this.data.map(r => r ? r.length : 0)); }
  getMaxRows() { return this.maxR; } getMaxColumns() { return this.maxC; }
  insertRowsAfter(a, n) { this.maxR += n; } insertColumnsAfter(a, n) { this.maxC += n; }
  clearContents() { this.data = []; } setFrozenRows() {} setName(n) { this.name = n; }
}
const books = {};
class Book { constructor(name) { this.id = newId('ss'); this.name = name; this.sheets = [new Sheet('Sheet1')]; books[this.id] = this; drive.files[this.id] = new File(name, '', this.id); }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; } insertSheet(n) { const s = new Sheet(n); this.sheets.push(s); return s; }
  getSheets() { return this.sheets; } getId() { return this.id; } getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; } }
class File {
  constructor(name, content, id) { this.name = name; this.content = content; this.id = id || newId('f'); this.created = new FakeDate(); this.trashed = false; this.parent = null; }
  getName() { return this.name; } getId() { return this.id; } getDateCreated() { return this.created; } getMimeType() { return 'text/csv'; }
  getBlob() { const c = this.content; return { getDataAsString: () => c }; } setContent(c) { this.content = c; return this; }
  setTrashed(t) { this.trashed = t; } getParents() { let done = false; const p = this.parent || drive.root; return { hasNext: () => !done, next: () => { done = true; return p; } }; }
}
class Folder { constructor(name) { this.id = newId('fo'); this.name = name; this.list = []; }
  getName() { return this.name; } getId() { return this.id; }
  getFiles() { const l = this.list.filter(f => !f.trashed); let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; }
  createFile(n, c) { const f = new File(n, c); f.parent = this; this.list.push(f); drive.files[f.id] = f; return f; } }
const drive = { files: {}, folders: {}, root: null };
drive.root = new Folder('My Drive');
const importFolder = new Folder('Behaviour import'); drive.folders[importFolder.id] = importFolder;
const store = {}, cache = {};
let ACTIVE = 'owner@example.org';
const tz = (d, opts) => new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'Europe/London' }, opts)).formatToParts(d).reduce((o, p) => (o[p.type] = p.value, o), {});
const G = {
  Date: FakeDate, console: Object.assign({}, console, { error() {} }), JSON, Math, Object, Array, String, Number, RegExp, Set, Map, Error, Intl,
  Utilities: {
    parseCsv: t => parseCsv(t.replace(/\r?\n$/, '')),
    formatDate(d, zone, f) { const p = tz(d, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' });
      if (f === 'yyyy-MM-dd') return `${p.year}-${p.month}-${p.day}`; if (f === 'HH:mm') return `${p.hour}:${p.minute}`;
      return `${p.hour}:${p.minute} ${p.weekday} ${+p.day} ${tz(d, { month: 'short' }).month}`; }
  },
  SpreadsheetApp: { create: n => new Book(n), openById: id => books[id] },
  DriveApp: { getFolderById: id => { if (!drive.folders[id]) throw new Error('no folder'); return drive.folders[id]; }, getFileById: id => { if (!drive.files[id]) throw new Error('no file'); return drive.files[id]; }, getRootFolder: () => drive.root },
  MimeType: { PLAIN_TEXT: 'text/plain' },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => store[k] == null ? null : store[k], setProperty: (k, v) => { store[k] = String(v); }, setProperties: o => Object.entries(o).forEach(([k, v]) => store[k] = String(v)), deleteProperty: k => delete store[k] }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] == null ? null : cache[k], put: (k, v) => { if (String(v).length > 100000) throw new Error('too big'); cache[k] = v; }, putAll: o => Object.entries(o).forEach(([k, v]) => { if (String(v).length > 100000) throw new Error('too big'); cache[k] = v; }), getAll: ks => Object.fromEntries(ks.filter(k => cache[k] != null).map(k => [k, cache[k]])), remove: k => delete cache[k] }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  Session: { getActiveUser: () => ({ getEmail: () => ACTIVE }), getEffectiveUser: () => ({ getEmail: () => 'owner@example.org' }) },
  ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => { const o = { timeBased: () => o, everyDays: () => o, atHour: () => o, nearMinute: () => o, inTimezone: () => o, everyMinutes: () => o, create: () => o }; return o; } },
  HtmlService: {
    XFrameOptionsMode: { DEFAULT: 0 },
    createTemplateFromFile(n) { const src = fs.readFileSync(path.join(ROOT, 'appscript', n + '.html'), 'utf8'); const t = { evaluate() { const html = src.replace(/<\?!=\s*boot\s*\?>/, t.boot); const o = { setTitle: () => o, addMetaTag: () => o, setXFrameOptionsMode: () => o, getContent: () => html }; return o; } }; return t; },
    createHtmlOutput(h) { const o = { setTitle: () => o, getContent: () => h }; return o; }
  }
};
vm.createContext(G);
const code = fs.readdirSync(path.join(ROOT, 'appscript')).filter(f => f.endsWith('.gs')).sort((a, b) => (a === 'Config.gs' ? -1 : b === 'Config.gs' ? 1 : a.localeCompare(b))).map(f => fs.readFileSync(path.join(ROOT, 'appscript', f), 'utf8')).join('\n');
vm.runInContext(code + '\nthis.__api={SETUP,writeTab_,WEEKLY_HEAD,setup,runFirstImport,runImportHistory,nightlyImport,doGet,saveOps,pullChanges,readTab_,buildPayload_,describeSet_,props_};', G);
const A = G.__api;

/* ---------- Power BI style files from the dummy data ---------- */
const schoolDays = JSON.parse(fs.readFileSync(path.join(DD, 'meta.json'))).school_days;
const classes = readDD('classes.csv'), code_ = {}; classes.forEach(c => code_[c.class_id] = c.class_code);
const sid = s => s.replace(/^S/, '');
const STAFF = readDD('staff.csv'), EM = {}, used = {};
STAFF.forEach(r => { let e = (r.first_name[0] + '.' + r.last_name).toLowerCase().replace(/[^a-z.'-]/g, ''); const n = used[e] = (used[e] || 0) + 1; EM[r.staff_id] = e + (n > 1 ? n : '') + '@rainford.org.uk'; });
const emailOf = id => EM[id];
function flowRun(stamp, lastDay, opts = {}) {
  const end = schoolDays.indexOf(lastDay), win = schoolDays.slice(Math.max(0, end - 14) + (opts.skip || 0), end + 1);
  const T = (t, h, rows) => [h.map(x => t + '[' + x + ']')].concat(rows);
  const files = {
    codes: T('Codes', ['date', 'period', 'class_id', 'student_id', 'staff_id', 'code', 'last_modified'],
      readDD('lesson_codes_raw.csv').filter(r => win.includes(r.date)).map(r => [r.date + 'T00:00:00', r.period, code_[r.class_id], sid(r.student_id), r.staff_id, r.code, r.last_modified])),
    lessons: T('Lessons', ['date', 'period', 'class_id', 'staff_id', 'room', 'students', 'n6', 'n5', 'n4', 'n3', 'n2', 'n1', 'n0', 'nL', 'nN'],
      readDD('lesson_summary.csv').filter(r => win.includes(r.date)).map(r => [r.date + 'T00:00:00', r.period, code_[r.class_id], r.staff_id, r.room, r.students, r.n6, r.n5, r.n4, r.n3, r.n2, r.n1, r.n0, r.nL, r.nN])),
    timetable: T('Timetable', ['class_id', 'day', 'period', 'staff_id', 'room'], readDD('timetable.csv').map(r => [code_[r.class_id], r.day, r.period, r.staff_id, r.room])),
    classes: T('Classes', ['class_id', 'subject', 'department', 'year', 'set', 'teacher_id', 'room'], classes.map(r => [r.class_code, r.subject, r.department, r.year, r.set, r.teacher_id, r.room])),
    'class-students': T('ClassStudents', ['class_id', 'student_id'], readDD('class_students.csv').map(r => [code_[r.class_id], sid(r.student_id)])),
    students: T('Students', ['student_id', 'first_name', 'last_name', 'year', 'form', 'sen', 'pupil_premium'], readDD('students.csv').map(r => [sid(r.student_id), r.first_name, r.last_name, 'Year ' + r.year, r.form, r.sen, r.pupil_premium])),
    staff: T('Staff', ['staff_id', 'title', 'first_name', 'last_name', 'email', 'department'], readDD('staff.csv').map(r => [r.staff_id, r.title, r.first_name, r.last_name, emailOf(r.staff_id), r.department])),
    forms: T('Forms', ['form', 'year', 'tutor_id', 'room'], readDD('forms.csv').map(r => [r.form, r.year, r.tutor_id, r.room]))
  };
  if (opts.cut) files.codes = files.codes.slice(0, opts.cut);
  Object.entries(files).forEach(([k, rows]) => importFolder.createFile('behaviour-' + k + '-' + stamp + '.csv', '\uFEFF' + toCsv(rows)));
  const man = [['Manifest[file]', 'Manifest[rows]']].concat(Object.entries(files).map(([k, r]) => [k.replace('-', ''), r.length - 1]));
  if (opts.badManifest) man[1][1] += 5;
  importFolder.createFile('behaviour-manifest-' + stamp + '.csv', toCsv(man));
}

let fails = 0; const check = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) fails++; };

console.log('Set-up');
A.SETUP.folder = 'https://drive.google.com/drive/folders/' + importFolder.id;
A.SETUP.adminEmails = 'sam@example.org, ' + emailOf('T057');
vm.runInContext('void 0', G);
A.setup();
check(!!store.SHEET_ID && store.DRIVE_FOLDER === importFolder.id, 'sheet made and folder saved');

console.log('Thu 17 Dec, 22:00: first import');
flowRun('2026-12-17-2130', '2026-12-17');
console.log('  ' + A.runFirstImport.call(null) );
const codes1 = A.readTab_('Codes').rows.length;
check(codes1 > 10000, 'codes tab filled (' + codes1 + ')');
check(A.readTab_('WeeklyCounts').rows.length === 0, 'nothing frozen on the first night');
check(A.readTab_('Lessons').rows.length > 3000, 'lessons tab filled (' + A.readTab_('Lessons').rows.length + ')');

console.log('History file');
const hist = [['History[week_start]', 'History[student_id]', 'History[class_id]', 'History[code]', 'History[count]']]
  .concat(readDD('weekly_code_counts.csv').map(r => [r.week_start, sid(r.student_id), code_[r.class_id], r.code, r.count]));
importFolder.createFile('behaviour-history-weekly-2026-12-17-2200.csv', toCsv(hist));
importFolder.createFile('behaviour-history-lessons-2026-12-17-2200.csv', toCsv([['Lessons[date]', 'Lessons[period]', 'Lessons[class_id]', 'Lessons[staff_id]', 'Lessons[room]', 'Lessons[students]', 'Lessons[n6]', 'Lessons[n5]', 'Lessons[n4]', 'Lessons[n3]', 'Lessons[n2]', 'Lessons[n1]', 'Lessons[n0]', 'Lessons[nL]', 'Lessons[nN]']]
  .concat(readDD('lesson_summary.csv').filter(r => r.date < '2026-11-27').map(r => [r.date, r.period, code_[r.class_id], r.staff_id, r.room, r.students, r.n6, r.n5, r.n4, r.n3, r.n2, r.n1, r.n0, r.nL, r.nN]))));
A.runImportHistory();
const hw = new Set(A.readTab_('WeeklyCounts').rows.map(r => r[0]));
check(hw.size === 3 && hw.has('2026-11-23'), 'three weeks of history kept (' + [...hw].join(', ') + ')');
check(A.readTab_('Lessons').rows.length === readDD('lesson_summary.csv').filter(r => r.date <= '2026-12-17').length, 'history lessons added in front of the window (' + A.readTab_('Lessons').rows.length + ')');

console.log('Fri 18 Dec, 22:00: nightly import');
NOW = new FakeDate('2026-12-18T22:00:00Z');
flowRun('2026-12-18-2130', '2026-12-18');
A.nightlyImport();
check(!store.LAST_IMPORT_ERROR, 'no error ' + (store.LAST_IMPORT_ERROR || ''));
check(JSON.parse(store.LAST_IMPORT).frozen.length === 0, 'history week not frozen twice');

console.log('The page, Fri 18 Dec at 11:45 (P3), as the mock-up\'s "now"');
NOW = new FakeDate('2026-12-18T11:45:00Z');
ACTIVE = emailOf('T057');
const page = A.doGet().getContent();
check(/window\.PBM_LIVE=/.test(page) && /"me":"T057"/.test(page) && /"period":"P3"/.test(page), 'page signs Ms Unsworth in as T057, Fri P3');
fs.writeFileSync('/tmp/live.html', page);
const boot = h => { const m = h.match(/window\.PBM_DATA=(.*?);window\.PBM_LIVE=(.*?);<\/script>/s); return m ? { data: JSON.parse(m[1]), live: JSON.parse(m[2]) } : null; };
for (const [em, want] of [['r12345@rainford.org.uk', 'Staff only'], ['someone@gmail.com', 'Staff only'], ['z.nobody@rainford.org.uk', 'not set up yet'], ['', 'Staff only']]) {
  ACTIVE = em; const h = A.doGet().getContent();
  check(h.includes(want) && !/PBM_DATA/.test(h), (em || 'no email') + ': "' + want + '" page, no data');
}
ACTIVE = 'r12345@rainford.org.uk';
let refused = 0; [() => A.saveOps([['actions', 'x', '{}']]), () => A.pullChanges(0)].forEach(f => { try { f(); } catch (e) { if (/Staff only/.test(e.message)) refused++; } });
check(refused === 2, 'a student account can\'t save or read records either');

console.log('Per-role data');
ACTIVE = emailOf('T057');
A.saveOps([['settings', '_', JSON.stringify({ llYear: { 9: 'T031' }, slt: ['T057'] })], ['profiles', 'T080', JSON.stringify({ teacher: true, tutor: false, forms: [], hod: true, dept: 'Maths' })]]);
store.PAYLOAD_FOR = '';
const full = boot(page).data, sz = {};
for (const id of ['T012', 'T044', 'T031', 'T080']) {
  ACTIVE = emailOf(id); const hp = A.doGet().getContent(); fs.writeFileSync('/tmp/live-' + id + '.html', hp); const b = boot(hp); if (id === 'T031') check(b.data.students.filter(x => x[3] === 9).length === full.students.filter(x => x[3] === 9).length, 'T031 (LL Year 9) gets the whole of Year 9'); if (id === 'T080') check(Object.keys(b.data.members).length > 50, 'T080 (HoD Maths) gets the Maths classes (' + Object.keys(b.data.members).length + ' classes with students)'); sz[id] = Math.round(JSON.stringify(b.data).length / 1024);
  const studs = new Set(b.data.students.filter(x => x[5] || x[6] || b.data.raw.some(r => r[3] === x[0])).map(x => x[0]));
  const rawStu = new Set(b.data.raw.map(r => r[3]).concat(b.data.weekly.map(r => r[1])));
  const mine = new Set(Object.values(b.data.members).flat());
  check([...rawStu].every(s => mine.has(s) || b.data.students.find(x => x[0] === s)), id + ': codes only for students in scope (' + rawStu.size + ' of ' + new Set(full.raw.map(r => r[3])).size + ' students with codes; page data ' + sz[id] + ' KB vs ' + Math.round(JSON.stringify(full).length / 1024) + ' KB)');
}
ACTIVE = emailOf('T012'); { const b = boot(A.doGet().getContent());
  const taught = new Set(full.classes.filter(c => c[5] === 'T012').map(c => c[0]).concat(full.timetable.filter(t => t[3] === 'T012').map(t => t[0])));
  const forms = full.forms.filter(f => f.tutor_id === 'T012').map(f => f.form);
  const allowed = new Set([...taught].flatMap(c => full.members[c] || []).concat(full.students.filter(x => forms.includes(x[4])).map(x => x[0])));
  check(b.data.raw.every(r => allowed.has(r[3])) && b.data.lessons.every(l => taught.has(l[2]) || b.data.members[l[2]]), 'T012 (teacher) gets codes only for students they teach, lessons only for classes their students are in'); }

ACTIVE = 'nobody@example.org';
let blocked = false; try { A.runFirstImport(); } catch (e) { blocked = /owns the app/.test(e.message); }
check(blocked, 'staff can\'t run the editor-only functions from the page');
ACTIVE = 'owner@example.org';

console.log('Same night again: refused (already imported)');
A.nightlyImport(); check(/No new files/.test(store.LAST_IMPORT_ERROR || ''), 'repeat refused'); delete store.LAST_IMPORT_ERROR;

console.log('Broken run: manifest count does not match');
flowRun('2026-12-18-2145', '2026-12-18', { badManifest: true });
A.nightlyImport(); check(/manifest says/.test(store.LAST_IMPORT_ERROR || ''), 'short file refused: ' + store.LAST_IMPORT_ERROR); delete store.LAST_IMPORT_ERROR;

NOW = new FakeDate('2026-12-18T22:00:00Z');
console.log('Mon 21 Dec night (window moves on, the week of 30 Nov is frozen)');
NOW = new FakeDate('2026-12-21T22:00:00Z');
// pretend Monday 21 Dec is a school day by moving the dummy days on: reuse Fri 18 Dec data, window from 1 Dec
flowRun('2026-12-21-2130', '2026-12-18', { skip: 1 });
const before = A.readTab_('WeeklyCounts').rows.length;
A.runFirstImport();
const fz = JSON.parse(store.LAST_IMPORT).frozen;
check(fz.length === 1 && fz[0] === '2026-11-30', 'week of 30 Nov frozen (' + fz.join(',') + ')');
const added = A.readTab_('WeeklyCounts').rows.filter(r => r[0] === '2026-11-30');
const expect = readDD('lesson_codes_raw.csv').filter(r => r.date >= '2026-11-30' && r.date <= '2026-12-04');
check(added.length > 0 && A.readTab_('WeeklyCounts').rows.length > before, 'frozen rows added (' + added.length + ' rows, ' + added.reduce((a, r) => a + Number(r[4]), 0) + ' codes; raw rows incl. both halves of doubles: ' + expect.length + ')');

console.log('Shared records');
NOW = new FakeDate('2026-12-21T22:00:00Z');
ACTIVE = emailOf('T057');
let r = A.saveOps([['actions', 'LA1', JSON.stringify({ id: 'LA1', action: 'Called home' })], ['settings', '_', JSON.stringify({ admins: ['T057'] })], ['seen', 'x1', '1']]);
check(r.saved === 3 && !r.rejected.length, 'admin saves an action, settings and a seen mark');
ACTIVE = emailOf('T012');
r = A.saveOps([['settings', '_', '{}'], ['profiles', 'T057', '{}'], ['profiles', 'T012', '{"teacher":true}']]);
check(r.saved === 1 && r.rejected.length === 2, 'teacher can\'t change Settings or someone else\'s roles');
const pc = A.pullChanges(0);
check(pc.rows.some(x => x[0] === 'actions') && !pc.rows.some(x => x[0] === 'seen'), 'pull gives others\' records but not their seen marks');
A.saveOps([['actions', 'LA1', '']]);
check(A.pullChanges(NOW.getTime() - 1000).rows.some(x => x[0] === 'actions' && x[2] === ''), 'a deletion reaches other pages');
fs.writeFileSync('/tmp/live_store.json', JSON.stringify(store));
ACTIVE = emailOf('T057');
const outsider = readDD('students.csv').find(x => x.year === '11').student_id;   // not taught by T012 (Maths, checked below)
A.saveOps([['concerns', 'CC9', JSON.stringify({ id: 'CC9', student_id: outsider, from: 'T057', to: 'T031', note: 'private' })], ['plan', 'PL9', JSON.stringify({ id: 'PL9', owner: 'T057', title: 'x' })], ['planHide', 'k1', '1']]);
ACTIVE = emailOf('T012');
const p2 = A.pullChanges(NOW.getTime() - 60000);
const t012classes = new Set(full.classes.filter(c => c[5] === 'T012').map(c => c[0]));
const teaches = [...t012classes].some(c => (full.members[c] || []).includes(Number(outsider.slice(1))));
check(!teaches && !p2.rows.some(x => x[1] === 'CC9' || x[1] === 'PL9' || x[0] === 'planHide'), 'another teacher\'s pull leaves out a concern about a student they don\'t teach, someone else\'s plan and plan dismissals');
ACTIVE = emailOf('T057');
check(A.pullChanges(NOW.getTime() - 60000).rows.some(x => x[1] === 'CC9'), 'the admin still gets it');
console.log(fails ? fails + ' FAILED' : 'All checks passed');
process.exit(fails ? 1 : 0);
