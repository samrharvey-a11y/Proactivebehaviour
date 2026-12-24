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
  const data = JSON.parse(payloadJson), storeAt = Date.now();   // before the read, so a save made during it is picked up by the first check
  const store = readStoreRows_();
  const scope = scopeFor_(staffId, isAdmin, data, settings, store), parents = parentMap_(store);
  const mine = store.map(r => view_(r, scope, parents)).filter(Boolean).map(r => personal_(r, staffId)).filter(Boolean);
  const trimmed = trimData_(data, scope);
  const now = whenNow_(data.meta.days);
  let url = ''; try { url = ScriptApp.getService().getUrl(); } catch (e) {}
  const live = {
    me: staffId, admin: isAdmin, admins: admins.length ? admins : [staffId],
    today: todayISO_(), day: now.day, period: now.period,
    store: mine, storeAt: storeAt, url: url,
    contacts: scope.contacts ? readContacts_(scope) : null,
    banner: banner_(isAdmin),
    importStatus: isAdmin ? importStatus_() : null,
    staffEmails: isAdmin ? staffAll_().map(r => [r.staff_id, r.email || '', r.title || '', r.first_name || '', r.last_name || '', r.department || '']) : null
  };
  const js = s => s.replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return '<script>window.PBM_DATA=' + js(JSON.stringify(trimmed)) + ';window.PBM_LIVE=' + js(JSON.stringify(live)) + ';</script>';
}

/** Which day of the app's current week, and which period, it is right now. */
function whenNow_(days) {
  const today = todayISO_(), week = days.slice(-5), hm = nowHM_();
  let i = week.indexOf(today);
  if (i < 0) {   // weekend or holiday: show the last school day of the week
    i = 4; while (i > 0 && week[i] > today) i--;
    return { day: DAYS[i], period: 'P5' };
  }
  let period = 'Form';
  periods_().filter(p => p.period === 'Form' || /^P\d$/.test(p.period)).forEach(p => { if (hm >= p.start) period = p.period; });
  return { day: DAYS[i], period: period };
}

/** The bar at the top of the page. Admins see why an import failed; everyone else only sees how old the codes are. */
function banner_(admin) {
  const p = props_(), err = p.getProperty('LAST_IMPORT_ERROR'), last = JSON.parse(p.getProperty('LAST_IMPORT') || '{}');
  if (err && admin) return 'The last import failed, so codes may be out of date. ' + err;
  if (last.date) {
    // out of date if there's been a school day since the last import, other than today
    const hols = holidays_();
    let d = addDays_(last.date, 1), today = todayISO_(), missed = 0;
    while (d < today) { if (isSchoolDay_(d, hols)) missed++; d = addDays_(d, 1); }
    if (missed) return 'Codes are up to ' + prettyDate_(last.date) + '.' + (admin ? ' The nightly import hasn\'t run since.' : '');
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
const ADMIN_COLLS = ['settings', 'contactsInfo', 'staffEdit', 'roleOk'];
/* Records that belong to whoever made them, and the field that says who that is. Nobody else can change or delete them. */
const AUTHOR = { actions: 'staff', delegations: 'from_staff_id', dropins: 'from_staff_id', concerns: 'from', convos: 'tutor_id', comments: 'staff', plan: 'owner', support: 'by', reports: 'by' };
const LEADER_COLLS = ['shortlist', 'slsnap', 'support'];
/* What has happened to a request or concern: one row each, keyed by the id of the record it is about. */
const CHILD_COLLS = ['status', 'outcome', 'done', 'dealt', 'visited', 'assign'];
const PARENT_COLLS = ['delegations', 'dropins', 'concerns', 'actions'];

/* What each kind of record must have: the field that repeats its key, then the fields the pages can't do without. */
const REC_NEED = { actions: ['id'], delegations: ['delegation_id', 'created'], dropins: ['request_id', 'requested', 'status'], concerns: ['id', 'date'],
  convos: ['conversation_id', 'date'], comments: ['id', 'at', 'text'], reports: ['id', 'from'], support: ['id', 'date'], plan: ['id'], shortlist: ['shortlist_id'], slsnap: ['shortlist_id'] };
/* Fields people type in or pick by name. The pages show these as plain text. Every other field is an id, date or code. */
const FREE_TEXT = ['note', 'text', 'outcome', 'topic', 'task', 'linked_action', 'follow_up', 'reason', 'action', 'incident', 'place', 'room', 'type', 'target', 'source', 'll_note'];
/** Ids, dates and codes go into other people's pages, so they can't hold < > or ". */
function markup_(v) {
  if (typeof v === 'string') return /[<>"]/.test(v);
  return !!v && typeof v === 'object' && Object.keys(v).some(k => !FREE_TEXT.includes(k) && markup_(v[k]));
}
/** Is this something the pages could have made? */
function wellFormed_(c, k, j) {
  if (markup_(k)) return false;
  if (j === '' || ADMIN_COLLS.includes(c)) return true;
  let o; try { o = JSON.parse(j); } catch (e) { return false; }
  const need = REC_NEED[c];
  if (need && (!o || typeof o !== 'object' || o[need[0]] !== k || need.some(f => typeof o[f] !== 'string' || !o[f]))) return false;
  if (c === 'outcome') return typeof o === 'string';
  return c === 'plan' || !markup_(o);   // a plan is only ever sent to its owner
}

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

/** A holiday with no proper start date, or over 100 days long (a mistyped year), is ignored: it would make every day a
    holiday and leave the app with no weeks to show. The page does the same (isSchoolDay). */
function holidays_() {
  const h = readSettings_().holidays;
  return Array.isArray(h) ? h.filter(x => x && /^20\d\d-\d\d-\d\d$/.test(x.from) && (!x.to || x.to <= addDays_(x.from, 100))) : DEFAULT_HOLIDAYS;
}

/** Settings are one row for each setting, so two admins changing different things don't undo each other.
    (Before January 2027 they were one row, "_": anything not changed since still comes from it.) */
function readSettings_() {
  const c = CacheService.getScriptCache(), hit = c.get('settings');
  if (hit) return JSON.parse(hit);
  const rows = readTab_('Store').rows.filter(r => r[0] === 'settings' && r[2] !== ''), old = rows.find(r => r[1] === '_');
  const s = old ? JSON.parse(old[2]) : {};
  rows.forEach(r => { if (r[1] !== '_') try { s[r[1]] = JSON.parse(r[2]); } catch (e) {} });
  try { c.put('settings', JSON.stringify(s), 600); } catch (e) {}
  return s;
}

/** Called by the page whenever someone saves. ops = [[coll, key, json], …]. Anything they may not change is left as it
    was and sent back, so their page shows what is really saved. */
function saveOps(ops) {
  const u = signedIn_(), rejected = [], ok = [], back = [], no = (op, why) => { rejected.push(why); back.push([op[0], op[1]]); };
  ops = (ops || []).map(op => op.map(x => x == null ? '' : String(x))).filter(op => op[0] && op[1]);
  if (!ops.length) return { saved: 0, rejected: [], back: [] };
  const own = ops.every(op => PERSONAL.includes(op[0]) || op[0] === 'plan' || ADMIN_COLLS.includes(op[0]) || op[0] === 'profiles');
  const scope = own ? null : cachedScope_(u);
  withLock_(() => {
    const idx = storeIndex_(), batch = {}; ops.forEach(op => { if (op[2] !== '') batch[op[0] + '\u0001' + op[1]] = op[2]; });
    const saved = (c, k) => { const i = idx.at[c + '\u0001' + k]; return i == null ? '' : idx.json(i); };
    const parentOf = k => { for (const c of PARENT_COLLS) { const j = saved(c, k) || batch[c + '\u0001' + k]; if (j) return [c, JSON.parse(j)]; } return null; };
    ops.forEach(op => {
      let [c, k, j] = op;
      if (j.length > 49000) return no(op, 'that record is too big to save');
      if (PERSONAL.includes(c)) { ok.push([c, u.id + '|' + k, j]); return; }
      if (!wellFormed_(c, k, j)) return no(op, 'that record isn\'t complete');
      if (ADMIN_COLLS.includes(c)) { if (u.admin) ok.push(op); else no(op, 'only admins can change Settings'); return; }
      if (c === 'profiles') { if (k === u.id || u.admin) ok.push(op); else no(op, 'you can only change your own roles'); return; }
      if (LEADER_COLLS.includes(c) && !(u.admin || scope && (scope.all || scope.leader))) return no(op, 'only Learning Leaders, heads of department and SLT can change that');
      if (c === 'shortlist' || c === 'slsnap') { ok.push(op); return; }
      if (AUTHOR[c]) {
        const old = j === '' ? archived_(c, k) : null, was = saved(c, k) || (old ? old.json : ''), f = AUTHOR[c], by = x => { try { return JSON.parse(x)[f] || ''; } catch (e) { return ''; } };
        const boss = u.admin || c === 'reports' && scope && (scope.all || scope.leader);   // any leader can end or extend a report
        if (was && by(was) !== u.id && !boss) return no(op, 'that was logged by someone else');
        if (!was && j !== '' && by(j) !== u.id) return no(op, 'that was logged by someone else');
        if (was && j !== '' && by(j) !== by(was)) return no(op, 'that was logged by someone else');
        if (old) old.clear();
        ok.push(op); return;
      }
      if (CHILD_COLLS.includes(c)) {
        const lead = u.admin || scope && (scope.all || scope.leader), P = /^(AUTO-|LS|SEED-|sent\|)/.test(k) ? null : parentOf(k);
        if (!P) { if (lead || (j === '' && saved(c, k) === '')) ok.push(op); else no(op, 'only Learning Leaders, heads of department and SLT can change that'); return; }
        const [pc, o] = P, taken = saved('assign', k), who = taken ? JSON.parse(taken) : '';
        if (c === 'assign' && j !== '' && who && JSON.parse(j) !== who) return no(op, (staffName_(who) || who) + ' has already picked that up');
        const party = who === u.id || [AUTHOR[pc], 'to', 'to_staff_id'].some(f => o[f] === u.id);
        if (!party && !lead) return no(op, 'that isn\'t yours to change');
        ok.push([c, k, j, pc, JSON.stringify(o)]); return;
      }
      no(op, 'the app doesn\'t keep “' + c + '” records');
    });
    // a refused pick-up takes its "accepted" with it
    back.filter(b => b[0] === 'assign').forEach(b => { const i = ok.findIndex(o => o[0] === 'status' && o[1] === b[1]); if (i >= 0) { ok.splice(i, 1); back.push(['status', b[1]]); } });
    if (ok.length) writeStore_(ok, u.id, idx);
    back.forEach(b => b[2] = saved(b[0], b[1]));
  });
  if (ok.some(o => o[0] === 'settings' || o[0] === 'profiles' || o[0] === 'roleOk')) { CacheService.getScriptCache().remove('settings'); dropScopes_(); }
  if (ok.some(o => o[0] === 'staffEdit')) CacheService.getScriptCache().remove('staffEmails');
  if (ok.some(o => o[0] === 'staffEdit' || o[0] === 'settings' && ['holidays', 'periodTimes'].includes(o[1]))) { try { withLock_(() => buildPayload_()); } catch (e) { console.warn(e); } }
  return { saved: ok.length, rejected: rejected, back: back };
}
function staffName_(id) { const s = staffAll_().find(x => x.staff_id === id); return s ? [s.title || s.first_name, s.last_name].filter(Boolean).join(' ') : ''; }

/** Where each record is in the Store tab (only the coll and key columns are read), and a way to read one record's json. */
function storeIndex_() {
  const sh = tab_('Store', STORE_HEAD), n = sh.getLastRow() - 1, at = {};
  if (n > 0) sh.getRange(2, 1, n, 2).getValues().forEach((r, i) => at[String(r[0]) + '\u0001' + String(r[1])] = i);
  return { sh: sh, n: Math.max(0, n), at: at, json: i => i >= n ? '' : String(sh.getRange(i + 2, 3, 1, 1).getValues()[0][0]) };
}

/** A record's rows in the Archive tab, or null: its latest json, and a way to empty them when it is deleted. */
function archived_(c, k) {
  const sh = book_().getSheetByName('Archive'), n = sh ? sh.getLastRow() - 1 : 0, rows = [];
  if (n > 0) sh.getRange(2, 1, n, 2).getValues().forEach((r, i) => { if (String(r[0]) === c && String(r[1]) === k) rows.push(i + 2); });
  const json = rows.length ? String(sh.getRange(rows[rows.length - 1], 3, 1, 1).getValues()[0][0]) : '';
  return json ? { json: json, clear: () => rows.forEach(i => sh.getRange(i, 3, 1, 1).clearContent()) } : null;
}

/** Writes in one go: updates changed rows, appends new ones. When a batch holds the same record twice (logged, then
    changed or undone before it was sent) the last one wins. Also keeps the last 15 minutes of changes in the cache, so
    the pages' minute-by-minute check doesn't have to read the sheet. */
function writeStore_(ops, by, idx) {
  const now = Date.now(), lastOf = {}; ops.forEach(o => lastOf[o[0] + '\u0001' + o[1]] = o);
  ops = Object.keys(lastOf).map(k => lastOf[k]); idx = idx || storeIndex_();
  const sh = idx.sh, n = idx.n, add = [], upd = [];
  ops.forEach(([c, k, j]) => {
    const i = idx.at[c + '\u0001' + k];
    if (i == null) { if (j !== '') add.push([c, k, j, now, by]); }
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
  SpreadsheetApp.flush();
  recentAdd_(ops, Date.now());   // the time it could first be read, not when the write began: a check made in between comes back for it
}

/* The recent-changes list in the cache: {from: ms, rows: [[coll, key, json, ms, parent coll, parent json]]}. The parent
   is the request or concern a status or reply is about, which decides who may see it. */
function recentAdd_(ops, now) {
  const c = CacheService.getScriptCache();
  let r = null; try { r = JSON.parse(c.get('recent') || 'null'); } catch (e) {}
  if (!r) r = { from: now, rows: [] };
  ops.forEach(o => r.rows.push([o[0], o[1], o[2], now].concat(o[3] ? [o[3], o[4]] : [])));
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
  const u = signedIn_(), at = Date.now(), from = Number(since || 0) - 5000;
  let banner; try { banner = banner_(u.admin); } catch (e) {}
  let rows, parents = {}, r = null;
  const cache = CacheService.getScriptCache(), last = Number(cache.get('lastWrite') || 0);
  if (last && last < from) return { at: at, rows: [], banner: banner };   // nothing saved since
  try { r = JSON.parse(cache.get('recent') || 'null'); } catch (e) {}
  if (r && r.from <= from) {
    rows = r.rows.filter(x => x[3] >= from); rows.forEach(x => { if (x[4]) try { parents[x[1]] = [x[4], JSON.parse(x[5])]; } catch (e) {} });
    rows = rows.map(x => [x[0], x[1], x[2]]);
  } else {   // the tab has the time each write began, so look a minute further back
    const all = readTab_('Store').rows; parents = parentMap_(all); rows = all.filter(x => Number(x[3]) >= from - 60000).map(x => [x[0], x[1], x[2]]);
  }
  if (!rows.length) return { at: at, rows: [], banner: banner };
  const scope = cachedScope_(u);
  rows = rows.map(x => x[2] === '' ? x : view_(x, scope, parents)).filter(Boolean).map(x => personal_(x, u.id)).filter(Boolean);
  return { at: at, rows: rows, banner: banner };
}

/** Keeps the Store tab small, because every page load reads all of it. Deleted records leave an empty row for a week so
    other open pages hear about it, then go. Finished records older than ARCHIVE_DAYS move to the Archive tab, where the
    student vault still finds them. Anything not finished stays. */
function tidyStore_(moveAll) {
  const sh = book_().getSheetByName('Store'); if (!sh || sh.getLastRow() < 2) return 0;
  const week = Date.now() - 7 * 864e5, cut = moveAll ? '9999' : addDays_(todayISO_(), -ARCHIVE_DAYS), cutMs = moveAll ? Infinity : Date.now() - ARCHIVE_DAYS * 864e5;
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().map(r => r.map(String)), val = {}, gone = {};
  v.forEach(r => { if (r[0] === 'status' && r[2] !== '') val[r[1]] = r[2].replace(/"/g, ''); });
  const old = r => {
    if (r[2] === '' || CHILD_COLLS.includes(r[0]) || !(AUTHOR[r[0]] || r[0] === 'shortlist' || r[0] === 'slsnap')) return false;
    let o; try { o = JSON.parse(r[2]); } catch (e) { return false; }
    if (r[0] === 'reports' && !o.ended && !o.until && !moveAll) return false;   // still on report
    const date = String(o.ended || o.until || o.date || o.created || o.requested || o.for_week || o.at || '').slice(0, 10) || new Date(Number(r[3]) || 0).toISOString().slice(0, 10);
    if (date >= cut) return false;
    if (moveAll) return true;
    if (r[0] === 'delegations') return (val[r[1]] || o.status) === 'done';
    if (r[0] === 'concerns') return (val[r[1]] || o.status) === 'dealt';
    return true;
  };
  v.forEach(r => { if (old(r)) gone[r[1]] = 1; });
  const isOld = r => gone[r[1]] && (CHILD_COLLS.includes(r[0]) || old(r)) || r[0] === 'status' && /^sent\|/.test(r[1]) && (moveAll || r[1].split('|')[2] < cut);
  const dropped = r => r[2] === '' ? Number(r[3]) < week : PERSONAL.includes(r[0]) && Number(r[3]) < cutMs;
  const arch = v.filter(r => r[2] !== '' && isOld(r) && r[0] !== 'plan' && r[0] !== 'slsnap'), keep = v.filter(r => !dropped(r) && !isOld(r));
  if (keep.length === v.length) return 0;
  appendRows_('Archive', STORE_HEAD, arch);   // first, so nothing is lost if this stops half way
  replaceRows_(sh, 2, keep, 5);
  return arch.length;
}

/** The student vault: archived records about one student, and their removals, patrol calls and skipped lessons from
    before the last 3 weeks. Called when someone opens the student's file. */
function studentHistory(sid) {
  const u = signedIn_(), scope = cachedScope_(u), n = idNum_(sid);
  if (!scope.all && !(scope.vault && scope.vault[n])) throw new Error('That student isn\'t in your area.');
  const A = readTab_('Archive').rows, parents = parentMap_(A), ids = {}, latest = {};
  A.forEach(r => { if (CHILD_COLLS.includes(r[0])) return; let o; try { o = JSON.parse(r[2]); } catch (e) { return; } if (studentsIn_(o).includes(n)) ids[r[1]] = 1; });
  A.forEach(r => { if (ids[r[1]]) latest[r[0] + '\u0001' + r[1]] = [r[0], r[1], r[2]]; });
  const rows = Object.keys(latest).map(k => view_(latest[k], scope, parents)).filter(Boolean);
  let real = String(n); readTab_('IdMap').rows.forEach(r => { if (r[0] === 's' && Number(r[2]) === n) real = r[1]; });
  const slot = {}; readObjs_('Timetable').forEach(r => slot[r.class_id + '|' + r.day + '|' + r.period] = 1);
  const codes = mergeDoubles_(readObjs_('Codes').filter(r => r.student_id === real && INCIDENT_CODES.includes(r.code)), slot);
  const incidents = readObjs_('Incidents').filter(r => r.student_id === real).concat(codes).map(r => [r.date, r.period, r.class_id, r.code]);
  return { rows: rows, incidents: incidents };
}

/* ---------- Contacts (admin upload in Settings → Contacts) ---------- */

function saveContacts(map) {
  requireAdmin_();
  const rows = Object.keys(map || {}).map(id => [id, JSON.stringify(map[id])]);
  withLock_(() => writeTab_('Contacts', ['student_id', 'json'], rows));
  return { ok: true, n: rows.length };
}
/** Parent contacts: everyone's for SLT and admins, a Learning Leader's own year only (not other students they teach). */
function readContacts_(scope) {
  const out = {};
  readTab_('Contacts').rows.forEach(r => {
    if (!scope.all && !scope.own[Number(String(r[0]).replace(/\D/g, ''))]) return;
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
  const res = checkReference(REF_LABELS[kind] + ' uploaded. It goes live at the next nightly import, or now with Apply.');
  if (res.ok) return res;
  // left in the folder, a file that fails its check would stop every nightly import. If the check still fails without it, the fault is elsewhere: keep it
  file.setTrashed(true);
  if (!checkReference().ok) { file.setTrashed(false); return res; }
  return { ok: false, msg: res.msg + ' The file wasn\'t kept, so the app carries on with the one before.', status: importStatus_() };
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
/* ---------- Backups and the new school year (Settings → Data import, Settings → New school year) ---------- */

function backupFolder_() {
  const p = props_(), id = p.getProperty('BACKUP_FOLDER');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const parents = DriveApp.getFileById(p.getProperty('SHEET_ID')).getParents();
  const f = (parents.hasNext() ? parents.next() : DriveApp.getRootFolder()).createFolder('Behaviour app backups (private)');
  p.setProperty('BACKUP_FOLDER', f.getId()); return f;
}
/** Copies the data sheet. Weekly copies are kept BACKUPS_KEPT deep; a named copy (end of year) is never tidied away. */
function backup_(name) {
  const p = props_(), dir = backupFolder_(), weekly = 'Behaviour app data, week of ';
  const copy = DriveApp.getFileById(p.getProperty('SHEET_ID')).makeCopy(name || weekly + todayISO_(), dir);
  if (!name) {
    const all = [], it = dir.getFiles(); while (it.hasNext()) { const f = it.next(); if (f.getName().indexOf(weekly) === 0) all.push(f); }
    all.sort((a, b) => b.getDateCreated() - a.getDateCreated()).slice(BACKUPS_KEPT).forEach(f => f.setTrashed(true));
    p.setProperty('LAST_BACKUP', JSON.stringify({ at: prettyWhen_(new Date()), date: todayISO_() }));
  }
  return copy.getName();
}
function backupIfDue_() {
  const last = JSON.parse(props_().getProperty('LAST_BACKUP') || '{}');
  if (!last.date || addDays_(last.date, BACKUP_EVERY_DAYS) <= todayISO_()) backup_();
}
function backupNow() { requireAdmin_(); try { return { ok: true, msg: 'Saved: ' + backup_(), status: importStatus_() }; } catch (e) { return { ok: false, msg: e.message, status: importStatus_() }; } }

/** A second person who can open the data and backups if the owner is away: they become an editor of both. */
function setSecondOwner(staffId) {
  requireAdmin_();
  const s = staffAll_().find(x => x.staff_id === staffId);
  if (!s || !isStaffEmail_(s.email)) return { ok: false, msg: 'They need a school email in Settings → Staff first.', status: importStatus_() };
  try {
    DriveApp.getFileById(props_().getProperty('SHEET_ID')).addEditor(s.email); backupFolder_().addEditor(s.email); folder_().addEditor(s.email);
    props_().setProperty('SECOND_OWNER', staffId);
    return { ok: true, msg: s.email + ' can now open the data sheet, the backups and the import folder.', status: importStatus_() };
  } catch (e) { return { ok: false, msg: e.message, status: importStatus_() }; }
}

/** September: a full copy of last year is saved first, then the codes, lesson counts and everyone's roles are cleared.
    Records move to the Archive tab, so each student's vault keeps its history. Settings stay. */
function startNewYear() {
  requireAdmin_();
  try {
    const name = withLock_(() => {
      const y = Number(todayISO_().slice(0, 4)), copy = backup_('Behaviour app data, end of ' + (y - 1) + ' to ' + y + ' (saved ' + todayISO_() + ')');
      const codes = readObjs_('Codes').filter(r => INCIDENT_CODES.includes(r.code)), slot = {};
      readObjs_('Timetable').forEach(r => slot[r.class_id + '|' + r.day + '|' + r.period] = 1);
      appendRows_('Incidents', INCIDENT_HEAD, mergeDoubles_(codes, slot).map(r => INCIDENT_HEAD.map(h => r[h])));
      tidyStore_(true);
      const sh = tab_('Store', STORE_HEAD), rows = readTab_('Store').rows.filter(r => !['profiles', 'roleOk'].includes(r[0]) && !(r[0] === 'settings' && r[1] === 'yearDone'));
      replaceRows_(sh, 2, rows, 5);
      writeTab_('Codes', CODES_HEAD, []); writeTab_('Lessons', LESSON_HEAD, []); writeTab_('WeeklyCounts', WEEKLY_HEAD, []);
      props_().deleteProperty('LAST_CODES_DAY'); CacheService.getScriptCache().removeAll(['settings', 'recent', 'lastWrite']); dropScopes_();
      buildPayload_(); return copy;
    });
    return { ok: true, msg: 'Started. Last year is saved as “' + name + '” in the backups folder. Reload the page.', status: importStatus_() };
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
    backup: JSON.parse(p.getProperty('LAST_BACKUP') || '{}').at || '', second: p.getProperty('SECOND_OWNER') || '',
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

