/* Google stand-ins for running the Apps Script code (appscript/*.gs) in Node, with a clock that can be set and any
   account signed in: env.NOW and env.ACTIVE. Used by appscript_test.js and appscript_year_test.js. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), DD = path.join(ROOT, 'dummy-data');

/* ---------- a fixed clock ---------- */
const RealDate = Date, env = { NOW: new Date('2026-12-17T22:00:00Z'), ACTIVE: 'owner@example.org' };
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(env.NOW.getTime()); } static now() { return env.NOW.getTime(); } }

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
const zlib = require('zlib');
function unzip(buf) {   // enough of the zip format for .xlsx files
  let e = buf.length - 22; while (buf.readUInt32LE(e) !== 0x06054b50) e--;
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = [];
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString(), lnl = buf.readUInt16LE(off + 26), lxl = buf.readUInt16LE(off + 28), data = buf.slice(off + 30 + lnl + lxl, off + 30 + lnl + lxl + size);
    out.push(blobOf(method ? zlib.inflateRawSync(data) : data, name)); p += 46 + nl + xl + cl;
  }
  return out;
}
function blobOf(content, name) { return { getDataAsString: () => Buffer.isBuffer(content) ? content.toString('utf8') : content, getName: () => name, setContentType() { return this; }, buf: content }; }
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
  getName() { return this.name; } getId() { return this.id; } getDateCreated() { return this.created; } getLastUpdated() { return this.created; }
  getMimeType() { return /\.xlsx$/.test(this.name) ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : /\.txt$/.test(this.name) ? 'text/plain' : 'text/csv'; }
  getBlob() { return blobOf(this.content, this.name); } setContent(c) { this.content = c; return this; }
  setTrashed(t) { this.trashed = t; return this; } addEditor(e) { (this.editors = this.editors || []).push(e); return this; }
  makeCopy(n, dir) { const f = new File(n, this.content); f.parent = dir; dir.list.push(f); drive.files[f.id] = f; if (books[this.id]) f.copyOf = JSON.parse(JSON.stringify(books[this.id].sheets.map(s => [s.name, s.data]))); return f; }
  getParents() { let done = false; const p = this.parent || drive.root; return { hasNext: () => !done, next: () => { done = true; return p; } }; }
}
class Folder { constructor(name) { this.id = newId('fo'); this.name = name; this.list = []; }
  getName() { return this.name; } getId() { return this.id; } isTrashed() { return false; } addEditor(e) { (this.editors = this.editors || []).push(e); return this; }
  createFolder(n) { const f = new Folder(n); drive.folders[f.id] = f; return f; }
  getFiles() { const l = this.list.filter(f => !f.trashed); let i = 0; return { hasNext: () => i < l.length, next: () => l[i++] }; }
  createFile(n, c) { if (n && n.isBlob) { c = /\.(csv|txt)$/.test(n.getName()) ? n.buf.toString('utf8') : n.buf; n = n.getName(); } const f = new File(n, c); f.parent = this; this.list.push(f); drive.files[f.id] = f; return f; } }
const drive = { files: {}, folders: {}, root: null };
drive.root = new Folder('My Drive');
const importFolder = new Folder('Behaviour import'); drive.folders[importFolder.id] = importFolder;
const store = {}, cache = {};
const tz = (d, opts) => new Intl.DateTimeFormat('en-GB', Object.assign({ timeZone: 'Europe/London' }, opts)).formatToParts(d).reduce((o, p) => (o[p.type] = p.value, o), {});
const G = {
  Date: FakeDate, console: { log: (...a) => env.quiet || console.log(...a), warn: (...a) => console.warn(...a), error() {} }, JSON, Math, Object, Array, String, Number, RegExp, Set, Map, Error, Intl,
  Utilities: {
    parseCsv: t => parseCsv(t.replace(/\r?\n$/, '')),
    unzip: b => unzip(b.buf),
    base64Decode: t => Buffer.from(t, 'base64'),
    newBlob: (data, type, name) => Object.assign(blobOf(Buffer.from(data), name), { isBlob: true }),
    formatDate(d, zone, f) { const p = tz(d, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' });
      if (f === 'yyyy-MM-dd') return `${p.year}-${p.month}-${p.day}`; if (f === 'HH:mm') return `${p.hour}:${p.minute}`; if (f === 'EEE d MMM') return `${p.weekday} ${+p.day} ${tz(d, { month: 'short' }).month}`;
      return `${p.hour}:${p.minute} ${p.weekday} ${+p.day} ${tz(d, { month: 'short' }).month}`; }
  },
  SpreadsheetApp: { flush() {}, create: n => new Book(n), openById: id => books[id] },
  DriveApp: { getFolderById: id => { if (!drive.folders[id]) throw new Error('no folder'); return drive.folders[id]; }, getFileById: id => { if (!drive.files[id]) throw new Error('no file'); return drive.files[id]; }, getRootFolder: () => drive.root },
  MimeType: { PLAIN_TEXT: 'text/plain', GOOGLE_SHEETS: 'gsheet', MICROSOFT_EXCEL: 'application/vnd.ms-excel' },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => store[k] == null ? null : store[k], setProperty: (k, v) => { store[k] = String(v); }, setProperties: o => Object.entries(o).forEach(([k, v]) => store[k] = String(v)), deleteProperty: k => delete store[k] }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] == null ? null : cache[k], put: (k, v) => { if (String(v).length > 100000) throw new Error('too big'); cache[k] = v; }, putAll: o => Object.entries(o).forEach(([k, v]) => { if (String(v).length > 100000) throw new Error('too big'); cache[k] = v; }), getAll: ks => Object.fromEntries(ks.filter(k => cache[k] != null).map(k => [k, cache[k]])), remove: k => delete cache[k], removeAll: ks => ks.forEach(k => delete cache[k]) }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
  Session: { getActiveUser: () => ({ getEmail: () => env.ACTIVE }), getEffectiveUser: () => ({ getEmail: () => 'owner@example.org' }) },
  ScriptApp: { getService: () => ({ getUrl: () => 'https://school.test/' }), getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => { const o = { timeBased: () => o, everyDays: () => o, atHour: () => o, nearMinute: () => o, inTimezone: () => o, everyMinutes: () => o, create: () => o }; return o; } },
  HtmlService: {
    XFrameOptionsMode: { DEFAULT: 0 },
    createTemplateFromFile(n) { const src = fs.readFileSync(path.join(ROOT, 'appscript', n + '.html'), 'utf8'); const t = { evaluate() { const html = src.replace(/<\?!=\s*boot\s*\?>/, t.boot); const o = { setTitle: () => o, addMetaTag: () => o, setXFrameOptionsMode: () => o, getContent: () => html }; return o; } }; return t; },
    createHtmlOutput(h) { const o = { setTitle: () => o, getContent: () => h }; return o; }
  }
};
vm.createContext(G);
const code = fs.readdirSync(path.join(ROOT, 'appscript')).filter(f => f.endsWith('.gs')).sort((a, b) => (a === 'Config.gs' ? -1 : b === 'Config.gs' ? 1 : a.localeCompare(b))).map(f => fs.readFileSync(path.join(ROOT, 'appscript', f), 'utf8')).join('\n');
vm.runInContext(code + '\nthis.__api={matchEmails_,uploadReference,checkReference,applyReference,staffAll_,parseStaffList_,parseEmails_,xlsxToRows_,parseWholeTT_,parseStudentTT_,refKind_,cleanRows_,SETUP,writeTab_,WEEKLY_HEAD,setup,runFirstImport,runImportHistory,nightlyImport,doGet,saveOps,pullChanges,readTab_,buildPayload_,describeSet_,props_,nightlyImport_,importIfNew_,todayImport,rebuildPayload,freeze_,tidyStore_,studentHistory,startNewYear,backupNow,setSecondOwner,importNow,blocks_,pickWeeks_,banner_,readSettings_,scopeFor_,saveContacts,holidays_};', G);
const A = G.__api;

const boot = html => { const m = html.match(/window\.PBM_DATA=(.*?);window\.PBM_LIVE=(.*?);<\/script>/s); return m ? { data: JSON.parse(m[1]), live: JSON.parse(m[2]) } : null; };
module.exports = { ROOT, DD, RealDate, FakeDate, env, parseCsv, toCsv, readDD, drive, importFolder, store, cache, books, G, A, boot };
