/* ---------- The web app ---------- */

/** Nothing is read or sent until the email is a school staff address AND in the staff list. */
function doGet() {
  const email = (Session.getActiveUser().getEmail() || '').toLowerCase();
  if (!isStaffEmail_(email)) return message_('Staff only', 'This app is for Rainford High staff. Sign in with your staff Google account.');
  const me = staffByEmail_(email);
  if (!me) return message_('You are not set up yet', email + ' is not in the staff list. Ask the admin to add you in Settings → Staff.');
  let payload = null;
  try { payload = payloadForToday_(); } catch (e) { return message_('The behaviour app is not ready yet', e.message); }
  if (!payload) return message_('No data yet', 'Ask the admin to run the first import.');

  const t = HtmlService.createTemplateFromFile('Index');
  t.boot = bootScript_(payload, me, email);
  return t.evaluate()
    .setTitle('Rainford High · Behaviour')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

function message_(title, text) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return HtmlService.createHtmlOutput(
    '<div style="font:16px system-ui,Segoe UI,Arial;max-width:520px;margin:80px auto;padding:24px;border-top:4px solid #a6192e;background:#fff">' +
    '<h2 style="margin:0 0 8px;color:#a6192e">' + esc(title) + '</h2><p style="color:#444">' + esc(text) + '</p></div>')
    .setTitle('Rainford High · Behaviour');
}

/** This person's data (trimmed to their roles), who they are, the time, and the records they may see, as one script tag. */
function bootScript_(payloadJson, staffId, email) {
  const settings = readSettings_(), admins = adminIds_();
  const isAdmin = admins.includes(staffId) || (settings.admins || []).includes(staffId);
  const data = JSON.parse(payloadJson);
  const store = readStoreRows_();
  const scope = scopeFor_(staffId, isAdmin, data, settings, store);
  const mine = store.filter(r => visible_(r, scope)).map(r => personal_(r, staffId)).filter(Boolean);
  const trimmed = trimData_(data, scope, mine);
  const now = whenNow_(data.meta.days);
  const live = {
    me: staffId, admin: isAdmin, admins: admins.length ? admins : [staffId],
    today: todayISO_(), day: now.day, period: now.period,
    store: mine, storeAt: Date.now(),
    contacts: scope.contacts ? readContacts_(scope) : null,
    banner: banner_(),
    importStatus: isAdmin ? importStatus_() : null,
    staffEmails: isAdmin ? staffAll_().map(r => [r.staff_id, r.email || '', r.title || '', r.first_name || '', r.last_name || '', r.department || '']) : null
  };
  const js = s => s.replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return '<script>window.PBM_DATA=' + js(JSON.stringify(trimmed)) + ';window.PBM_LIVE=' + js(JSON.stringify(live)) + ';</script>';
}

/** Which day of the app's current week, and which period, it is right now. */
function whenNow_(days) {
  const today = todayISO_(), week = days.slice(25), hm = nowHM_();
  let i = week.indexOf(today);
  if (i < 0) {   // weekend or holiday: show the last school day of the week
    i = 4; while (i > 0 && week[i] > today) i--;
    return { day: DAYS[i], period: 'P5' };
  }
  let period = 'Form';
  META.periods.filter(p => p.period === 'Form' || /^P\d$/.test(p.period)).forEach(p => { if (hm >= p.start) period = p.period; });
  return { day: DAYS[i], period: period };
}

function banner_() {
  const p = props_(), err = p.getProperty('LAST_IMPORT_ERROR');
  if (err) return 'The last import failed, so codes may be out of date. ' + err;
  const last = JSON.parse(p.getProperty('LAST_IMPORT') || '{}');
  if (last.date) {
    // stale if there's been a school day since the last import, other than today
    const hols = holidays_();
    let d = addDays_(last.date, 1), today = todayISO_(), missed = 0;
    while (d < today) { if (isSchoolDay_(d, hols)) missed++; d = addDays_(d, 1); }
    if (missed) return 'Codes were last imported ' + last.at + '. The nightly import hasn\'t run since.';
  }
  return '';
}

/* ---------- Who is who ---------- */

function adminEmails_() {
  return String(props_().getProperty('ADMIN_EMAILS') || '').toLowerCase().split(/[,;\s]+/).filter(Boolean);
}
function adminIds_() {
  const em = adminEmails_(), ids = [];
  staffEmails_().forEach(([id, e]) => { if (em.includes(e)) ids.push(id); });
  return ids;
}
/** Admin changes to the staff list (Settings → Staff): Store rows "staffEdit | <code> | {title, first_name, last_name,
    email, department, off}". They win over the imported list, so new or missing staff need no new file. */
function applyStaffEdits_(staff, rows) {
  const ed = {}; (rows || readStoreRows_()).forEach(r => { if (r[0] === 'staffEdit') try { ed[r[1]] = JSON.parse(r[2]); } catch (e) {} });
  const out = [], seen = {};
  staff.forEach(s => { const e = ed[s.staff_id]; seen[s.staff_id] = 1; out.push(e ? Object.assign({}, s, e, { staff_id: s.staff_id }) : s); });
  Object.keys(ed).forEach(k => { if (!seen[k]) out.push(Object.assign({ title: '', first_name: '', last_name: '', email: '', department: '' }, ed[k], { staff_id: k })); });
  return out.filter(s => !s.off).map(s => Object.assign(s, { email: String(s.email || '').toLowerCase().trim() }));
}
function staffAll_() { return applyStaffEdits_(readObjs_('Staff')); }
function staffEmails_() {
  const c = CacheService.getScriptCache(), hit = c.get('staffEmails');
  if (hit) return JSON.parse(hit);
  const out = staffAll_().filter(s => s.email && isStaffEmail_(s.email)).map(s => [s.staff_id, s.email]);
  c.put('staffEmails', JSON.stringify(out), 21600);
  return out;
}
function staffByEmail_(email) {
  if (!email) return null;
  const hit = staffEmails_().find(x => x[1] === email);
  return hit ? hit[0] : null;
}
function signedIn_() {
  const email = (Session.getActiveUser().getEmail() || '').toLowerCase();
  const id = isStaffEmail_(email) ? staffByEmail_(email) : null;
  if (!id) throw new Error('Staff only.');
  const s = readSettings_();
  return { id: id, email: email, admin: adminEmails_().includes(email) || (s.admins || []).includes(id) };
}
function requireAdmin_() { const u = signedIn_(); if (!u.admin) throw new Error('Only admins can do that.'); return u; }

/* ---------- Shared records (what the mock-up kept in the browser) ----------
   Store tab: coll | key | json | updated | by. One row per record. An empty json is a deletion.
   coll is the mock-up's local store key (actions, delegations, dropins, status, profiles, settings, …).
   seen and planHide are personal: their key is "<staff id>|<item>" and only that person gets them. */

const STORE_HEAD = ['coll', 'key', 'json', 'updated', 'by'];
const PERSONAL = ['seen', 'planHide'];

/** All live rows as [coll, key, json]. */
function readStoreRows_() {
  return readTab_('Store').rows.filter(r => r[2] !== '').map(r => [r[0], r[1], r[2]]);
}
/** Personal rows: keep only this person's, with the "<id>|" taken off. */
function personal_(r, me) {
  if (!PERSONAL.includes(r[0])) return r;
  const i = r[1].indexOf('|');
  return r[1].slice(0, i) === me ? [r[0], r[1].slice(i + 1), r[2] === '' ? '' : '1'] : null;
}

function holidays_() { const h = readSettings_().holidays; return Array.isArray(h) ? h : DEFAULT_HOLIDAYS; }

function readSettings_() {
  const c = CacheService.getScriptCache(), hit = c.get('settings');
  if (hit) return JSON.parse(hit);
  const row = readTab_('Store').rows.find(r => r[0] === 'settings' && r[1] === '_' && r[2] !== '');
  const s = row ? JSON.parse(row[2]) : {};
  try { c.put('settings', JSON.stringify(s), 600); } catch (e) {}
  return s;
}

/** Called by the page whenever someone saves. ops = [[coll, key, json], …]. */
function saveOps(ops) {
  const u = signedIn_(), rejected = [], ok = [];
  (ops || []).forEach(op => {
    let [c, k, j] = op.map(x => x == null ? '' : String(x));
    if (!c || !k) return;
    if ((c === 'settings' || c === 'contactsInfo' || c === 'staffEdit') && !u.admin) { rejected.push('only admins can change Settings'); return; }
    if (c === 'profiles' && k !== u.id && !u.admin) { rejected.push('you can only change your own roles'); return; }
    if (j.length > 49000) { rejected.push(c + ' record too big to save'); return; }
    if (PERSONAL.includes(c)) k = u.id + '|' + k;
    ok.push([c, k, j]);
  });
  if (ok.length) withLock_(() => writeStore_(ok, u.id));
  if (ok.some(o => o[0] === 'settings' || o[0] === 'profiles')) { CacheService.getScriptCache().remove('settings'); dropScopes_(); }
  if (ok.some(o => o[0] === 'staffEdit')) { CacheService.getScriptCache().remove('staffEmails'); try { buildPayload_(); } catch (e) { console.warn(e); } }
  return { saved: ok.length, rejected: rejected };
}

/** Writes in one go: reads only the coll and key columns, updates changed rows, appends new ones.
    Also keeps the last 15 minutes of changes in the cache, so the pages' minute-by-minute check
    doesn't have to read the sheet. */
function writeStore_(ops, by) {
  const sh = tab_('Store', STORE_HEAD), n = sh.getLastRow() - 1, now = Date.now();
  const keys = n > 0 ? sh.getRange(2, 1, n, 2).getValues().map(r => [String(r[0]), String(r[1])]) : [];
  const at = {}; keys.forEach((r, i) => at[r[0] + '\u0001' + r[1]] = i);
  const add = [], upd = [];
  ops.forEach(([c, k, j]) => {
    const key = c + '\u0001' + k, i = at[key];
    if (i == null) { if (j !== '') { at[key] = n + add.length; add.push([c, k, j, now, by]); } }
    else upd.push([i, [j, now, by]]);
  });
  if (upd.length) {
    // contiguous block covering every changed row: one read and one write however many rows changed
    const lo = Math.min(...upd.map(u => u[0])), hi = Math.max(...upd.map(u => u[0]));
    if (hi - lo < 2000) {
      const blk = sh.getRange(lo + 2, 3, hi - lo + 1, 3).getValues().map(r => r.map(String));
      upd.forEach(([i, v]) => blk[i - lo] = v.map(String));
      sh.getRange(lo + 2, 3, blk.length, 3).setNumberFormat('@').setValues(blk);
    } else upd.forEach(([i, v]) => sh.getRange(i + 2, 3, 1, 3).setNumberFormat('@').setValues([v.map(String)]));
  }
  if (add.length) writeRows_(sh, n + 2, add, 5);
  recentAdd_(ops, now);
}

/* The recent-changes list in the cache: {from: ms, rows: [[coll, key, json, ms]]}. */
function recentAdd_(ops, now) {
  const c = CacheService.getScriptCache();
  let r = null; try { r = JSON.parse(c.get('recent') || 'null'); } catch (e) {}
  if (!r) r = { from: now, rows: [] };
  ops.forEach(([cl, k, j]) => r.rows.push([cl, k, j, now]));
  const cut = now - 15 * 60000;
  r.rows = r.rows.filter(x => x[3] >= cut);
  let txt = JSON.stringify(r);
  while (txt.length > 90000 && r.rows.length) { r.from = r.rows[0][3] + 1; r.rows.shift(); txt = JSON.stringify(r); }
  r.from = Math.max(r.from, cut);
  c.putAll({ recent: JSON.stringify(r), lastWrite: String(now) }, 1800);
  c.put('lastWrite', String(now), 21600);
}

/** Changes since the page last asked (the page asks every minute), filtered to what this person may see. */
function pullChanges(since) {
  const u = signedIn_(), from = Number(since || 0) - 5000;
  let banner; try { banner = banner_(); } catch (e) {}
  let rows, r = null;
  const cache = CacheService.getScriptCache(), last = Number(cache.get('lastWrite') || 0);
  if (last && last < from) return { at: Date.now(), rows: [], banner: banner };   // nothing saved since
  try { r = JSON.parse(cache.get('recent') || 'null'); } catch (e) {}
  if (r && r.from <= from) rows = r.rows.filter(x => x[3] >= from).map(x => [x[0], x[1], x[2]]);
  else rows = readTab_('Store').rows.filter(x => Number(x[3]) >= from).map(x => [x[0], x[1], x[2]]);
  if (!rows.length) return { at: Date.now(), rows: [], banner: banner };
  const scope = cachedScope_(u);
  rows = rows.filter(x => x[2] === '' || visible_(x, scope)).map(x => personal_(x, u.id)).filter(Boolean);
  return { at: Date.now(), rows: rows, banner: banner };
}

/** Deleted records leave an empty row for a week so other open pages hear about it, then go. */
function compactStore_() {
  const sh = book_().getSheetByName('Store'); if (!sh || sh.getLastRow() < 2) return;
  const week = Date.now() - 7 * 864e5, v = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().map(r => r.map(String));
  const keep = v.filter(r => !(r[2] === '' && Number(r[3]) < week));
  if (keep.length === v.length) return;
  sh.getRange(2, 1, v.length, 5).clearContent();
  if (keep.length) writeRows_(sh, 2, keep, 5);
}

/* ---------- Contacts (admin upload in Settings → Contacts) ---------- */

function saveContacts(map) {
  requireAdmin_();
  const rows = Object.keys(map || {}).map(id => [id, JSON.stringify(map[id])]);
  withLock_(() => writeTab_('Contacts', ['student_id', 'json'], rows));
  return { ok: true, n: rows.length };
}
/** Contacts for the students in this person's scope only (Learning Leaders: their year). */
function readContacts_(scope) {
  const out = {};
  readTab_('Contacts').rows.forEach(r => {
    if (!scope.all && !scope.students[Number(String(r[0]).replace(/\D/g, ''))]) return;
    try { out[r[0]] = JSON.parse(r[1]); } catch (e) {} });
  return out;
}

/* ---------- Admin buttons in Settings → Data import ---------- */

function testImport() { requireAdmin_(); try { return { ok: true, msg: describeSet_(), status: importStatus_() }; } catch (e) { return { ok: false, msg: e.message, status: importStatus_() }; } }
function importNow() {
  requireAdmin_();
  try { const r = nightlyImport_(true); return { ok: true, msg: r, status: importStatus_() }; }
  catch (e) { props_().setProperty('LAST_IMPORT_ERROR', e.message); return { ok: false, msg: e.message, status: importStatus_() }; }
}
function setImportFolder(link) {
  requireAdmin_();
  const id = folderId_(link);
  let name; try { name = DriveApp.getFolderById(id).getName(); }
  catch (e) { return { ok: false, msg: 'Can\'t open that folder. It must belong to, or be shared with, the account that deployed the app.', status: importStatus_() }; }
  props_().setProperty('DRIVE_FOLDER', id);
  return { ok: true, msg: 'Saved: ' + name, status: importStatus_() };
}
/** Settings → Data import: upload an export (timetable, student timetable, staff list, staff emails) into the folder. */
function uploadReference(f) {
  requireAdmin_();
  if (!f || !f.name || !f.data) return { ok: false, msg: 'No file.', status: importStatus_() };
  if (!/\.(xlsx|csv|txt)$/i.test(f.name)) return { ok: false, msg: 'Upload the export as .xlsx, .csv or .txt.', status: importStatus_() };
  const blob = Utilities.newBlob(Utilities.base64Decode(f.data), f.type || MimeType.PLAIN_TEXT, f.name);
  const file = folder_().createFile(blob);
  let kind = ''; try { kind = refKind_(readAnyRows_(file)); } catch (e) {}
  if (!kind) { file.setTrashed(true); return { ok: false, msg: f.name + ' doesn\'t look like a timetable, student timetable, staff list or staff emails export, so it wasn\'t kept. Check it has its headings (for example Staff Code and Full Name).', status: importStatus_() }; }
  return checkReference(REF_LABELS[kind] + ' uploaded.');
}
/** What applying the newest exports would change. Nothing is written. */
function checkReference(first) {
  requireAdmin_();
  try { return { ok: true, check: true, msg: (first ? first + '\n\n' : '') + previewReference_(), status: importStatus_() }; }
  catch (e) { return { ok: false, msg: e.message, status: importStatus_() }; }
}
/** Applies the newest exports now, rather than waiting for tonight. */
function applyReference() {
  requireAdmin_();
  try {
    const r = withLock_(() => { const x = buildReference_(readObjs_('Students'), readObjs_('Codes')); buildPayload_(); return x; });
    return { ok: true, msg: 'Applied: ' + Object.keys(r.counts).map(k => k + ' ' + r.counts[k]).join(', ') + '.' + (r.warnings.length ? '\n' + r.warnings.join('\n') : '') + '\nReload the page to see it.', status: importStatus_() };
  } catch (e) { return { ok: false, msg: e.message, status: importStatus_() }; }
}
function setTimers(on) { requireAdmin_(); setTimers_(on); return { ok: true, msg: on ? 'Timers on.' : 'Timers off.', status: importStatus_() }; }

function importStatus_() {
  const p = props_(); let folderName = '';
  try { if (p.getProperty('DRIVE_FOLDER')) folderName = DriveApp.getFolderById(p.getProperty('DRIVE_FOLDER')).getName(); } catch (e) { folderName = '(can\'t open the folder)'; }
  return {
    folderName: folderName,
    last: JSON.parse(p.getProperty('LAST_IMPORT') || '{}'),
    today: p.getProperty('TODAY_IMPORT') || '',
    error: p.getProperty('LAST_IMPORT_ERROR') || '',
    triggers: ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction()),
    refs: refStatus_()
  };
}

/** The file in use for each export, for Settings → Data import. */
function refStatus_() {
  try { const r = referenceFiles_(true), out = {};
    Object.keys(REF_LABELS).forEach(k => out[k] = r[k] ? r[k].file.getName() + ' · ' + Utilities.formatDate(r[k].file.getLastUpdated(), TZ, 'd MMM yyyy') : '');
    return out; } catch (e) { return {}; }
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('The app is busy (an import may be running). Try again in a minute.');
  try { return fn(); } finally { lock.releaseLock(); }
}

