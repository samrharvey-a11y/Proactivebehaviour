/* The dummy school played as a live one: files as the live flow sends them, night by night, and the page as each person gets it.
   Used by appscript_year_test.js and live_pages_test.js. */
const fs = require('fs'), path = require('path');
const { RealDate, env, toCsv, readDD, importFolder, store, cache, books, drive, A, boot } = require('./appscript_harness.js');
require('child_process').execFileSync('python3', [path.join(__dirname, 'make_synergy_fixtures.py'), '/tmp/pbm-fixtures'], { stdio: 'ignore' });
const EM = JSON.parse(fs.readFileSync('/tmp/pbm-fixtures/emails.json', 'utf8')), OWNER = 'owner@example.org';
const quiet = f => f(); env.quiet = true;

/* ---------- the year: the dummy 6 weeks, then the last fortnight repeated from January on ---------- */
const code_ = {}; readDD('classes.csv').forEach(c => code_[c.class_id] = c.class_code);
const sid = s => s.replace(/^S/, ''), addD = (iso, n) => { const d = new RealDate(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mon = iso => addD(iso, -((new RealDate(iso + 'T12:00:00Z').getUTCDay() + 6) % 7));
const RAW = readDD('lesson_codes_raw.csv'), LS = readDD('lesson_summary.csv'), STUD = readDD('students.csv'), FO = {}; readDD('forms.csv').forEach(f => FO[f.form] = f.tutor_id);
const byCW = {}; LS.forEach(l => { if (l.double_part !== '2') { const k = mon(l.date) + l.class_id; (byCW[k] = byCW[k] || []).push(l); } });
const early = []; readDD('weekly_code_counts.csv').forEach((r, k) => { const ls = byCW[r.week_start + r.class_id] || []; for (let i = 0; i < +r.count && ls.length; i++) { const l = ls[(k + i) % ls.length]; early.push({ date: l.date, period: l.period, class_id: r.class_id, student_id: r.student_id, code: r.code }); } });
const later = rows => [28, 42, 56].flatMap(n => rows.filter(r => r.date >= '2026-12-07').map(r => Object.assign({}, r, { date: addD(r.date, n) }))).filter(r => r.date !== '2027-01-04');
const CODES = early.filter(r => r.date < '2026-11-30').concat(RAW, later(RAW)), LESSONS = LS.concat(later(LS));
function flow(day, hm, opts = {}) {
  const stamp = day + '-' + (hm || '2130'), since = addD(day, -20), inW = r => r.date >= since && r.date <= day, T = (h, rows) => [h.map(x => '[' + x + ']')].concat(rows);
  const f = {
    codes: T(['id', 'date', 'period', 'class', 'lesson code'], CODES.filter(inW).filter(r => r.code !== '4').map(r => [sid(r.student_id), r.date + 'T00:00:00', r.period[1], code_[r.class_id], r.code]).concat(opts.codes || [])),
    lessons: T(['date', 'period', 'class', 'students', 'n6', 'n5', 'n4', 'n3', 'n2', 'n1', 'n0', 'nL', 'nN'], LESSONS.filter(inW).map(r => [r.date + 'T00:00:00', r.period[1], code_[r.class_id], r.students, r.n6, r.n5, r.n4, r.n3, r.n2, r.n1, r.n0, r.nL, r.nN])),
    students: T(['id', 'adno', 'first name', 'last name', 'year', 'tutor group', 'sen', 'pp'], STUD.map(r => [sid(r.student_id), 'A' + sid(r.student_id), r.first_name, r.last_name, r.year, r.year + FO[r.form], r.sen === 'True' ? 'Y' : '', r.pupil_premium === 'True' ? 'Y' : '']))
  };
  if (opts.lists) f.classlists = T(['id', 'class'], opts.lists);
  if (opts.half) f.codes = f.codes.filter((r, i) => i === 0 || i % 5 < 2);
  if (opts.old) f.codes = f.codes.filter((r, i) => i === 0 || r[1] < opts.old), f.lessons = f.lessons.filter((r, i) => i === 0 || r[0] < opts.old);
  Object.entries(f).forEach(([k, rows]) => importFolder.createFile('behaviour-' + k + '-' + stamp + '.csv', toCsv(rows)));
  importFolder.createFile('behaviour-manifest-' + stamp + '.csv', toCsv([['file', 'rows']].concat(Object.entries(f).map(([k, r]) => [k, r.length - 1]))));
}
const at = s => { env.NOW = new RealDate(s); }, owner = () => { env.ACTIVE = OWNER; };
const night = (day, opts) => quiet(() => { owner(); at(day + 'T22:00:00Z'); flow(day, '2130', opts); A.nightlyImport(); }), morning = day => quiet(() => { owner(); at(day + 'T06:00:00Z'); A.rebuildPayload(); });
const page = (id, when) => { at(when); env.ACTIVE = EM[id]; const h = quiet(() => A.doGet().getContent()); owner(); return h; };
const isWeekend = d => [0, 6].includes(new RealDate(d + 'T12:00:00Z').getUTCDay());
/* set up, first import on Fri 27 Nov, roles given out, then a night's import each school day up to `to` */
function start(to) {
  ['whole school TT.xlsx', 'SS TT.xlsx', 'staff list.xlsx', 'Staff emails.txt'].forEach(n => importFolder.createFile(n, fs.readFileSync('/tmp/pbm-fixtures/' + n)));
  A.SETUP.folder = 'https://drive.google.com/drive/folders/' + importFolder.id; A.SETUP.adminEmails = EM.T057;
  quiet(() => { at('2026-11-27T22:00:00Z'); A.setup(); flow('2026-11-27'); A.runFirstImport(); });
  env.ACTIVE = EM.T057;
  const P = o => JSON.stringify(Object.assign({ teacher: true, tutor: false, forms: [], hod: false, dept: '' }, o));
  A.saveOps([['settings', 'llYear', JSON.stringify({ 7: 'T003', 8: 'T004', 9: 'T031', 10: 'T005', 11: 'T006' })], ['settings', 'slt', '["T057"]'], ['settings', 'admins', '["T057"]'], ['profiles', 'T057', P()], ['profiles', 'T031', P()],
    ['profiles', 'T080', P({ hod: true, dept: 'Maths' })], ['roleOk', 'T080', '{"dept":"Maths","forms":[]}'], ['profiles', 'T012', P({ tutor: true, forms: ['8T012'] })], ['profiles', 'T044', P()]]);
  for (let d = '2026-11-30'; d <= to; d = addD(d, 1)) if (!isWeekend(d)) night(d);
}
module.exports = { fs, path, RealDate, env, store, cache, books, drive, A, boot, importFolder, readDD, sid, addD, code_, STUD, EM, OWNER, CODES, LESSONS, flow, at, owner, night, morning, page, quiet, start };
