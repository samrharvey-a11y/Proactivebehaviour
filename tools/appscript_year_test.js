/* Plays the live nights the app has to get through: the last weeks of term, Christmas, the first week back, February,
   and the new school year. The files are what the live flow sends: the last 21 calendar days, no teacher and no subject.
   Usage: node tools/appscript_year_test.js [folder to save pages in, for tools/pages_test.js] */
const { fs, path, RealDate, env, store, drive, A, boot, readDD, sid, addD, code_, STUD, EM, CODES, LESSONS, flow, at, owner, night, morning, page, quiet, start } = require('./appscript_year_data.js');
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
console.log(fails ? fails + ' FAILED' : 'All checks passed');
process.exit(fails ? 1 : 0);
