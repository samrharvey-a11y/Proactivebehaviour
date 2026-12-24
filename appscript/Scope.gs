/* ---------- Who sees what ----------
   Each person's page gets only the students their roles cover, and only the shared records
   about those students or addressed to them. SLT and admins get everything.
     Teacher: students in the classes they teach.      Tutor: students in their forms.
     Learning Leader: their year.                      Head of department / TLR: students in the department's classes.
     Leaders also get classes with an open drop-in request they could pick up.
   Tutors, Learning Leaders and heads of department also read the notes about those students (scope.vault). A class
   teacher sees that something was done, but not what was written, unless they wrote it or it was sent to them.
   Everyone gets a directory of student names, years and forms, so anyone can log something they saw on a corridor,
   but never the codes, SEN or PP of a student outside their scope.
   Class-level lesson counts (no pupil names) go to leaders for school-wide comparisons;
   teachers and tutors only get counts for classes their own students are in.
   A head of department or form tutor role that someone picked for themselves only counts once an admin has approved it
   (Settings → People), unless the timetable export or Settings already says the same. */

const REC_COLLS = ['actions', 'delegations', 'dropins', 'shortlist', 'convos', 'concerns', 'comments', 'plan', 'slsnap', 'support', 'reports'];
const STAFF_FIELDS = ['staff', 'from', 'to', 'from_staff_id', 'to_staff_id', 'tutor_id', 'owner', 'by', 'with', 'learning_leader_id'];
const idNum_ = v => Number(String(v).replace(/\D/g, '')) || 0;

function scopeFor_(me, isAdmin, data, settings, store) {
  if (isAdmin || (settings.slt || []).includes(me)) return { all: true, me: me, leader: true, contacts: true };
  const profRow = store.find(r => r[0] === 'profiles' && r[1] === me);
  let prof = null; try { prof = profRow ? JSON.parse(profRow[2]) : null; } catch (e) {}
  const sub = settings.subjectDept || {}, names = settings.subjectNames || {}, deptOf = c => sub[c[2]] || (c[3] === c[2] ? (names[c[2]] || c[2]) : c[3]);
  const okRow = store.find(r => r[0] === 'roleOk' && r[1] === me); let okd = {}; try { okd = okRow ? JSON.parse(okRow[2]) : {}; } catch (e) {}
  const llYears = Object.keys(settings.llYear || {}).filter(y => settings.llYear[y] === me).map(Number);
  const depts = Object.keys(settings.hodDept || {}).filter(d => settings.hodDept[d] === me);
  if (prof && prof.hod && prof.dept && !depts.includes(prof.dept) && okd.dept === prof.dept) depts.push(prof.dept);
  const given = data.forms.filter(f => f.tutor_id === me).map(f => f.form);
  const forms = prof ? (prof.tutor ? (prof.forms || []).filter(f => given.includes(f) || (okd.forms || []).includes(f)) : []) : given;
  const leader = llYears.length > 0 || depts.length > 0;

  const classes = {};
  data.classes.forEach(c => { if (c[5] === me || llYears.includes(c[4]) || depts.includes(deptOf(c))) classes[c[0]] = 1; });
  data.timetable.forEach(t => { if (t[3] === me) classes[t[0]] = 1; });
  if (leader) {
    const weekAgo = addDays_(todayISO_(), -7);
    store.forEach(r => { if (r[0] !== 'dropins') return; try { const o = JSON.parse(r[2]);
      if ((o.date || o.requested || '') >= weekAgo && (o.to_staff_id === me || o.pool === '1' || !o.to_staff_id)) classes[idNum_(o.class_id)] = 1; } catch (e) {} });
  }
  const students = {};
  Object.keys(data.members).forEach(c => { if (classes[c]) data.members[c].forEach(s => students[s] = 1); });
  const vault = {}, deptClasses = {};
  data.classes.forEach(c => { if (depts.includes(deptOf(c))) deptClasses[c[0]] = 1; });
  Object.keys(data.members).forEach(c => { if (deptClasses[c]) data.members[c].forEach(s => vault[s] = 1); });
  const own = {};   // their form or year: also the notes marked confidential for a Learning Leader
  data.students.forEach(s => { if (forms.includes(s[4]) || llYears.includes(s[3])) students[s[0]] = vault[s[0]] = 1; if (llYears.includes(s[3])) own[s[0]] = 1; });
  return { all: false, me: me, leader: leader, contacts: llYears.length > 0, students: students, classes: classes, vault: vault, own: own };
}

/** Requests, concerns and actions by id, so a status or reply can follow the record it is about: {id: [coll, record]}. */
function parentMap_(rows) {
  const out = {};
  rows.forEach(r => { if (PARENT_COLLS.includes(r[0]) && r[2] !== '') try { out[r[1]] = [r[0], JSON.parse(r[2])]; } catch (e) {} });
  return out;
}

/** How much of a record this person may see: 2 all of it, 1 that it exists but not the notes, 0 nothing. */
function level_(coll, o, scope) {
  if (coll === 'plan') return !o.owner || o.owner === scope.me ? 2 : 0;
  if (coll === 'support') return o.by === scope.me || scope.all ? 2 : scope.leader ? 1 : 0;
  if (coll === 'comments' && o.conf) return scope.all || o.staff === scope.me || studentsIn_(o).some(s => scope.own[s]) ? 2 : 0;
  if (scope.all || STAFF_FIELDS.some(f => o[f] === scope.me)) return 2;
  if (coll === 'dropins' && scope.leader && (o.pool === '1' || !o.to_staff_id)) return 2;
  const studs = studentsIn_(o);
  if (studs.length) {
    if (studs.some(s => scope.vault[s])) return 2;
    if (!studs.some(s => scope.students[s])) return 0;
    if (coll === 'comments' || coll === 'dropins') return 0;
    if (coll === 'actions') return o.fu || / follow-up$/.test(o.action || '') ? 1 : 2;
    return coll === 'reports' || coll === 'shortlist' || coll === 'slsnap' ? 2 : 1;
  }
  const cls = [o.cls, o.class_id].filter(Boolean);
  if (cls.length) return cls.some(c => scope.classes[idNum_(c)]) ? 2 : 0;
  return coll === 'delegations' ? (scope.leader ? 1 : 0) : 2;
}
const NOTE_FIELDS = ['note', 'outcome', 'topic', 'text'];

/** The Store row as this person may see it, or null. (Personal rows are handled by personal_.) */
function view_(r, scope, parents) {
  if (CHILD_COLLS.includes(r[0]) && parents[r[1]]) {
    const lv = level_(parents[r[1]][0], parents[r[1]][1], scope);
    if (lv === 2) return r; if (lv === 0 || r[0] === 'outcome') return null;
    return r[0] === 'done' ? [r[0], r[1], noNotes_(r[2])] : r;
  }
  if ((r[0] === 'outcome' || r[0] === 'done') && !scope.all) return null;   // notes on a record that has gone
  if (!REC_COLLS.includes(r[0])) return r;
  let o; try { o = JSON.parse(r[2]); } catch (e) { return null; }
  if (!o || typeof o !== 'object') return r;
  const lv = level_(r[0], o, scope);
  return lv === 2 ? r : lv === 1 ? [r[0], r[1], noNotes_(r[2])] : null;
}
function noNotes_(json) { try { const o = JSON.parse(json); NOTE_FIELDS.forEach(f => { if (o[f]) o[f] = ''; }); return JSON.stringify(o); } catch (e) { return json; } }

function studentsIn_(o) {
  return [o.student, o.student_id].concat(String(o.students || '').split(';')).filter(Boolean).map(idNum_).filter(Boolean);
}

/** The page data cut down to the scope. */
function trimData_(data, scope) {
  if (scope.all) return data;
  const S = scope.students;
  const members = {};
  Object.keys(data.members).forEach(c => { const m = data.members[c].filter(s => S[s]); if (m.length) members[c] = m; });
  return Object.assign({}, data, {
    students: data.students.filter(s => S[s[0]]),
    dir: data.students.filter(s => !S[s[0]]).map(s => s.slice(0, 5)),
    members: members,
    lessons: scope.leader ? data.lessons : data.lessons.filter(l => scope.classes[l[2]] || members[l[2]]),
    raw: data.raw.filter(x => S[x[3]]), att: data.att.filter(x => S[x[3]]),
    weekly: data.weekly.filter(x => S[x[1]]), attWeekly: data.attWeekly.filter(x => S[x[1]])
  });
}

/** Scope for the minute-by-minute check, kept in the cache so it isn't rebuilt every time. */
function cachedScope_(u) {
  const c = CacheService.getScriptCache(), key = 'scope:' + u.id + ':' + (c.get('scopeVer') || '0') + ':' + (props_().getProperty('PAYLOAD_FOR') || '');
  const hit = c.get(key);
  if (hit) { const o = JSON.parse(hit); if (o.all) return o; o.students = toSet_(o.s); o.classes = toSet_(o.c); o.vault = toSet_(o.v); o.own = toSet_(o.o); return o; }
  const sc = scopeFor_(u.id, u.admin, JSON.parse(payloadForToday_()), readSettings_(), readStoreRows_());
  const flat = sc.all ? sc : { all: false, me: sc.me, leader: sc.leader, contacts: sc.contacts, s: Object.keys(sc.students).map(Number), c: Object.keys(sc.classes).map(Number), v: Object.keys(sc.vault).map(Number), o: Object.keys(sc.own).map(Number) };
  try { c.put(key, JSON.stringify(flat), 600); } catch (e) {}
  return sc;
}
function toSet_(a) { const o = {}; (a || []).forEach(x => o[x] = 1); return o; }
/** Roles or Settings changed: everyone's scope is worked out again on their next check. */
function dropScopes_() { const c = CacheService.getScriptCache(); c.put('scopeVer', String(Date.now()), 21600); }
