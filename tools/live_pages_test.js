/* The live pages in a browser, talking to the real server code: google.script.run calls run appscript/*.gs in Node,
   signed in as whoever opened the page. Needs Playwright. Usage: node tools/live_pages_test.js */
const { env, A, at, page, quiet, start, EM } = require('./appscript_year_data.js');
const { chromium } = require('playwright');
let bad = 0; const check = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) bad++; };
const STUB = `window.google={script:{run:new Proxy({},{get:(_,k)=>chain({})[k]})}};
function chain(o){ return new Proxy({},{get:(_,k)=>k==='withSuccessHandler'?f=>chain({...o,ok:f}):k==='withFailureHandler'?f=>chain({...o,no:f}):(...a)=>{ window.__call(k,JSON.stringify(a)).then(r=>{ r=JSON.parse(r); if(r.err) o.no&&o.no(new Error(r.err)); else o.ok&&o.ok(r.v); }); }}); }`;
(async () => {
  start('2026-12-15'); quiet(() => { at('2026-12-16T06:00:00Z'); env.ACTIVE = 'owner@example.org'; A.rebuildPayload(); });
  const NOW = '2026-12-16T10:35:00Z', browser = await chromium.launch(), errs = [];
  async function open(id) {
    const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); p.id = id; p.calls = [];
    p.on('pageerror', e => errs.push(id + ': ' + e.message)); p.on('dialog', d => d.accept());
    await p.exposeFunction('__call', (fn, a) => { env.ACTIVE = EM[id]; at(NOW); p.calls.push(fn); try { const v = quiet(() => A[fn](...JSON.parse(a))); return JSON.stringify({ v: v === undefined ? null : v }); } catch (e) { return JSON.stringify({ err: e.message }); } });
    await p.addInitScript(STUB); const html = page(id, NOW);
    await p.route('https://school.test/', r => r.fulfill({ contentType: 'text/html', body: html })); await p.goto('https://school.test/'); return p;
  }
  const click = (p, ...sels) => p.evaluate(ss => { for (const s of ss) { const e = document.querySelector(s); if (!e) throw new Error('nothing to click: ' + s); e.click(); } }, sels);
  const settle = async p => { for (let i = 0; i < 50 && await p.evaluate(() => Sync.pending()); i++) await p.waitForTimeout(20); await p.waitForTimeout(40); };
  const type = (p, s, v, ev = 'input') => p.evaluate(([s, v, ev]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event(ev, { bubbles: true })); }, [s, v, ev]);
  const pull = p => p.evaluate(() => new Promise(r => { document.dispatchEvent(new Event('visibilitychange')); setTimeout(r, 120); }));
  const inStore = f => A.readTab_('Store').rows.map(r => [r[0], r[1], (() => { try { return JSON.parse(r[2]); } catch (e) { return r[2]; } })()]).find(f);
  const text = (p, s = '#view') => p.evaluate(s => document.querySelector(s).innerText, s);

  console.log('A class teacher');
  const t = await open('T044'), role = p => p.evaluate(() => st.role);
  check(await role(t) === 'teacher' || await role(t) === 'tutor', 'opens as ' + await role(t));
  const stu = await t.evaluate(() => { document.querySelector('nav [data-v=lessons]').click(); return document.querySelector('#view [data-act=pick]').dataset.s; });
  await click(t, '#view [data-act=pick]', '#view [data-act=actpick]', '#view [data-act=raisepick]', '#view [data-act=log]'); await settle(t);
  const act = inStore(r => r[0] === 'actions' && r[2].staff === 'T044'), con = inStore(r => r[0] === 'concerns' && r[2].from === 'T044');
  check(act && act[2].date && act[2].d === undefined, 'an action is saved by date: ' + (act && act[2].date)); check(!!con, 'and the concern reaches the Learning Leader');
  const other = await t.evaluate(() => Data.directory().find(S => S.other).id); await click(t, '#view [data-act=anylog]');
  await t.evaluate(id => { drawerQuickLog(id); }, other); await click(t, '#drawer [data-act=placepick]', '#drawer [data-act=incpick]', '#drawer [data-act=logone]'); await settle(t);
  check(!!inStore(r => r[0] === 'actions' && r[2].student === other && r[2].place), 'they can log for a student they don\'t teach'); check(await t.evaluate(() => document.querySelector('#drawer').innerText.includes('Warnings') === false), 'and see no figures for them');
  await click(t, '#drawer [data-act=close]');

  console.log('Picking a role');
  await click(t, '[data-act=menu]', '.menu [data-act=myroles]', '#view [data-act=wtog][data-v=hod]'); if (await t.evaluate(() => !wp.dept)) await click(t, '#view [data-act=wdept]'); await click(t, '#view [data-act=wsave]'); await settle(t);
  check(await role(t) !== 'hod' && !!inStore(r => r[0] === 'profiles' && r[1] === 'T044' && r[2].hod), 'Head of Department is saved but does not open up');
  const s = await open('T057'); check(await role(s) === 'slt', 'SLT opens as SLT');
  await click(s, '[data-act=menu]', '.menu [data-v=settings]', '#view [data-act=setsec][data-v=people]'); check(/Roles to approve/.test(await text(s)), 'the admin sees it waiting'); await click(s, '#view [data-act=roleyes][data-v=T044]'); await settle(s);
  check(!!inStore(r => r[0] === 'roleOk' && r[1] === 'T044') && await (async () => { const q = await open('T044'); return await role(q) === 'hod'; })(), 'once approved, the next page opens as Head of Department');

  console.log('The Learning Leader');
  const y = await t.evaluate(id => Data.student(id).year, stu), LL = { 7: 'T003', 8: 'T004', 9: 'T031', 10: 'T005', 11: 'T006' }[y];
  quiet(() => { env.ACTIVE = EM[LL]; }); if (!inStore(r => r[0] === 'profiles' && r[1] === LL)) { env.ACTIVE = EM[LL]; A.saveOps([['profiles', LL, '{"teacher":true,"tutor":false,"forms":[],"hod":false,"dept":""}']]); }
  const l = await open(LL); check(await role(l) === 'll', 'opens as Learning Leader, Year ' + y);
  await click(l, 'nav [data-v=inbox]'); check((await text(l)).includes('Teacher concern'), 'the concern is in their Plan');
  await click(l, 'nav [data-v=students]'); await l.evaluate(id => drawerStudent(id), stu); await click(l, '#drawer [data-act=rpopen]', '#modal [data-act=rpsave]'); await settle(l); const rep = inStore(r => r[0] === 'reports');
  check(!!rep, 'puts the student on report'); await pull(t); check(await t.evaluate(id => !!Data.onReport(id), stu), 'the teacher\'s open page shows it within the minute');
  await l.evaluate(() => closeDrawer()); await l.evaluate(id => { st.tab = 'vault'; st.vs = id; render(); }, stu); await click(l, '#view [data-act=cmopen][data-ref=""]'); await type(l, '[data-ch=cmtext]', 'Family matter'); await l.evaluate(() => document.querySelector('[data-ch=cmconf]').click()); await click(l, '#view [data-act=cmsave]'); await settle(l);
  check(l.calls.includes('studentHistory'), 'the vault fetches older records'); await pull(t); check(!JSON.stringify(await t.evaluate(() => Data.comments())).includes('Family matter'), 'a confidential comment never reaches the teacher\'s page');
  await click(l, 'nav [data-v=tutor]'); await click(l, '#view [data-act=tlw][data-v=next]'); const pend = await l.evaluate(() => !document.querySelector('#view [data-act=slapprove]').disabled); if (pend) await click(l, '#view [data-act=slapprove]'); await settle(l);
  check(pend && !!inStore(r => r[0] === 'status' && /^sent\|/.test(r[1])), 'next week\'s tutor lists are approved');

  console.log('Two people at once, and a save the server refuses');
  const d = await t.evaluate(id => { Data.addDropin({ requested: LIVE.today, date: LIVE.today, from_staff_id: st.who, to_staff_id: '', pool: '1', class_id: Data.classesOf(id)[0], day: st.day, period: 'P5', room: 'X', students: '', reason: 'x' }); return Data.dropins().slice(-1)[0].request_id; }, stu); await settle(t);
  await pull(l); await pull(s); await l.evaluate(id => { Data.pickUpDropin(id, st.who); }, d); await settle(l); await s.evaluate(id => { Data.pickUpDropin(id, st.who); }, d); await settle(s);
  check(await s.evaluate(id => Data.dropins().find(x => x.request_id === id).to_staff_id, d) === LL, 'the second person to pick up a drop-in is told, and sees who has it');
  await t.evaluate(() => Data.saveSettings({ dropReasons: ['hacked'] })); await settle(t); check(!inStore(r => r[0] === 'settings' && r[1] === 'dropReasons') && /Not saved/.test(await text(t, '#toast')), 'a teacher can\'t change Settings');

  console.log('Settings');
  await click(s, '#view [data-act=setsec][data-v=import]'); check(/Second owner/.test(await text(s)), 'Data import shows'); await click(s, '[data-live=backup]'); await s.waitForTimeout(150); check(/Saved/.test(await text(s)), 'Back up now works');
  await click(s, '#view [data-act=setsec][data-v=calendar]', '[data-act=holadd]'); await settle(s);
  const hol = () => { env.ACTIVE = EM.T057; return JSON.stringify(A.readSettings_().holidays.slice(-1)[0]); }, h0 = hol(), from = s.locator('[data-ch=hol][data-k=from]').last();
  await from.focus(); await s.keyboard.press('Backspace'); await settle(s); check(hol() === h0 && JSON.parse(h0).from, 'clearing a holiday date saves nothing'); await s.evaluate(() => document.activeElement.blur()); check(await from.inputValue() === JSON.parse(h0).from, 'and the saved date comes back');
  await from.fill('2027-03-01'); await settle(s); check(JSON.parse(hol()).from === '2027-03-01', 'a new date is saved');

  await s.evaluate(() => { window.__was = window.__call; window.__call = async () => '{"err":"signed out"}'; }); for (let i = 0; i < 3; i++) await pull(s); check(/Not updating/.test(await text(s, '#mock')), 'three failed checks in a row are shown');
  await s.evaluate(() => { window.__call = window.__was; }); await pull(s); check(!/Not updating/.test(await text(s, '#mock')), 'and it clears when they work again');

  console.log('Classes with no lessons, and a page left open overnight');
  check(await s.evaluate(() => { const C = Data.allClasses()[0], was = Data.classStats; Data.classStats = c => c === C.id ? null : was(c); drawerClass(C.id); Data.classStats = was; return document.querySelector('#drawer').classList.contains('on') && document.querySelector('#drawer').innerText.includes(C.code); }), 'a class with no lessons yet opens'); await s.evaluate(() => closeDrawer());
  const n0 = A.readTab_('Store').rows.length; await l.evaluate(() => { st.tab = 'students'; render(); }); await l.clock.install({ time: Date.now() + 864e5 });
  await l.evaluate(() => { document.querySelector('nav [data-v=inbox]').click(); }); check(/new day/.test(await text(l, '#newday')) && await l.evaluate(() => st.tab) === 'students' && await l.evaluate(() => document.querySelector('#newday a').href) === 'https://school.test/', 'the next day it asks for a reload, and nothing underneath works');
  check(await t.evaluate(() => !document.querySelector('#newday')) && A.readTab_('Store').rows.length === n0, 'and not before');
  check(!errs.length, 'no page errors ' + errs.join(' | '));
  await browser.close(); console.log(bad ? bad + ' failed' : 'All checks passed'); process.exit(bad ? 1 : 0);
})();
