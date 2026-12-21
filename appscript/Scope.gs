/* ---------- Who sees what ----------
   Each person's page gets only the students their roles cover, and only the shared records
   about those students or addressed to them. SLT and admins get everything.
     Teacher: students in the classes they teach.      Tutor: students in their forms.
     Learning Leader: their year.                      Head of department / TLR: students in the department's classes.
     Leaders also get classes with an open drop-in request they could pick up.
   Every student's name, year and form is still sent when a visible record mentions them
   (for example a follow-up someone sent you), but never their codes, SEN or PP.
   Class-level lesson counts (no pupil names) go to leaders for school-wide comparisons;
   teachers and tutors only get counts for classes their own students are in. */

const REC_COLLS = ['actions', 'delegations', 'dropins', 'shortlist', 'convos', 'concerns', 'comments', 'plan', 'slsnap'];
const STAFF_FIELDS = ['staff', 'from', 'to', 'from_staff_id', 'to_staff_id', 'tutor_id', 'owner', 'by', 'with', 'learning_leader_id'];
const idNum_ = v => Number(String(v).replace(/\D/g, '')) || 0;

function scopeFor_(me, isAdmin, data, settings, store) {
  if (isAdmin || (settings.slt || []).includes(me)) return { all: true, me: me, contacts: true };
  const profRow = store.find(r => r[0] === 'profiles' && r[1] === me);
  let prof = null; try { prof = profRow ? JSON.parse(profRow[2]) : null; } catch (e) {}
  const sub = settings.subjectDept || {}, names = settings.subjectNames || {}, deptOf = c => sub[c[2]] || (c[3] === c[2] ? (names[c[2]] || c[2]) : c[3]);
  const llYears = Object.keys(settings.llYear || {}).filter(y => settings.llYear[y] === me).map(Number);
  const depts = Object.keys(settings.hodDept || {}).filter(d => settings.hodDept[d] === me);
  if (prof && prof.hod && prof.dept && !depts.includes(prof.dept)) depts.push(prof.dept);
  const forms = prof ? (prof.tutor ? prof.forms || [] : []) : data.forms.filter(f => f.tutor_id === me).map(f => f.form);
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
  data.students.forEach(s => { if (forms.includes(s[4]) || llYears.includes(s[3])) students[s[0]] = 1; });
  return { all: false, me: me, leader: leader, contacts: llYears.length > 0, students: students, classes: classes };
}

/** May this person see this Store row? (Personal rows are handled by personal_.) */
function visible_(r, scope) {
  if (scope.all || !REC_COLLS.includes(r[0])) return true;
  let o; try { o = JSON.parse(r[2]); } catch (e) { return false; }
  if (!o || typeof o !== 'object') return true;
  if (r[0] === 'plan') return !o.owner || o.owner === scope.me;
  if (STAFF_FIELDS.some(f => o[f] === scope.me)) return true;
  if (r[0] === 'dropins' && scope.leader && (o.pool === '1' || !o.to_staff_id)) return true;
  const studs = studentsIn_(o);
  if (studs.length) return studs.some(s => scope.students[s]);
  const cls = [o.cls, o.class_id].filter(Boolean);
  if (cls.length) return cls.some(c => scope.classes[idNum_(c)]);
  return true;
}
function studentsIn_(o) {
  return [o.student, o.student_id].concat(String(o.students || '').split(';')).filter(Boolean).map(idNum_).filter(Boolean);
}

/** The page data cut down to the scope. */
function trimData_(data, scope, rows) {
  if (scope.all) return data;
  const S = scope.students, named = Object.assign({}, S);
  rows.forEach(r => { if (!REC_COLLS.includes(r[0])) return; try { studentsIn_(JSON.parse(r[2])).forEach(s => named[s] = 1); } catch (e) {} });
  const members = {};
  Object.keys(data.members).forEach(c => { const m = data.members[c].filter(s => S[s]); if (m.length) members[c] = m; });
  return Object.assign({}, data, {
    students: data.students.filter(s => named[s[0]]).map(s => S[s[0]] ? s : [s[0], s[1], s[2], s[3], s[4], 0, 0]),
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
  if (hit) { const o = JSON.parse(hit); if (o.all) return o; o.students = toSet_(o.s); o.classes = toSet_(o.c); return o; }
  const sc = scopeFor_(u.id, u.admin, JSON.parse(payloadForToday_()), readSettings_(), readStoreRows_());
  const flat = sc.all ? sc : { all: false, me: sc.me, leader: sc.leader, contacts: sc.contacts, s: Object.keys(sc.students).map(Number), c: Object.keys(sc.classes).map(Number) };
  try { c.put(key, JSON.stringify(flat), 600); } catch (e) {}
  return sc;
}
function toSet_(a) { const o = {}; (a || []).forEach(x => o[x] = 1); return o; }
/** Roles or Settings changed: everyone's scope is worked out again on their next check. */
function dropScopes_() { const c = CacheService.getScriptCache(); c.put('scopeVer', String(Date.now()), 21600); }
