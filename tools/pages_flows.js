/* Uses the main features on the mock-up, as a person would, and checks what they save. Run by pages_test.js. */
module.exports = async ({ open, click, ok }) => {
  const p = await open(), shots = process.env.SHOTS;
  const go = async (...sels) => { for (const s of sels) if (!await click(p, s)) ok(false, 'nothing to click: ' + s); };
  const type = (sel, v, ev = 'input') => p.evaluate(([s, v, ev]) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event(ev, { bubbles: true })); }, [sel, v, ev]);
  const get = f => p.evaluate(f), text = s => p.evaluate(s => (document.querySelector(s) || {}).innerText || '', s);
  const shot = async n => { if (shots) { await p.waitForTimeout(300); await p.screenshot({ path: `${shots}/flow-${n}.png` }); } };
  const role = r => go(`[data-act=role][data-v=${r}]`), tab = t => go(`nav [data-v=${t}]`);

  // an action keeps its date, and shows up in the student's file
  await role('teacher'); await tab('lessons'); await go('#view [data-act=pick]', '#view [data-act=actpick]', '#view [data-act=log]');
  ok(await get(() => { const a = Data.actions().slice(-1)[0]; return a.date === Data.isoOf(a.d) && /^\d{4}-/.test(a.date) && !('d' in JSON.parse(localStorage['pbm.mock.v1']).actions.slice(-1)[0]); }), 'a logged action is stored by date');

  // log for a student they don't teach, with the place
  await go('#view [data-act=anylog]'); await type('[data-ch=anyq]', 'Archie Prescott'); await go('#anylist [data-act=quicklog]', '#drawer [data-act=placepick]', '#drawer [data-act=incpick]', '#drawer [data-act=logone]');
  ok(await get(() => { const a = Data.actions().slice(-1)[0]; return a.place === Data.settings().places[0] && !a.cls; }), 'log for another student keeps the place');
  await go('#drawer [data-act=close]');

  // on report: from the Learning Leader to the tutor, then ended
  await role('ll'); await tab('students'); const sid = await get(() => document.querySelector('#view [data-act=openstu]').dataset.s);
  await go('#view [data-act=openstu]', '#drawer [data-act=rpopen]', '#modal [data-act=rptarget]', '#modal [data-act=rpsave]');
  ok(/Tutor report/.test(await text('#drawer')) && /On report/.test(await text('#drawer')), 'the student shows as on report');
  await get(() => { const r = JSON.parse(localStorage['pbm.mock.v1']); Data.setReport(r.reports[0].id, { from: Data.from3 }); }); await go('#drawer [data-act=close]', `#view [data-s=${sid}]`); await shot('report');
  ok(await get(() => document.querySelectorAll('#drawer .rgrid tbody tr').length === 15), 'the report shows a row for each school day');
  await go('#drawer [data-act=close]', '#view [data-act=filt][data-v=report]'); ok(await get(() => document.querySelectorAll('#view tbody tr').length === 1), 'the On report filter lists them');
  await go(`#view [data-s=${sid}]`, '#drawer [data-act=rpedit]', '#modal [data-act=rpend]'); ok(await get(() => !Data.reports()[0].on), 'the report can be ended');
  await go('#drawer [data-act=close]', '#view [data-act=filt][data-v=watch]');

  // tutor lists: this week and next week
  await tab('tutor'); await shot('tutor'); await go('#view [data-act=slapprove]'); ok(await get(() => !Data.shortlist().some(x => x.status === 'pending' && +x.year === 9)), 'approving sends every form in the year');
  ok(await get(() => !document.querySelector('nav [data-v=tutor] .count')), 'nothing left to approve');

  // comments: confidential, edited, deleted
  await go('nav [data-v=vault]', '#vlist [data-act=vpick]', '#view [data-act=cmopen][data-ref=""]'); await type('[data-ch=cmtext]', 'Private thing'); await p.evaluate(() => document.querySelector('[data-ch=cmconf]').click());
  await go('#view [data-act=cmsave]'); ok(/Private thing/.test(await text('#view')) && /Confidential/.test(await text('#view')), 'a confidential comment is saved'); await shot('vault');
  const who = await get(() => st.vs); await role('hod'); await get(() => 0);
  ok(await get(() => commentsOn(Data.comments()[0].student).length === 0), 'a Head of Department does not see it');
  await role('ll'); await tab('vault'); await go(`#vlist [data-s=${who}]`, '#view [data-act=cmedit]'); await type('[data-ch=cmtext]', 'Changed'); await go('#view [data-act=cmsave]'); ok(await get(() => Data.comments()[0].text === 'Changed' && Data.comments()[0].conf === 1), 'a comment can be changed');
  await go('#view [data-act=cmdel]'); ok(await get(() => !Data.comments().length), 'a comment can be deleted');

  // support for a teacher: the note is private
  await role('hod'); await tab('ana'); await go('#view [data-act=openteacher]', '#drawer [data-act=suopen]', '#drawer [data-act=sutype]'); await type('[data-ch=sunote]', 'Between us'); await go('#drawer [data-act=susave]'); await shot('support');
  ok(/Between us/.test(await text('#drawer')), 'support is recorded'); ok(await get(() => { const s = Data.support(document.querySelector('#drawer [data-act=suopen]').dataset.t); st.role = 'll'; const h = supportPanel(s[0].to); st.who = 'T031'; const g = supportPanel(s[0].to); st.role = 'hod'; st.who = 'T080'; return !/Between us/.test(g); }), 'another leader does not see the note');
  await go('#drawer [data-act=close]');

  // a role someone picked for themselves waits for an admin
  await role('teacher'); await go('[data-act=menu]', '.menu [data-act=myroles]'); if (!await get(() => wp.hod)) await go('#view [data-act=wtog][data-v=hod]'); await go('#view [data-act=wsave]');
  ok(await get(() => st.role !== 'hod' && !me().roles.includes('Head of Department') && Data.rolesWaiting().length === 1), 'a self-picked Head of Department waits'); await go('[data-act=menu]'); await shot('waiting'); await go('[data-act=menu]');
  await role('slt'); await go('[data-act=menu]', '.menu [data-v=settings]', '#view [data-act=setsec][data-v=people]'); await shot('approve'); await go('#view [data-act=roleyes]');
  ok(await get(() => Data.staff('T012').roles.includes('Head of Department') && !Data.rolesWaiting().length), 'and works once approved');

  // school day times
  await go('#view [data-act=setsec][data-v=calendar]'); await type('[data-ch=ptime][data-k=P1][data-f=start]', '09:20', 'change'); ok(await get(() => periodTime('P1') === '09:20' && periodTime('P2') === '10:30'), 'period times can be changed');
  await type('[data-ch=llset]', '', 'change').catch(() => {}); await go('#view [data-act=setsec][data-v=people]'); await type('[data-ch=llset][data-k="7"]', '', 'change'); ok(await get(() => !llOf(7)), 'a year can have no Learning Leader');
  await tab('overview'); await tab('staff'); await tab('ana'); await tab('students'); ok(!p.errs.length, 'pages still work without one: ' + p.errs.join());

  // keyboard: open a student with Enter, close with Escape, and land back on the same row
  await role('ll'); await tab('students'); await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await p.focus('#view tr[data-act=openstu]'); await p.keyboard.press('Enter'); ok(await get(() => document.querySelector('#drawer').classList.contains('on') && document.querySelector('#drawer').contains(document.activeElement)), 'Enter opens the student');
  await p.keyboard.press('Escape'); ok(await get(() => document.activeElement.matches('#view tr[data-act=openstu]')), 'Escape goes back to the row');

  // conversation with someone not on the list
  await role('tutor'); await tab('form'); await go('#view [data-act=cvany]', '#modal [data-act=cv][data-k=topic]', '#modal [data-act=cv][data-k=outcome]', '#modal [data-act=cvsave]'); ok(await get(() => Data.conversations().slice(-1)[0].shortlist_id === '' && !document.querySelector('#modal.on')), 'a tutor can log a conversation with anyone in the form');
  ok(!p.errs.length, 'no errors: ' + p.errs.join(' | '));
  await p.context().close();
};
