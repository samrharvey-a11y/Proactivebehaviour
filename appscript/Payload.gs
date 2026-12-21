/* ---------- Turning the Sheet into the page's data ----------
   The page expects exactly the shape tools/build_data.py makes for the GitHub Pages mock-up
   (window.PBM_DATA), so none of the views change. It is built once after each import and
   again first thing each morning, and saved as a private JSON file in Drive. */

function payloadForToday_() {
  const p = props_();
  if (!p.getProperty('PAYLOAD_FILE')) return null;
  if (p.getProperty('PAYLOAD_FOR') !== todayISO_()) {
    const lock = LockService.getScriptLock();
    if (lock.tryLock(1000)) { try { if (props_().getProperty('PAYLOAD_FOR') !== todayISO_()) return buildPayload_(); } finally { lock.releaseLock(); } }
  }
  return cachedPayload_() || DriveApp.getFileById(p.getProperty('PAYLOAD_FILE')).getBlob().getDataAsString('UTF-8');
}

/* The page data also lives in the cache in 90 KB pieces, so a page load doesn't wait for Drive. */
function cachePayload_(json) {
  const c = CacheService.getScriptCache(), n = Math.ceil(json.length / 90000), o = {}, ver = String(Date.now());
  for (let i = 0; i < n; i++) o['pl:' + ver + ':' + i] = json.slice(i * 90000, (i + 1) * 90000);
  try { c.putAll(o, 21600); c.put('pl', ver + ':' + n, 21600); } catch (e) { console.warn('payload not cached: ' + e.message); }
}
function cachedPayload_() {
  const c = CacheService.getScriptCache(), head = c.get('pl'); if (!head) return null;
  const [ver, n] = head.split(':'), keys = [];
  for (let i = 0; i < Number(n); i++) keys.push('pl:' + ver + ':' + i);
  const got = c.getAll(keys); if (keys.some(k => got[k] == null)) return null;
  return keys.map(k => got[k]).join('');
}

/** Morning timer: the "current week" moves on even when nothing was imported. */
function rebuildPayload() { withLock_(() => buildPayload_()); }

/** The 6 school weeks the app looks at (Mondays), ending with this week or the last week with school in it. */
function pickWeeks_(today, hols) {
  const out = []; let m = mondayOf_(today), guard = 0;
  while (out.length < 6 && guard++ < 60) {
    let school = false;
    for (let i = 0; i < 5; i++) { const d = addDays_(m, i); if (isSchoolDay_(d, hols) && d <= today) school = true; }
    if (school) out.unshift(m);
    m = addDays_(m, -7);
  }
  return out;
}
function nextSchoolWeek_(monday, hols) {
  let m = addDays_(monday, 7);
  for (let g = 0; g < 20; g++, m = addDays_(m, 7)) for (let i = 0; i < 5; i++) if (isSchoolDay_(addDays_(m, i), hols)) return m;
  return addDays_(monday, 7);
}

function idMap_() {
  const t = readTab_('IdMap'), map = { c: {}, s: {} }, max = { c: 0, s: 900000 }, add = [];
  t.rows.forEach(r => { map[r[0]][r[1]] = Number(r[2]); max[r[0]] = Math.max(max[r[0]], Number(r[2])); });
  return {
    get(kind, real) {
      real = String(real).trim(); if (!real) return null;
      if (kind === 's' && /^\d{1,9}$/.test(real) && Number(real) < 900000) return Number(real);   // Synergy IDs are numbers: use them as they are
      if (map[kind][real] == null) { map[kind][real] = ++max[kind]; add.push([kind, real, map[kind][real]]); }
      return map[kind][real];
    },
    save() { appendRows_('IdMap', ['kind', 'real_id', 'n'], add); }
  };
}

/** Same rule as the page: a double is P2+P3 or P4+P5 of the same class on the same day.
    Rows in the second half move to the first period; the more serious code is kept. */
function mergeDoubles_(rows, slotSet) {
  const seen = {}, out = [];
  rows.forEach(r => {
    let p = r.period; const day = DAYS[dow_(r.date) - 1];
    const pr = DOUBLE_PAIRS.find(x => x[1] === p);
    if (pr && slotSet[r.class_id + '|' + day + '|' + pr[0]] && slotSet[r.class_id + '|' + day + '|' + pr[1]]) p = pr[0];
    const att = r.code === 'L' || r.code === 'N';
    const k = r.date + '|' + p + '|' + r.class_id + '|' + r.student_id + (att ? '|' + r.code : '');
    const prev = seen[k];
    if (!prev) { const x = Object.assign({}, r, { period: p }); seen[k] = x; out.push(x); return; }
    if (!att && Number(r.code) < Number(prev.code)) prev.code = r.code;
  });
  return out;
}

function buildPayload_() {
  const t0 = Date.now(), settings = readSettings_(), hols = holidays_(), today = todayISO_();
  const weeks = pickWeeks_(today, hols), days = [];
  weeks.forEach(m => { for (let i = 0; i < 5; i++) days.push(addDays_(m, i)); });
  const dayIdx = {}; days.forEach((d, i) => dayIdx[d] = i);
  const ids = idMap_();

  // reference tables
  const S = readObjs_('Students'), C = readObjs_('Classes'), ST = readObjs_('Staff'), TT = readObjs_('Timetable'), CS = readObjs_('ClassStudents'), F = readObjs_('Forms');
  const sNum = {}; S.forEach(r => sNum[r.student_id] = ids.get('s', r.student_id));
  const cNum = {}; C.forEach(r => cNum[r.class_id] = ids.get('c', r.class_id));
  const staffIds = new Set(ST.map(r => r.staff_id));

  const timetable = [], slotSet = {}, teaches = {}, rooms = {}, subjOf = {};
  TT.forEach(r => {
    const c = cNum[r.class_id]; if (c == null || !PERIODS.includes(r.period)) return;
    timetable.push([c, r.day, r.period, r.staff_id, r.room]); slotSet[r.class_id + '|' + r.day + '|' + r.period] = 1;
    teaches[r.staff_id] = 1; if (r.room) (rooms[r.staff_id] = rooms[r.staff_id] || {})[r.room] = ((rooms[r.staff_id] || {})[r.room] || 0) + 1;
  });
  const classes = C.map(r => {
    const teacher = r.teacher_id || (TT.find(x => x.class_id === r.class_id) || {}).staff_id || '';
    if (teacher) { teaches[teacher] = 1; (subjOf[teacher] = subjOf[teacher] || {})[r.subject] = ((subjOf[teacher] || {})[r.subject] || 0) + 1; }
    return [cNum[r.class_id], r.class_id, r.subject, r.department || r.subject, yearNum_(r.year), teacher, r.room];
  });
  const members = {};
  CS.forEach(r => { const c = cNum[r.class_id], s = sNum[r.student_id]; if (c != null && s != null) (members[c] = members[c] || []).push(s); });
  const forms = F.filter(r => r.form).map(r => ({ form: r.form, year: String(yearNum_(r.year) || yearNum_(r.form.match(/^\d+/) || '') || ''), tutor_id: r.tutor_id, room: r.room,
    students: String(S.filter(s => s.form === r.form).length) }));
  const tutorOf = {}; forms.forEach(f => (tutorOf[f.tutor_id] = tutorOf[f.tutor_id] || []).push(f.form));
  const top = o => Object.keys(o || {}).sort((a, b) => o[b] - o[a])[0] || '';
  const staff = ST.map(r => {
    const roles = [teaches[r.staff_id] && 'Teacher', tutorOf[r.staff_id] && 'Tutor'].filter(Boolean);
    if (!roles.length) roles.push('Teacher');
    const name = (r.title ? r.title + ' ' : (r.first_name ? r.first_name + ' ' : '')) + r.last_name;
    return [r.staff_id, name, r.first_name || '', r.last_name || '', r.department || '', top(subjOf[r.staff_id]) || r.department || '',
      roles.join(';'), '', '', top(rooms[r.staff_id]), (tutorOf[r.staff_id] || [])[0] || ''];
  });
  const students = S.map(r => [sNum[r.student_id], r.first_name, r.last_name, yearNum_(r.year), r.form, yes_(r.sen) ? 1 : 0, yes_(r.pupil_premium) ? 1 : 0]);

  // lessons over the 6 weeks (kept all year in the Lessons tab)
  const lessons = [], teacherOf = {}; classes.forEach(x => teacherOf[x[0]] = x[5]);
  readObjs_('Lessons').forEach(r => {
    const d = dayIdx[r.date], p = PERIODS.indexOf(r.period), c = cNum[r.class_id];
    if (d == null || p < 0 || c == null) return;
    const n = ['n6', 'n5', 'n4', 'n3', 'n2', 'n1', 'n0'].map(k => Number(r[k]) || 0);
    const on = Number(r.students) || 0;   // every student on the register stayed on 4 (an L or N breaks it)
    const all4 = n[2] > 0 && (on ? n[2] === on : n[0] + n[1] + n[3] + n[4] + n[5] + n[6] === 0) ? 1 : 0;
    const teacher = r.staff_id || teacherOf[c] || '';
    lessons.push([d, p, c, teacher].concat(n, [all4, Number(r.nL) || 0, Number(r.nN) || 0]));
  });

  // codes: last 3 weeks as raw rows; older weeks as weekly counts (frozen, or counted here if not frozen yet)
  const W = readObjs_('WeeklyCounts'), frozen = {}; W.forEach(r => frozen[r.week_start] = 1);
  const raw = [], att = [], weekly = [], attWeekly = [], older = [];
  readObjs_('Codes').forEach(r => {
    const d = dayIdx[r.date], s = sNum[r.student_id], c = cNum[r.class_id];
    if (d == null || s == null || c == null || frozen[weeks[Math.floor(d / 5)]]) return;
    const p = PERIODS.indexOf(r.period); if (p < 0) return;
    if (Math.floor(d / 5) < 3) { older.push(r); return; }
    if (r.code === 'L' || r.code === 'N') att.push([d, p, c, s, r.code]);
    else if (/^[0-6]$/.test(r.code) && r.code !== '4') raw.push([d, p, c, s, Number(r.code)]);
  });
  const addWeekly = (w, s, c, code, n) => { if (code === 'L' || code === 'N') attWeekly.push([w, s, c, code, n]); else if (/^[0-6]$/.test(code) && code !== '4') weekly.push([w, s, c, Number(code), n]); };
  const cnt = {};
  mergeDoubles_(older, slotSet).forEach(r => { const k = weeks.indexOf(mondayOf_(r.date)) + '|' + r.student_id + '|' + r.class_id + '|' + r.code; cnt[k] = (cnt[k] || 0) + 1; });
  Object.keys(cnt).forEach(k => { const [w, s, c, code] = k.split('|'); addWeekly(Number(w), sNum[s], cNum[c], code, cnt[k]); });
  W.forEach(r => { const w = weeks.indexOf(r.week_start), s = sNum[r.student_id], c = cNum[r.class_id]; if (w >= 0 && s != null && c != null) addWeekly(w, s, c, normCode_(r.code), Number(r.count) || 0); });

  ids.save();
  const nw = nextSchoolWeek_(weeks[5], hols);
  const data = {
    meta: {
      now: today + 'T' + nowHM_(), days: days, periods: META.periods, codes: META.codes, actionTypes: META.actionTypes,
      departments: [...new Set(classes.map(c => c[3]))].sort(), years: [...new Set(students.map(s => s[3]).filter(Boolean))].sort((a, b) => a - b),
      shortlistRule: META.shortlistRule, nextTerm: nw, builtFor: today
    },
    staff: staff, students: students, classes: classes, members: members, timetable: timetable,
    lessons: lessons, raw: raw, weekly: weekly, att: att, attWeekly: attWeekly, contactFields: [], contacts: [],
    actions: [], delegations: [], dropins: [], forms: forms,
    // a placeholder row tells the page which week's tutor lists are waiting for approval (it never shows)
    shortlist: [{ shortlist_id: 'SEED-' + nw, for_week: nw, student_id: '', year: '', form: '', tutor_id: '', reason: 'seed', status: 'pending' }],
    conversations: []
  };
  const json = JSON.stringify(data);
  savePayload_(json);
  props_().setProperty('PAYLOAD_FOR', today);
  console.log('Payload built in ' + (Date.now() - t0) + ' ms, ' + Math.round(json.length / 1024) + ' KB, unknown staff in timetable: ' +
    [...new Set(TT.map(r => r.staff_id))].filter(x => x && !staffIds.has(x)).length);
  return json;
}

function savePayload_(json) {
  cachePayload_(json); dropScopes_();
  const p = props_(), id = p.getProperty('PAYLOAD_FILE');
  if (id) { try { DriveApp.getFileById(id).setContent(json); return; } catch (e) {} }
  const parent = DriveApp.getFileById(p.getProperty('SHEET_ID')).getParents();
  const f = (parent.hasNext() ? parent.next() : DriveApp.getRootFolder()).createFile('Behaviour app data (private).json', json, MimeType.PLAIN_TEXT);
  p.setProperty('PAYLOAD_FILE', f.getId());
}
