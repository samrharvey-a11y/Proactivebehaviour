/* Runs the Apps Script code (appscript/*.gs) in Node against the dummy data, with small
   stand-ins for Google's services, then writes the page it would serve to /tmp/live.html.
   Usage: node tools/appscript_test.js            (needs only Node; no Google account)
   It plays two nights: Thu 17 Dec (first import + history), then Fri 18 Dec. */
const fs = require('fs'), path = require('path'), vm = require('vm');
const { ROOT, DD, FakeDate, env, toCsv, readDD, importFolder, store, G, A, boot } = require('./appscript_harness.js');

/* ---------- Power BI style files from the dummy data ---------- */
const schoolDays = JSON.parse(fs.readFileSync(path.join(DD, 'meta.json'))).school_days;
const classes = readDD('classes.csv'), code_ = {}; classes.forEach(c => code_[c.class_id] = c.class_code);
const sid = s => s.replace(/^S/, '');
const STAFF = readDD('staff.csv');
require('child_process').execFileSync('python3', [path.join(ROOT, 'tools', 'make_synergy_fixtures.py'), '/tmp/pbm-fixtures'].concat(process.argv.includes('--with-id') ? ['--with-id'] : []), { stdio: 'ignore' });
const EM = JSON.parse(fs.readFileSync('/tmp/pbm-fixtures/emails.json', 'utf8'));
const emailOf = id => EM[id];
function flowRun(stamp, lastDay, opts = {}) {
  const end = schoolDays.indexOf(lastDay), win = schoolDays.slice(Math.max(0, end - 14) + (opts.skip || 0), end + 1);
  const T = (t, h, rows) => [h.map(x => t + '[' + x + ']')].concat(rows);
  const STU = {}; readDD('students.csv').forEach(r => STU[r.student_id] = r);
  const FORMS = {}; readDD('forms.csv').forEach(f => FORMS[f.form] = f.tutor_id);
  const reg = r => r.year + FORMS[r.form], CL = {}; classes.forEach(c => CL[c.class_id] = c);
  const files = {
    codes: T('Attendance', ['id', 'last name', 'first name', 'year', 'tutor group', 'date', 'period', 'class', 'lesson code', 'subject'],
      readDD('lesson_codes_raw.csv').filter(r => win.includes(r.date)).map(r => { const st = STU[r.student_id]; return [sid(r.student_id), st.last_name, st.first_name, st.year, reg(st), r.date + 'T00:00:00', r.period, code_[r.class_id], r.code, CL[r.class_id].subject]; })),
    students: T('Students', ['id', 'adno', 'last name', 'first name', 'year', 'tutor group', 'sen', 'pp'], readDD('students.csv').map(r => [sid(r.student_id), 'A' + sid(r.student_id), r.last_name, r.first_name, 'Year ' + r.year, reg(r), r.sen === 'True' ? 'K - SEN Support' : 'N - No Special Educational Need', r.pupil_premium]))
  };
  files.students.push(['999999', 'A999999', 'Sixth', 'Former', 'Year 12', '12ABC', '', '']);   // Year 12: must be left out
  files.codes.push(['999999', 'Sixth', 'Former', '12', '12ABC', win[win.length - 1] + 'T00:00:00', 'P1', '12a/Ma1', '2', 'Maths']);
  if (opts.cut) files.codes = files.codes.slice(0, opts.cut);
  Object.entries(files).forEach(([k, rows]) => importFolder.createFile('behaviour-' + k + '-' + stamp + '.csv', '\uFEFF' + toCsv(rows)));
  const man = [['Manifest[file]', 'Manifest[rows]']].concat(Object.entries(files).map(([k, r]) => [k.replace('-', ''), r.length - 1]));
  if (opts.badManifest) man[1][1] += 5;
  importFolder.createFile('behaviour-manifest-' + stamp + '.csv', toCsv(man));
}

/* --real <dir>: check real Synergy exports parse (prints counts only, never names) */
const ri = process.argv.indexOf('--real');
if (ri > 0) {
  let staffR = null, emailR = null;
  fs.readdirSync(process.argv[ri + 1]).filter(n => /\.(xlsx|txt)$/.test(n)).forEach(n => {
    const f = path.join(process.argv[ri + 1], n);
    const rows = /\.txt$/.test(n) ? [[fs.readFileSync(f, 'utf8')]] : A.cleanRows_(A.xlsxToRows_({ buf: fs.readFileSync(f), setContentType() { return this; } })), kind = A.refKind_(rows);
    let info = '';
    if (kind === 'wholett') { const t = A.parseWholeTT_(rows); info = t.length + ' lessons, ' + new Set(t.map(x => x.class_id)).size + ' classes, ' + new Set(t.map(x => x.staff_id)).size + ' teachers, days ' + [...new Set(t.map(x => x.day))].join('') + ', periods ' + [...new Set(t.map(x => x.period))].sort().join(''); }
    if (kind === 'studenttt') { const c = A.parseStudentTT_(rows, []); info = rows.length + ' rows; class columns found; no ID column: ' + !c.byId; }
    if (kind === 'stafflist') { staffR = A.parseStaffList_(rows, n); info = staffR.length + ' staff, ' + staffR.filter(s => s.last_name && s.first_name).length + ' with initial and surname'; }
    if (kind === 'staffemails') { emailR = A.parseEmails_(rows); info = emailR.length + ' addresses'; }
    console.log(n + ': ' + (kind || 'not recognised') + (info ? ' (' + info + ')' : ''));
  });
  if (staffR && emailR) { const n = A.matchEmails_(staffR, emailR); console.log('emails matched: ' + n + ' of ' + staffR.length + ' staff'); }
  process.exit(0);
}
let fails = 0; const check = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) fails++; };

console.log('Set-up');
['whole school TT.xlsx', 'SS TT.xlsx', 'staff list.xlsx', 'Staff emails.txt'].forEach(n => importFolder.createFile(n, fs.readFileSync('/tmp/pbm-fixtures/' + n)));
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
  .concat(readDD('lesson_summary.csv').filter(r => r.date < '2026-11-30').map(r => [r.date, r.period, code_[r.class_id], r.staff_id, r.room, r.students, r.n6, r.n5, r.n4, r.n3, r.n2, r.n1, r.n0, r.nL, r.nN]))));
A.runImportHistory();
const hw = new Set(A.readTab_('WeeklyCounts').rows.map(r => r[0]));
check(hw.size === 3 && hw.has('2026-11-23'), 'three weeks of history kept (' + [...hw].join(', ') + ')');
check(A.readTab_('Lessons').rows.length === readDD('lesson_summary.csv').filter(r => r.date <= '2026-12-17').length, 'history lessons added in front of the window (' + A.readTab_('Lessons').rows.length + ')');

console.log('Fri 18 Dec, 22:00: nightly import');
env.NOW = new FakeDate('2026-12-18T22:00:00Z');
flowRun('2026-12-18-2130', '2026-12-18');
A.nightlyImport();
check(!store.LAST_IMPORT_ERROR, 'no error ' + (store.LAST_IMPORT_ERROR || ''));
check(JSON.parse(store.LAST_IMPORT).frozen.length === 0, 'history week not frozen twice');

console.log('The page, Fri 18 Dec at 11:45 (P3), as the mock-up\'s "now"');
env.NOW = new FakeDate('2026-12-18T11:45:00Z');
env.ACTIVE = emailOf('T057');
const page = A.doGet().getContent();
check(/window\.PBM_LIVE=/.test(page) && /"me":"T057"/.test(page) && /"period":"P3"/.test(page), 'page signs Ms Unsworth in as T057, Fri P3');
fs.writeFileSync('/tmp/live.html', page);
for (const [em, want] of [['r12345@rainford.org.uk', 'Staff only'], ['someone@gmail.com', 'Staff only'], ['z.nobody@rainford.org.uk', 'not set up yet'], ['', 'Staff only']]) {
  env.ACTIVE = em; const h = A.doGet().getContent();
  check(h.includes(want) && !/PBM_DATA/.test(h), (em || 'no email') + ': "' + want + '" page, no data');
}
env.ACTIVE = 'r12345@rainford.org.uk';
let refused = 0; [() => A.saveOps([['actions', 'x', '{}']]), () => A.pullChanges(0)].forEach(f => { try { f(); } catch (e) { if (/Staff only/.test(e.message)) refused++; } });
check(refused === 2, 'a student account can\'t save or read records either');

console.log('Per-role data');
env.ACTIVE = emailOf('T057');
A.saveOps([['settings', '_', JSON.stringify({ llYear: { 9: 'T031' }, slt: ['T057'] })], ['profiles', 'T080', JSON.stringify({ teacher: true, tutor: false, forms: [], hod: true, dept: 'Maths' })]]);
{ env.ACTIVE = emailOf('T080'); const b = boot(A.doGet().getContent());
  check(b.data.students.length < 200, 'T080 picks Head of Maths: gets only the students they teach until an admin approves (' + b.data.students.length + ')');
  const r0 = A.saveOps([['roleOk', 'T080', JSON.stringify({ dept: 'Maths', forms: [] })]]); check(!r0.saved && r0.back.length === 1, 'they can\'t approve themselves'); }
env.ACTIVE = emailOf('T057'); A.saveOps([['roleOk', 'T080', JSON.stringify({ dept: 'Maths', forms: [] })]]);
store.PAYLOAD_FOR = '';
const full = boot(page).data, sz = {};
for (const id of ['T012', 'T044', 'T031', 'T080']) {
  env.ACTIVE = emailOf(id); const hp = A.doGet().getContent(); fs.writeFileSync('/tmp/live-' + id + '.html', hp); const b = boot(hp); if (id === 'T031') check(b.data.students.filter(x => x[3] === 9).length === full.students.filter(x => x[3] === 9).length, 'T031 (LL Year 9) gets the whole of Year 9'); if (id === 'T080') check(Object.keys(b.data.members).length > 50, 'T080 (HoD Maths) gets the Maths classes (' + Object.keys(b.data.members).length + ' classes with students)'); sz[id] = Math.round(JSON.stringify(b.data).length / 1024);
  const studs = new Set(b.data.students.filter(x => x[5] || x[6] || b.data.raw.some(r => r[3] === x[0])).map(x => x[0]));
  const rawStu = new Set(b.data.raw.map(r => r[3]).concat(b.data.weekly.map(r => r[1])));
  const mine = new Set(Object.values(b.data.members).flat());
  check([...rawStu].every(s => mine.has(s) || b.data.students.find(x => x[0] === s)), id + ': codes only for students in scope (' + rawStu.size + ' of ' + new Set(full.raw.map(r => r[3])).size + ' students with codes; page data ' + sz[id] + ' KB vs ' + Math.round(JSON.stringify(full).length / 1024) + ' KB)');
}
env.ACTIVE = emailOf('T012'); { const b = boot(A.doGet().getContent());
  const taught = new Set(full.classes.filter(c => c[5] === 'T012').map(c => c[0]).concat(full.timetable.filter(t => t[3] === 'T012').map(t => t[0])));
  const forms = full.forms.filter(f => f.tutor_id === 'T012').map(f => f.form);
  const allowed = new Set([...taught].flatMap(c => full.members[c] || []).concat(full.students.filter(x => forms.includes(x[4])).map(x => x[0])));
  check(b.data.raw.every(r => allowed.has(r[3])) && b.data.lessons.every(l => taught.has(l[2]) || b.data.members[l[2]]), 'T012 (teacher) gets codes only for students they teach, lessons only for classes their students are in'); }

env.ACTIVE = 'nobody@example.org';
let blocked = false; try { A.runFirstImport(); } catch (e) { blocked = /owns the app/.test(e.message); }
check(blocked, 'staff can\'t run the editor-only functions from the page');
env.ACTIVE = 'owner@example.org';

console.log('Same night again: nothing to do');
{ const was = store.LAST_IMPORT; A.nightlyImport(); check(store.LAST_IMPORT === was && !store.LAST_IMPORT_ERROR, 'the same files aren\'t imported twice, and it isn\'t an error'); }

console.log('Broken run: manifest count does not match');
flowRun('2026-12-18-2145', '2026-12-18', { badManifest: true });
A.nightlyImport(); check(/manifest says/.test(store.LAST_IMPORT_ERROR || ''), 'short file refused: ' + store.LAST_IMPORT_ERROR);
check(/last import failed/.test(A.banner_(true)) && !/manifest/.test(A.banner_(false)), 'admins see why, other staff don\'t'); delete store.LAST_IMPORT_ERROR;

console.log('Shared records');
env.NOW = new FakeDate('2026-12-21T22:00:00Z');
env.ACTIVE = emailOf('T057');
let r = A.saveOps([['actions', 'LA1', JSON.stringify({ id: 'LA1', staff: 'T057', action: 'Called home' })], ['settings', 'admins', '["T057"]'], ['seen', 'x1', '1']]);
check(r.saved === 3 && !r.rejected.length, 'admin saves an action, settings and a seen mark');
env.ACTIVE = emailOf('T012');
r = A.saveOps([['settings', '_', '{}'], ['profiles', 'T057', '{}'], ['profiles', 'T012', '{"teacher":true}']]);
check(r.saved === 1 && r.rejected.length === 2, 'teacher can\'t change Settings or someone else\'s roles');
const pc = A.pullChanges(0);
check(pc.rows.some(x => x[0] === 'actions') && !pc.rows.some(x => x[0] === 'seen'), 'pull gives others\' records but not their seen marks');
r = A.saveOps([['actions', 'LA1', ''], ['actions', 'LA7', JSON.stringify({ id: 'LA7', staff: 'T057', action: 'x' })], ['nonsense', 'a', '1'], ['shortlist', 'LS1', '{}'], ['status', 'sent|8A|2026-12-21', '"1"']]);
check(!r.saved && r.rejected.length === 5 && r.back.find(x => x[1] === 'LA1')[2].includes('Called home'), 'a teacher can\'t delete or invent someone else\'s action, approve a tutor list or save unknown records; the page gets the saved version back');
env.ACTIVE = emailOf('T057'); A.saveOps([['actions', 'LA1', '']]); env.ACTIVE = emailOf('T012');
check(A.pullChanges(env.NOW.getTime() - 1000).rows.some(x => x[0] === 'actions' && x[2] === ''), 'a deletion reaches other pages');
fs.writeFileSync('/tmp/live_store.json', JSON.stringify(store));
env.ACTIVE = emailOf('T057');
const outsider = readDD('students.csv').find(x => x.year === '11').student_id;   // not taught by T012 (Maths, checked below)
A.saveOps([['concerns', 'CC9', JSON.stringify({ id: 'CC9', student_id: outsider, from: 'T057', to: 'T031', note: 'private', date: '2026-12-18' })], ['actions', 'LB1', JSON.stringify({ id: 'LB1', staff: 'T057', note: 'first' })], ['actions', 'LB1', JSON.stringify({ id: 'LB1', staff: 'T057', note: 'second' })], ['actions', 'LB2', JSON.stringify({ id: 'LB2', staff: 'T057' })], ['actions', 'LB2', ''], ['plan', 'PL9', JSON.stringify({ id: 'PL9', owner: 'T057', title: 'x' })], ['planHide', 'k1', '1']]);
env.ACTIVE = emailOf('T012');
const p2 = A.pullChanges(env.NOW.getTime() - 60000);
const t012classes = new Set(full.classes.filter(c => c[5] === 'T012').map(c => c[0]));
const teaches = [...t012classes].some(c => (full.members[c] || []).includes(Number(outsider.slice(1))));
check(!teaches && !p2.rows.some(x => x[1] === 'CC9' || x[1] === 'PL9' || x[0] === 'planHide'), 'another teacher\'s pull leaves out a concern about a student they don\'t teach, someone else\'s plan and plan dismissals');
env.ACTIVE = emailOf('T057');
check(A.pullChanges(env.NOW.getTime() - 60000).rows.some(x => x[1] === 'CC9'), 'the admin still gets it');

{ const st = A.readTab_('Store').rows; check(st.filter(x => x[1] === 'LB1').length === 1 && /second/.test(st.find(x => x[1] === 'LB1')[2]) && !st.some(x => x[1] === 'LB2' && x[2]), 'one batch with an edit and an undo: the last version of each record wins'); }

console.log('Notes and requests');
{ const stu = full.members[[...t012classes][0]][0], y = full.students.find(x => x[0] === stu)[3], S = 'S' + stu, other = 'T0' + (['12', '31', '57', '80'].includes('20') ? '21' : '20');
  const as = (id, ops) => { env.ACTIVE = emailOf(id); return A.saveOps(ops.map(o => [o[0], o[1], typeof o[2] === 'string' ? o[2] : JSON.stringify(o[2])])); };
  as('T057', [['concerns', 'CN1', { id: 'CN1', student_id: S, from: 'T057', to: 'T057', note: 'SECRET1', date: '2026-12-18' }], ['status', 'CN1', '"dealt"'], ['outcome', 'CN1', '"SECRET2"'], ['comments', 'CM1', { id: 'CM1', student: S, staff: 'T057', text: 'SECRET3', at: '2026-12-18T10:00' }],
    ['convos', 'LC1', { conversation_id: 'LC1', student_id: S, tutor_id: 'T057', topic: 'SECRET4', outcome: 'SECRET5', date: '2026-12-18' }], ['delegations', 'LD1', { delegation_id: 'LD1', from_staff_id: 'T057', to_staff_id: 'T012', student_id: S, task: 'Call home', note: 'for T012', created: '2026-12-18' }],
    ['dropins', 'LR1', { request_id: 'LR1', from_staff_id: 'T057', to_staff_id: '', pool: '1', class_id: 'C0001', date: '2026-12-18', requested: '2026-12-18', status: 'requested' }]]);
  env.ACTIVE = emailOf('T012'); const b = boot(A.doGet().getContent()), txt = JSON.stringify(b.live.store), p = JSON.stringify(A.pullChanges(env.NOW.getTime() - 60000).rows);
  check(txt.includes('CN1') && txt.includes('LC1') && !/SECRET/.test(txt) && !/SECRET/.test(p) && !txt.includes('CM1'), 'a class teacher sees that a concern and a conversation happened, not the notes or comments, on load and on update');
  check(txt.includes('for T012'), 'and sees all of a request sent to them');
  check(!as('T012', [['comments', 'CM1', { id: 'CM1', student: S, staff: 'T012', text: 'x', at: '2026-12-18T10:00' }]]).saved && !as('T012', [['status', 'CN1', '"new"']]).saved, 'a teacher can\'t rewrite a comment or a concern\'s status');
  check(as('T012', [['done', 'LD1', { note: 'ok' }], ['status', 'LD1', '"done"']]).saved === 2, 'the person asked can mark it done');
  as('T057', [['settings', 'llYear', { 7: 'T031', 8: 'T031', 9: 'T031', 10: 'T031', 11: 'T031' }]]);
  check(as('T031', [['assign', 'LR1', '"T031"'], ['status', 'LR1', '"accepted"']]).saved === 2, 'a Learning Leader picks up a drop-in');
  const two = as('T057', [['assign', 'LR1', '"T057"'], ['status', 'LR1', '"accepted"']]);
  check(!two.saved && /already picked that up/.test(two.rejected[0]) && two.back.find(x => x[0] === 'assign')[2] === '"T031"', 'a second person is told who already has it: ' + two.rejected[0]);
  env.ACTIVE = emailOf('T031'); check(JSON.stringify(boot(A.doGet().getContent()).live.store).includes('SECRET4'), 'the Learning Leader reads the notes');
  as('T057', [['comments', 'CM2', { id: 'CM2', student: S, staff: 'T057', text: 'CONF', conf: 1, at: '2026-12-18T10:00' }]]);
  env.ACTIVE = emailOf('T080'); check(!JSON.stringify(boot(A.doGet().getContent()).live.store).includes('CONF'), 'a head of department doesn\'t get a comment marked confidential');
  as('T057', [['settings', 'llYear', { 9: 'T031' }]]); }

console.log('Staff list, emails and Settings');
env.ACTIVE = emailOf('T057');
const staffNow = A.staffAll_(), withEmail = staffNow.filter(s => s.email).length;
check(withEmail >= 70 && withEmail < staffNow.length, 'emails matched from the Outlook list: ' + withEmail + ' of ' + staffNow.length + ' (the rest share an initial and surname, or have an odd address)');
const dotted = STAFF[3].staff_id, firstL = STAFF[5].staff_id, odd = staffNow.find(s => !s.email).staff_id;
check(staffNow.find(s => s.staff_id === dotted).email === emailOf(dotted), 'first.last address matched too');
check(staffNow.find(s => s.staff_id === firstL).email === emailOf(firstL), 'an address like GaynorW matched by its display name');
check(!A.readTab_('Students').rows.some(r => r[0] === '999999') && !A.readTab_('Codes').rows.some(r => r[3] === '999999'), 'Year 12 student and their codes left out');
for (const em of ['zz.sharedinbox@rainford.org.uk', emailOf(odd)]) { env.ACTIVE = em; check(A.doGet().getContent().includes('not set up yet'), em.replace(/@.*/, '@…') + ': not set up (shared mailbox / unmatched)'); }
env.ACTIVE = emailOf('T012'); r = A.saveOps([['staffEdit', odd, JSON.stringify({ email: emailOf(odd) })]]);
check(r.saved === 0 && r.rejected.length === 1, 'a teacher can\'t edit staff');
env.ACTIVE = emailOf('T057');
A.saveOps([['staffEdit', odd, JSON.stringify({ email: emailOf(odd) })], ['staffEdit', 'ZZQ', JSON.stringify({ title: 'Mr', first_name: 'New', last_name: 'Starter', email: 'n.starter@rainford.org.uk', department: 'Maths' })],
  ['staffEdit', 'RRR', JSON.stringify({ last_name: 'Pupil', email: 'r99999@rainford.org.uk' })], ['staffEdit', 'T012', JSON.stringify({ off: 1 })]]);
env.ACTIVE = emailOf(odd); check(/PBM_LIVE/.test(A.doGet().getContent()), 'admin sets the missing email: they can sign in');
env.ACTIVE = 'n.starter@rainford.org.uk'; const ns = A.doGet().getContent();
check(/"me":"ZZQ"/.test(ns) && boot(ns).data.staff.some(s => s[0] === 'ZZQ'), 'admin adds a new member of staff: they can sign in and are in the staff list');
env.ACTIVE = 'r99999@rainford.org.uk'; check(A.doGet().getContent().includes('Staff only'), 'a student account added by mistake is still refused');
env.ACTIVE = emailOf('T012'); check(A.doGet().getContent().includes('not set up yet'), 'admin removes someone: they can\'t sign in');
env.ACTIVE = emailOf('T057'); A.saveOps([['staffEdit', 'T012', '']]);
env.ACTIVE = emailOf('T012'); check(/PBM_LIVE/.test(A.doGet().getContent()), '…and putting them back works');
env.ACTIVE = emailOf('T057');
check(boot(A.doGet().getContent()).live.staffEmails.length === staffNow.length + 2, 'admin page gets the staff emails for Settings → Staff');
env.ACTIVE = emailOf('T012'); check(boot(A.doGet().getContent()).live.staffEmails === null, 'a teacher\'s page doesn\'t');

console.log('Uploading exports from Settings');
env.ACTIVE = emailOf('T057');
const XL = require('child_process').execFileSync('python3', ['-c', `
import openpyxl,sys,io,base64
wb=openpyxl.load_workbook('/tmp/pbm-fixtures/staff list.xlsx'); ws=wb.active; ws.append(['QQQ','Ms A Newperson'])
b=io.BytesIO(); wb.save(b); sys.stdout.write(base64.b64encode(b.getvalue()).decode())`]).toString();
r = A.uploadReference({ name: 'staff list Jan.xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data: XL });
check(r.ok && /Staff list uploaded/.test(r.msg) && /1 new: QQQ/.test(r.msg) && /Timetable: 1250 lessons/.test(r.msg), 'upload a staff list: preview says 1 new (QQQ) before anything changes');
check(!A.readTab_('Staff').rows.some(x => x[0] === 'QQQ'), 'nothing applied yet');
r = A.applyReference();
check(r.ok && A.readTab_('Staff').rows.some(x => x[0] === 'QQQ'), 'Apply: the new staff member is in');
r = A.uploadReference({ name: 'notes.csv', type: 'text/csv', data: Buffer.from('a,b\n1,2\n').toString('base64') });
check(!r.ok && /doesn't look like/.test(r.msg) && !importFolder.list.some(f => f.name === 'notes.csv' && !f.trashed), 'a file that isn\'t an export is refused and not kept');
env.ACTIVE = emailOf('T012'); let denied = false; try { A.applyReference(); } catch (e) { denied = /Only admins/.test(e.message); } check(denied, 'teachers can\'t apply exports');
console.log(fails ? fails + ' FAILED' : 'All checks passed');
process.exit(fails ? 1 : 0);
