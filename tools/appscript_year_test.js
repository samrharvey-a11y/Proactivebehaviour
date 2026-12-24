/* Plays the live nights the app has to get through: the last weeks of term, Christmas, the first week back, February,
   and the new school year. The files are what the live flow sends: the last 21 calendar days, no teacher and no subject.
   Usage: node tools/appscript_year_test.js [folder to save pages in, for tools/pages_test.js] */
const { fs, path, RealDate, env, store, cache, books, drive, importFolder, A, boot, readDD, sid, addD, code_, STUD, EM, CODES, LESSONS, flow, at, owner, night, morning, page, quiet, start } = require('./appscript_year_data.js');
const OUT = process.argv[2]; if (OUT) fs.mkdirSync(OUT, { recursive: true });
let fails = 0; const check = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) fails++; };
const PEOPLE = { T057: 'slt', T031: 'll', T080: 'hod', T012: 'tutor', T044: 'teacher' };
const pages = (tag, when) => { if (OUT) Object.entries(PEOPLE).forEach(([id, r]) => fs.writeFileSync(path.join(OUT, tag + '_' + r + '.html'), page(id, when))); return boot(page('T057', when)); };
const total = b => b.data.raw.filter(r => r[4] <= 3).length + b.data.weekly.filter(r => r[3] <= 3).reduce((a, r) => a + r[4], 0);
const span = b => { const B = b.data.meta.blocks, D = b.data.meta.days; return [0, 1, 2, 3, 4, 5].map(k => B.filter((x, i) => x === k && b.data.lessons.some(l => l[0] === i)).length).join(' '); };

console.log('Nov to Dec');
start('2026-12-11');
check(!store.LAST_IMPORT_ERROR, 'ten nights imported ' + (store.LAST_IMPORT_ERROR || ''));
const fri = pages('a_fri11', '2026-12-11T22:30:00Z'); morning('2026-12-14');
const mond = pages('b_mon14', '2026-12-14T09:20:00Z');
check(span(mond) === span(fri) && /^\d 5 5 5 5 5$/.test(span(mond)), 'Monday morning compares the same school days as Friday night (' + span(mond) + ')');
check(total(fri) === total(mond), 'and the same warnings');
night('2026-12-14'); morning('2026-12-15'); pages('c_tue15', '2026-12-15T09:20:00Z');
night('2026-12-15'); night('2026-12-16'); night('2026-12-17'); night('2026-12-18');
const f18 = pages('e_fri18', '2026-12-18T22:30:00Z');
env.ACTIVE = EM.T012; at('2026-12-18T11:00:00Z'); A.saveOps([['actions', 'LAold', JSON.stringify({ id: 'LAold', staff: 'T012', student: 'S' + sid(STUD[0].student_id), date: '2026-12-18', action: 'Called home' })]]);

console.log('Christmas and the first week back');
morning('2027-01-04'); check(page('T012', '2027-01-04T09:00:00Z').includes('PBM_LIVE'), 'INSET day: the page still opens');
morning('2027-01-05'); const t5 = pages('f_tue5am', '2027-01-05T09:20:00Z');
check(t5.data.meta.days.slice(-5)[1] === '2027-01-05' && total(t5) === total(f18), 'Tue 5 Jan, before any new codes: this week shows, compared on the last 30 school days');
check(!t5.live.banner, 'no out-of-date warning over the holiday');
night('2027-01-05'); check(!store.LAST_IMPORT_ERROR, 'the first night back imports by itself ' + (store.LAST_IMPORT_ERROR || ''));
pages('g_tue5pm', '2027-01-05T22:30:00Z'); night('2027-01-06'); night('2027-01-07'); night('2027-01-08');
const f8 = pages('i_fri8', '2027-01-08T22:30:00Z');
check(span(f8) === '5 5 5 5 5 5', 'Fri 8 Jan: still 30 school days (' + span(f8) + ')');
const real = d0 => { const days = [...new Set(LESSONS.map(l => l.date))].filter(d => d <= d0).sort().slice(-30), seen = {}; let n = 0;
  CODES.filter(r => days.includes(r.date) && +r.code <= 3).forEach(r => n++); return n; };
const tab = A.readTab_('Codes').rows.filter(r => /^[0-3]$/.test(r[5])).length;
check(A.readTab_('WeeklyCounts').rows.length === 0 && tab === CODES.filter(r => r.date >= '2026-11-09' && r.date <= '2027-01-08' && +r.code <= 3).length, 'every code since the first import is still there one by one (' + tab + ' warnings)');

{ const D = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], n = { a: 100, b: 100, c: 100, d: 3, e: 100, f: 100, g: 100, h: 30 };
  check(A.blocks_(D, n).join() === '4,5,5,5,5,5,5,5', 'half a day\'s codes, and a stray register in a holiday, don\'t use up one of the five days'); }

console.log('Late and short files');
quiet(() => { owner(); at('2027-01-11T22:00:00Z'); A.nightlyImport(); }); check(!store.LAST_IMPORT_ERROR, 'Mon 11 Jan: the flow is late, no error');
quiet(() => { flow('2027-01-11', '2210'); at('2027-01-11T22:20:00Z'); A.todayImport(); }); check(JSON.parse(store.LAST_IMPORT).date === '2027-01-11', 'picked up by the 15-minute timer at 22:20');
quiet(() => { flow('2027-01-12', '2355'); at('2027-01-13T06:00:00Z'); A.todayImport(); }); check(JSON.parse(store.LAST_IMPORT).date === '2027-01-12', 'a file from just before midnight is picked up at 06:00, and counts as the night before');
night('2027-01-13', { half: true }); check(/codes a day/.test(store.LAST_IMPORT_ERROR || ''), 'a file cut short is refused: ' + store.LAST_IMPORT_ERROR);
{ let n = 0; const e = console.error; quiet(() => { for (const t of ['22:15', '22:30', '22:45', '23:00']) { delete store.LAST_IMPORT_ERROR; at('2027-01-13T' + t + ':00Z'); A.todayImport(); if (store.LAST_IMPORT_ERROR) n++; } }); check(n === 2, 'and only tried three times'); }
delete store.LAST_IMPORT_ERROR; quiet(() => { flow('2027-01-13', '2320', { old: '2027-01-08' }); at('2027-01-13T23:25:00Z'); A.todayImport(); }); check(/already has codes up to/.test(store.LAST_IMPORT_ERROR || ''), 'a file missing the newest days is refused: ' + store.LAST_IMPORT_ERROR);
night('2027-01-14'); check(!store.LAST_IMPORT_ERROR && JSON.parse(store.LAST_IMPORT).date === '2027-01-14', 'the next good file clears it');

console.log('Classes and students the timetable doesn\'t have');
night('2027-01-15', { codes: [[sid(STUD[0].student_id), '2027-01-15T00:00:00', '1', '7z/Zz9', '2']] });
{ const w = JSON.parse(store.LAST_IMPORT).warnings.join('; '); check(/1 classes have codes but aren't in the timetable \(7z\/Zz9\)/.test(w), 'a code in an unknown class is kept and reported');
  check(A.readTab_('ClassStudents').rows.some(r => r[0] === '7z/Zz9'), 'the student is put in it'); }
const cl = {}; readDD('class_students.csv').forEach(r => cl[r.class_id + '|' + r.student_id] = [sid(r.student_id), code_[r.class_id]]);
const all = Object.values(cl), some = all.filter(r => r[0] !== sid(STUD[1].student_id)); night('2027-01-18', { lists: some });
{ const cs = A.readTab_('ClassStudents').rows, mine = cs.filter(r => r[1] === sid(STUD[1].student_id)).length;
  check(Math.abs(cs.length - mine - some.length) < 5 && mine > 0, 'a nightly class list file replaces the student timetable (' + some.length + ' places), and a student missing from it gets classes from their codes (' + mine + ')'); }

console.log('February: old weeks become counts, old records are archived');
for (let d = '2027-01-19'; d <= '2027-02-12'; d = addD(d, 1)) if (![0, 6].includes(new RealDate(d + 'T12:00:00Z').getUTCDay())) night(d);
const wk = [...new Set(A.readTab_('WeeklyCounts').rows.map(r => r[0]))].sort();
check(wk[0] === '2026-11-09' && wk[wk.length - 1] === '2026-11-30', 'weeks over 8 school weeks old are counts now (' + wk.join(', ') + ')');
check(A.readTab_('Incidents').rows.length > 0 && !A.readTab_('Incidents').rows.some(r => !['0', '1', 'N'].includes(r[4])), 'removals, patrol calls and skips keep their dates (' + A.readTab_('Incidents').rows.length + ')');
env.ACTIVE = EM.T057;
const S0 = 'S' + sid(STUD[0].student_id);
A.saveOps([['delegations', 'LDopen', JSON.stringify({ delegation_id: 'LDopen', from_staff_id: 'T057', to_staff_id: 'T012', student_id: S0, created: '2026-12-01', task: 'x' })],
  ['delegations', 'LDdone', JSON.stringify({ delegation_id: 'LDdone', from_staff_id: 'T057', to_staff_id: 'T012', student_id: S0, created: '2026-12-01', task: 'x' })], ['status', 'LDdone', '"done"'], ['done', 'LDdone', '{"note":"rang"}']]);
morning('2027-02-22'); const st = A.readTab_('Store').rows.map(r => r[1]);
check(!st.includes('LAold') && !st.includes('LDdone') && st.includes('LDopen') && st.includes('T080'), 'finished records over 60 days old leave the Store; open requests, roles and settings stay');
env.ACTIVE = EM.T057; at('2027-02-22T09:30:00Z'); let H = A.studentHistory(S0);
check(['actions', 'delegations', 'status', 'done'].every(c => H.rows.some(r => r[0] === c)), 'the student vault still gets them, with how it ended');
const withInc = A.readTab_('Incidents').rows[0]; H = A.studentHistory('S' + withInc[3]); check(H.incidents.some(i => i[0] === withInc[0]), 'and removals from the autumn');
env.ACTIVE = EM.T044; let no = false; try { A.studentHistory(S0); } catch (e) { no = /area/.test(e.message); } check(no, 'a class teacher can\'t open the file');
const bk = Object.values(drive.files).filter(f => /week of/.test(f.name)); check(bk.length >= 1 && bk[0].copyOf, 'the data sheet has been copied');

console.log('Lesson times from Settings');
env.ACTIVE = EM.T057; quiet(() => A.saveOps([['settings', 'periodTimes', JSON.stringify({ P2: { start: '10:45', end: '11:35' } })]]));
{ const b = boot(page('T012', '2027-02-22T10:35:00Z')); check(b.live.period === 'P1' && b.data.meta.periods.find(p => p.period === 'P2').start === '10:45', 'P2 moved to 10:45: at 10:35 it is still P1'); }

console.log('A new school year');
env.ACTIVE = EM.T044; no = false; try { A.startNewYear(); } catch (e) { no = true; } check(no, 'only an admin can start one');
env.ACTIVE = EM.T057; at('2027-08-31T10:00:00Z'); const ny = quiet(() => A.startNewYear());
const cp = Object.values(drive.files).find(f => /end of 2026 to 2027/.test(f.name));
check(ny.ok && cp && cp.copyOf.find(s => s[0] === 'Codes')[1].length > 1000, 'last year is copied first ' + (ny.ok ? '' : ny.msg));
check(!A.readTab_('Codes').rows.length && !A.readTab_('Lessons').rows.length && !A.readTab_('Store').rows.some(r => r[0] === 'profiles') && A.readSettings_().llYear[9] === 'T031', 'codes, lesson counts and roles cleared, Settings kept');
H = A.studentHistory(S0); check(H.rows.some(r => r[1] === 'LAold'), 'records are still in the vault');
{ const b = boot(page('T012', '2027-09-02T09:20:00Z')); check(b && !b.data.raw.length, 'the page opens with nothing in it yet'); }

console.log('Fixes from the 24 December audit');
const as = (id, ops) => { env.ACTIVE = EM[id]; return A.saveOps(ops.map(o => [o[0], o[1], typeof o[2] === 'string' ? o[2] : JSON.stringify(o[2])])); };
const has = (tab, k) => A.readTab_(tab).rows.some(r => r[1] === k && r[2]);
const storeSheet = () => Object.values(books)[0].sheets.find(s => s.name === 'Store');
at('2027-09-02T10:00:00Z');
as('T031', [['profiles', 'T031', { teacher: true, tutor: false, forms: [], hod: false, dept: '' }]]);
for (const [h, what] of [[{ from: '', to: '2027-12-31' }, 'a holiday with no start date'], [{ from: '2025-09-01', to: '2027-12-31' }, 'a holiday with the wrong year']]) {
  as('T057', [['settings', 'holidays', [h]]]); let ok = true; try { quiet(() => A.buildPayload_()); } catch (e) { ok = false; }
  check(ok && A.pickWeeks_('2027-09-02', A.holidays_()).length === 8, '1: ' + what + ' is ignored'); }
{ // an outcome or a finished-request note whose record has gone, or is an action
  const seen = id => JSON.stringify(boot(page(id, '2027-09-02T10:05:00Z')).live.store), dir = boot(page('T044', '2027-09-02T10:05:00Z')).data.dir[0], s = 'S' + dir[0];
  as('T057', [['concerns', 'CX', { id: 'CX', student_id: s, from: 'T057', to: 'T057', note: 'n', date: '2027-09-02' }], ['outcome', 'CX', '"GONE"'], ['done', 'CX', { note: 'GONE' }], ['actions', 'AX', { id: 'AX', staff: 'T057', student: s, action: 'x', date: '2027-09-02' }], ['outcome', 'AX', '"ONACTION"']]);
  as('T057', [['concerns', 'CX', '']]); check(!/GONE|ONACTION/.test(seen('T044')) && /ONACTION/.test(seen('T057')), '6: outcome notes stay with the people who may see the record');
  const w = A.readTab_('Students').rows, C = {}; w.forEach(r => C['S' + r[0]] = { m: '07' }); env.ACTIVE = EM.T057; A.saveContacts(C);
  const b = boot(page('T031', '2027-09-02T10:05:00Z')), yr = {}; w.forEach(r => yr['S' + r[0]] = r[3].replace(/\D/g, '')); const ids = Object.keys(b.live.contacts);
  check(ids.length > 100 && ids.every(k => yr[k] === '9'), '5: a Learning Leader gets contacts for their own year only (' + ids.length + ')'); }
{ const A1 = o => Object.assign({ id: 'BAD', staff: 'T031', student: 'S1', action: 'x', date: '2027-09-02' }, o), X = '"><img src=x>';
  const no = [['actions', 'BAD', A1({ period: X })], ['actions', 'BAD', A1({ id: X })], ['actions', X, A1({ id: X })], ['comments', 'BAD', { id: 'BAD', staff: 'T031', student: 'S1', text: 'x' }], ['actions', 'BAD', A1({ student: [X] })],
    ['dropins', 'BAD', { request_id: 'BAD', from_staff_id: 'T031', requested: '2027-09-02' }], ['profiles', 'T031', { teacher: true, dept: X }], ['actions', 'BAD', 'not json']];
  check(no.every(o => as('T031', [o]).rejected.length === 1) && !has('Store', 'BAD'), '7: records with markup in an id, or a field missing, are refused');
  check(as('T031', [['actions', 'GOOD', A1({ id: 'GOOD', note: 'He said "no" <again> & left' })]]).saved === 1, '7: anything can be typed in a note'); }
{ // another page checks while a save is still being written
  const P = Object.getPrototypeOf(storeSheet().getRange(1, 1)), sv = P.setValues, sh = storeSheet();
  for (const cold of [false, true]) { let r = null, id = 'SLOW' + cold; at('2027-09-02T11:00:00Z');
    P.setValues = function (v) { if (!r && this.sh === sh) { at('2027-09-02T11:00:07Z'); env.ACTIVE = EM.T057; r = A.pullChanges(env.NOW.getTime() - 60000); } return sv.call(this, v); };
    try { as('T031', [['actions', id, { id, staff: 'T031', student: 'S1', action: 'x', date: '2027-09-02' }]]); } finally { P.setValues = sv; }
    if (cold) delete cache.recent; at('2027-09-02T11:01:07Z'); env.ACTIVE = EM.T057;
    check(!r.rows.some(x => x[1] === id) && A.pullChanges(r.at).rows.some(x => x[1] === id), '8: a save that took 7 seconds reaches the next check' + (cold ? ', without the cache too' : '')); } }
as('T031', [['reports', 'RPopen', { id: 'RPopen', student: 'S1', by: 'T031', from: '2027-09-02', until: '' }], ['reports', 'RPdone', { id: 'RPdone', student: 'S1', by: 'T031', from: '2027-09-02', until: '', ended: '2027-09-10' }],
  ['comments', 'CMold', { id: 'CMold', student: 'S' + A.readTab_('Students').rows.find(r => /9/.test(r[3]))[0], staff: 'T031', text: 'old', at: '2027-09-02T10:00' }]]);
morning('2027-12-01'); check(has('Store', 'RPopen') && !has('Store', 'RPdone') && has('Archive', 'RPdone'), '9: a report nobody has ended stays live');
check(has('Archive', 'CMold') && as('T044', [['comments', 'CMold', '']]).rejected.length === 1 && has('Archive', 'CMold'), '10: only its writer can delete an archived comment');
check(as('T031', [['comments', 'CMold', '']]).saved === 1 && !has('Archive', 'CMold'), '10: and then it has really gone');
{ as('T031', [['actions', 'OLDER', { id: 'OLDER', staff: 'T031', student: 'S1', action: 'x', date: '2027-09-02' }]]);
  const sh = storeSheet(), P = Object.getPrototypeOf(sh.getRange(1, 1)), sv = P.setValues, n = A.readTab_('Store').rows.length, w = console.warn; console.warn = () => {};
  P.setValues = function (v) { if (this.sh === sh) throw new Error('Service Spreadsheets failed'); return sv.call(this, v); };
  try { morning('2027-12-02'); } finally { P.setValues = sv; console.warn = w; }
  check(A.readTab_('Store').rows.length === n, '2: a Google error during the tidy loses nothing'); morning('2027-12-03'); check(!has('Store', 'OLDER') && has('Store', 'llYear'), '2: and the next one works');
  const c = Object.values(books)[0].sheets.find(s => s.name === 'Contacts'), m = A.readTab_('Contacts').rows.length; A.writeTab_('Contacts', ['student_id', 'json'], [['S1', '{}']]);
  check(m > 1 && A.readTab_('Contacts').rows.length === 1 && c.getLastRow() === 2, '2: a shorter table leaves no old rows behind'); }
{ env.ACTIVE = EM.T057; const up = (name, t) => A.uploadReference({ name, type: 'text/csv', data: Buffer.from(t).toString('base64') }), kept = n => importFolder.list.some(f => f.name === n && !f.trashed), BAD = 'Period Timetable\nMonday,1\n9a/Ma1,ABC\n';
  const u = up('tt.csv', BAD); check(!u.ok && /wasn't kept/.test(u.msg) && !kept('tt.csv') && A.checkReference().ok, '4: a timetable with no lessons is not kept');
  importFolder.createFile('dropped.csv', BAD); at('2027-12-06T21:30:00Z'); const S0 = JSON.stringify(A.readTab_('Students').rows); STUD.push(Object.assign({}, STUD[0], { student_id: 'S777777' }));
  night('2027-12-06'); STUD.pop(); check(/no lessons found/.test(store.LAST_IMPORT_ERROR || '') && JSON.stringify(A.readTab_('Students').rows) === S0, '13: a night stopped by a bad timetable leaves the students as they were'); env.ACTIVE = EM.T057;
  const e = up('emails.txt', fs.readFileSync('/tmp/pbm-fixtures/Staff emails.txt', 'utf8')); check(!e.ok && kept('emails.txt'), '4: a good file is kept when the fault is in another one'); }
console.log(fails ? fails + ' FAILED' : 'All checks passed');
process.exit(fails ? 1 : 0);
