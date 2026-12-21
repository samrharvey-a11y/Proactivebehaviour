/* Opens the pages in a browser and visits every role, tab, Settings section and pop-up at PC, tablet and phone size.
   Fails on a script error, a page wider than the screen, or something clickable the keyboard can't reach.
   Then it uses the main features on the mock-up and checks what they save.

   node tools/pages_test.js                 the mock-up (index.html + data.js)
   node tools/pages_test.js <folder>        also every .html page in the folder (written by tools/appscript_year_test.js <folder>)
   Needs Playwright. SHOTS=<folder> keeps a picture of each screen. */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..'), mock = path.join(root, 'index.html'), dir = process.argv[2], shots = process.env.SHOTS;
const SIZES = [['pc', 1440, 900], ['tablet', 1024, 768], ['phone', 393, 852]];
/* a live page with no server behind it: every call is answered with nothing (tools/live_pages_test.js uses the real server code) */
const QUIET = `window.google={script:{run:(function chain(ok){ return new Proxy({},{get:(_,k)=>k==='withSuccessHandler'?f=>chain(f):k==='withFailureHandler'?()=>chain(ok):()=>setTimeout(()=>ok&&ok(k==='studentHistory'?{rows:[],incidents:[['2026-11-05','P2','9X/En5','1'],['2026-10-05','P3','gone/Xx1','N']]}:null),5)}); })()}};`;
let bad = 0, n = 0;
const ok = (cond, what) => { n++; if (!cond) { bad++; console.log('  FAIL  ' + what); } };

(async () => {
  const browser = await chromium.launch();
  async function open(file, w, h) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1200, isMobile: w < 600 });
    const p = await ctx.newPage(); p.errs = [];
    p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept());
    if (file !== mock) await p.addInitScript(QUIET); await p.goto('file://' + file); return p;
  }
  const click = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); if (!e) return false; e.click(); return true; }, sel);
  const all = (p, sel, k) => p.evaluate(([s, k]) => [...document.querySelectorAll(s)].map(e => e.dataset[k]), [sel, k]);
  async function look(p, where, size) {
    await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const r = await p.evaluate(() => {
      const wide = document.documentElement.scrollWidth - innerWidth, out = [];
      document.querySelectorAll('[data-act]').forEach(e => { if (e.id === 'scrim' || e.id === 'modal' || e.tagName === 'SUMMARY' || !e.offsetParent) return; if (e.tabIndex < 0 && !e.disabled) out.push(e.dataset.act); });
      const D = document.querySelector('#drawer.on'), M = document.querySelector('#modal.on .box');
      return { wide, out: [...new Set(out)], inner: [D && D.scrollWidth - D.clientWidth, M && M.scrollWidth - M.clientWidth].map(x => x || 0),
        text: /undefined|NaN|\[object|null\b/.exec(document.querySelector('#view').innerText + (D ? D.innerText : '') + (M ? M.innerText : '')) };
    });
    ok(!p.errs.length, `${where} (${size}): ${p.errs.splice(0).join(' | ')}`);
    ok(r.wide <= 1, `${where} (${size}): ${r.wide}px too wide`);
    ok(Math.max(...r.inner) <= 1, `${where} (${size}): pop-up ${Math.max(...r.inner)}px too wide`);
    ok(!r.out.length, `${where} (${size}): keyboard can't reach ${r.out.join(', ')}`);
    ok(!r.text, `${where} (${size}): shows "${r.text && r.text[0]}"`);
    if (shots) { fs.mkdirSync(shots, { recursive: true }); await p.screenshot({ path: path.join(shots, `${size}-${where.replace(/[^\w]+/g, '_')}.png`), fullPage: !/drawer|modal/.test(where) }); }
  }
  async function visit(p, who, size) {
    for (const t of await all(p, 'nav [data-act=tab]', 'v')) {
      await click(p, `nav [data-act=tab][data-v=${t}]`); await look(p, `${who} ${t}`, size);
      for (const [act, extra] of [['anaP', 1], ['anaT', 1], ['sgrp', 1], ['filt', 1], ['tlw', 1], ['ttopen', 0]])
        for (const v of extra ? await all(p, `#view [data-act=${act}]`, 'v') : (await all(p, `#view [data-act=${act}]`, 'act')).slice(0, 1)) {
          await click(p, `#view [data-act=${act}]${extra ? `[data-v="${v}"]` : ''}`); await look(p, `${who} ${t} ${act} ${v}`, size);
          if (act === 'sgrp') { await click(p, '#view [data-act=sopen]'); await look(p, `${who} ${t} ${v} open`, size); }
        }
      for (const act of ['openstu', 'openclass', 'openteacher', 'anylog', 'cvopen', 'vpick', 'dropreq']) {
        if (!await click(p, `#view [data-act=${act}]`)) continue; await look(p, `${who} ${t} ${act} drawer`, size);
        if (act === 'openstu') for (const a of ['delegate', 'quicklog', 'rpopen']) { await click(p, '#drawer [data-act=close]'); await click(p, `#view [data-act=openstu]`); if (await click(p, `#drawer [data-act=${a}]`)) { await look(p, `${who} ${t} ${a} drawer`, size); await click(p, '#modal [data-act=modalclose]'); } }
        if (act === 'openteacher') { if (await click(p, '#drawer [data-act=suopen]')) await look(p, `${who} ${t} support drawer`, size); }
        await click(p, '#drawer [data-act=close]');
      }
      await click(p, '#view [data-act=pick]'); if (t === 'lessons') { await look(p, `${who} ${t} log`, size); await click(p, '#view [data-act=pick]'); }
      if (await click(p, '#view [data-act=ocopen]')) { await click(p, '#modal [data-act=ocadd]'); await look(p, `${who} ${t} outcome modal`, size); await click(p, '#modal [data-act=modalclose]'); }
    }
    await click(p, '[data-act=bell]'); await look(p, `${who} bell`, size); await click(p, '[data-act=bell]');
    await click(p, '[data-act=menu]'); await look(p, `${who} menu`, size);
    if (await click(p, '.menu [data-act=tab][data-v=settings]'))
      for (const s of await all(p, '#view [data-act=setsec].on, #view .pagehead [data-act=setsec]', 'v')) { await click(p, `#view .pagehead [data-act=setsec][data-v=${s}]`); await look(p, `${who} settings ${s}`, size); }
    await click(p, '[data-act=menu]'); if (await click(p, '.menu [data-act=myroles]')) { await look(p, `${who} my roles`, size); await click(p, '#view [data-act=wcancel]'); }
  }

  const jobs = [];
  for (const [size, w, h] of SIZES) jobs.push(async () => {
    const p = await open(mock, w, h); await click(p, '[data-act=mockmin][data-v="0"]');
    for (const r of ['teacher', 'tutor', 'll', 'hod', 'slt']) { await click(p, `[data-act=role][data-v=${r}]`); await visit(p, r, size); }
    await p.context().close();
  });
  jobs.push(() => require('./pages_flows.js')({ open: () => open(mock, 1440, 900), click, ok }));
  if (dir) for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.html')).sort())
    for (const [size, w, h] of /slt|teacher/.test(f) ? SIZES : SIZES.slice(0, 1)) jobs.push(async () => { const p = await open(path.resolve(dir, f), w, h); await visit(p, f.replace('.html', ''), size); await p.context().close(); });
  await Promise.all([1, 2, 3, 4].map(async () => { while (jobs.length) await jobs.shift()(); }));
  await browser.close();
  console.log(bad ? `${bad} of ${n} checks failed` : `All ${n} checks passed`); process.exit(bad ? 1 : 0);
})();
