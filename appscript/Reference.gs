/* ---------- Timetables and staff list from Synergy's own exports ----------
   Dropped into the import folder whenever they change, as exported (.xlsx, .csv or a Google Sheet, any file name):
   - Whole-school timetable ("Period Timetable Mon:1" … "Fri:5" blocks, a column per year, each class row followed by
     a "TCH ROOM" row). Gives who teaches each class each period, the room, and so the doubles.
   - Student timetable ("General Student List": Full Name, Year Group, Reg Group, Class 1 … Class 26). Gives class lists.
     Not needed when the flow also sends behaviour-classlists-<stamp>.csv every night.
   - Staff list (Staff Code and Full Name "Mrs J Bloggs", or separate title/first/last name columns; email and department
     if it has them). Gives names, and with the emails, sign-in.
   - Staff emails: the Outlook address list pasted into a .txt file ("Jo Bloggs" <j.bloggs@…>; …), or a sheet with name and
     email columns. Matched to the staff list by first initial and surname; anyone left over is set up in Settings → Staff.
   The newest file of each kind is used. Admins can upload any of them in Settings → Data import, see what would change,
   and apply it straight away; otherwise the nightly import picks them up. Forms and tutors come from the reg group (7ABB/MRM = tutors ABB and MRM). */

/** Every row of a .csv, .xlsx or Google Sheet file, tidied. */
function readAnyRows_(file) {
  const t = file.getMimeType(), n = file.getName().toLowerCase();
  let rows;
  if (t === MimeType.GOOGLE_SHEETS) rows = SpreadsheetApp.openById(file.getId()).getSheets()[0].getDataRange().getDisplayValues();
  else if (/\.xlsx$/.test(n) || t === MimeType.MICROSOFT_EXCEL) rows = xlsxToRows_(file.getBlob());
  else if (/\.txt$/.test(n) || t === MimeType.PLAIN_TEXT) return [[file.getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/, '')]];
  else rows = Utilities.parseCsv(file.getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/, ''));
  return cleanRows_(rows);
}

/** First sheet of an .xlsx as rows of text, without converting it in Drive. */
function xlsxToRows_(blob) {
  const parts = {}; Utilities.unzip(blob.setContentType('application/zip')).forEach(b => parts[b.getName()] = b);
  const text = name => parts[name] ? parts[name].getDataAsString('UTF-8') : '';
  const unx = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCharCode(d)).replace(/&amp;/g, '&');
  const tval = xml => { let out = ''; xml.replace(/<t[^>]*>([\s\S]*?)<\/t>/g, (m, v) => { out += v; return m; }); return unx(out); };
  const shared = []; text('xl/sharedStrings.xml').replace(/<si>([\s\S]*?)<\/si>/g, (m, si) => { shared.push(tval(si)); return m; });
  let sheet = 'xl/worksheets/sheet1.xml';
  if (!parts[sheet]) sheet = Object.keys(parts).filter(k => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort()[0];
  const rows = [], col = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  text(sheet).replace(/<row([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, (m, rattrs, body) => {
    const rn = (rattrs.match(/\sr="(\d+)"/) || [])[1]; body = body || '';
    const r = []; let i = 0;
    body.replace(/<c\s([^>]*?)(\/>|>([\s\S]*?)<\/c>)/g, (m2, attrs, end, inner) => {
      const ref = (attrs.match(/r="([A-Z]+)\d+"/) || [])[1], type = (attrs.match(/t="(\w+)"/) || [])[1];
      const ci = ref ? col(ref) : i; i = ci + 1;
      let v = '';
      if (inner) {
        const vm = inner.match(/<v>([\s\S]*?)<\/v>/);
        if (type === 's') v = shared[Number(vm && vm[1])] || '';
        else if (type === 'inlineStr') v = tval(inner);
        else v = vm ? unx(vm[1]) : '';
      }
      r[ci] = v; return m2;
    });
    const at = rn ? Number(rn) - 1 : rows.length;
    while (rows.length < at) rows.push([]);
    rows[at] = Array.from(r, x => x == null ? '' : x);
    return m;
  });
  const w = Math.max(0, ...rows.map(r => r.length));
  return rows.map(r => { const x = r.slice(); while (x.length < w) x.push(''); return x; });
}

/** Which kind of export a file is, from what's in it (remembered by file id and version). */
function refKind_(rows) {
  const top = rows.slice(0, 8).map(r => r.join('|').toLowerCase());
  if (top.some(t => /period timetable/.test(t))) return 'wholett';
  if (top.some(t => /reg group/.test(t) && /class 1/.test(t))) return 'studenttt';
  const norm = h => String(h).toLowerCase().replace(/[^a-z0-9]/g, '');
  const has = (r, re) => r.some(h => re.test(norm(h)));
  if (rows.slice(0, 5).some(r => has(r, STAFF_COLS.staff_id) && (has(r, STAFF_COLS.full_name) || has(r, STAFF_COLS.last_name)))) return 'stafflist';
  if (rows.length === 1 && rows[0].length === 1 && /@[\w-]+\.[\w.]+/.test(rows[0][0])) return 'staffemails';
  if (rows.slice(0, 5).some(r => has(r, STAFF_COLS.email) && !has(r, STAFF_COLS.staff_id))) return 'staffemails';
  return '';
}
const REF_LABELS = { wholett: 'Whole-school timetable', studenttt: 'Student timetable', stafflist: 'Staff list', staffemails: 'Staff emails' };

/** The newest file of each kind in the folder: {wholett, studenttt, stafflist, staffemails} → {file, rows}. */
function referenceFiles_(namesOnly) {
  const p = props_(), known = JSON.parse(p.getProperty('REF_KINDS') || '{}'), seen = {}, out = {}, list = [];
  const it = folder_().getFiles();
  while (it.hasNext()) {
    const f = it.next(), n = f.getName();
    if (/^behaviour-/i.test(n) || /\.json$/i.test(n)) continue;
    if (!/\.(csv|xlsx|txt)$/i.test(n) && f.getMimeType() !== MimeType.GOOGLE_SHEETS) continue;
    list.push(f);
  }
  list.sort((a, b) => b.getLastUpdated() - a.getLastUpdated());
  list.forEach(f => {
    const key = f.getId() + '@' + f.getLastUpdated().getTime();
    let kind = known[key], rows = null;
    if (kind === undefined) { try { rows = readAnyRows_(f); kind = refKind_(rows); } catch (e) { kind = ''; } }
    seen[key] = kind;
    if (kind && !out[kind]) out[kind] = { file: f, rows: rows || (namesOnly ? null : readAnyRows_(f)) };
  });
  p.setProperty('REF_KINDS', JSON.stringify(seen));
  return out;
}

/** Whole-school timetable → [{class_id, day, period, staff_id, room, year}] for the years the app covers. */
function parseWholeTT_(rows) {
  const out = []; let day = null, period = null, years = null;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], a = String(r[0] || '');
    const m = a.match(/timetable\s+(\w{3})\w*\s*:\s*(\d)/i);
    if (m) { day = normDay_(m[1]); period = 'P' + m[2]; years = null; continue; }
    if (r.slice(1).some(c => /^year\s*\d+/i.test(c))) { years = r.map(c => yearNum_(c)); continue; }
    if (!day || !years || !/^\d+$/.test(a.trim())) continue;
    const under = rows[i + 1] || [];
    for (let j = 1; j < r.length; j++) {
      const cls = String(r[j] || '').trim(); if (!cls) continue;
      const y = years[j] || yearNum_((cls.match(/^\d+/) || [''])[0]);
      if (!YEARS_IN_APP.includes(y)) continue;
      const tr = String(under[j] || '').trim().split(/\s+/);
      out.push({ class_id: cls, day: day, period: period, staff_id: tr[0] || '', room: tr.slice(1).join(' '), year: y });
    }
  }
  return out;
}

/** Student timetable → class lists, matched to the attendance data's students by ID column if there is one, else by name and year. */
function parseStudentTT_(rows, students) {
  const norm = h => String(h).toLowerCase().replace(/[^a-z0-9]/g, '');
  const hi = rows.findIndex(r => r.some(c => norm(c) === 'reggroup') && r.some(c => norm(c) === 'class1'));
  if (hi < 0) throw new Error('Student timetable: can\'t find the Reg Group and Class 1 headings.');
  const h = rows[hi].map(norm), iId = h.findIndex(x => ID_COL.test(x)), iName = h.findIndex(x => /^(fullname|name|studentname)$/.test(x));
  const iYear = h.findIndex(x => /^(yeargroup|year)$/.test(x)), iReg = h.indexOf('reggroup'), cls = h.map((x, i) => /^class\d+$/.test(x) ? i : -1).filter(i => i >= 0);
  // name in any order ("Holt, Poppy" or "Poppy Holt") + year + reg group; then name + year if the reg group differs
  const nm = name => String(name).toLowerCase().replace(/[^a-z\s,'-]/g, ' ').split(/[\s,]+/).filter(Boolean).sort().join(' ');
  const byKey = {}, dup = {}, add = (k, id) => { if (byKey[k] && byKey[k] !== id) dup[k] = 1; byKey[k] = id; };
  students.forEach(s => { const n = nm(s.first_name + ' ' + s.last_name), y = yearNum_(s.year);
    add(n + '|' + y + '|' + String(s.form).toLowerCase(), s.student_id); add(n + '|' + y, s.student_id); });
  const key = r => { const n = nm(r[iName]), y = yearNum_(r[iYear]), k1 = n + '|' + y + '|' + String(iReg >= 0 ? r[iReg] : '').toLowerCase();
    return byKey[k1] && !dup[k1] ? k1 : n + '|' + y; };
  const ids = new Set(students.map(s => String(s.student_id))), byAdno = {};
  students.forEach(s => { if (s.adno) byAdno[String(s.adno).trim()] = s.student_id; });
  const out = []; let unmatched = 0, ambiguous = 0;
  rows.slice(hi + 1).forEach(r => {
    if (!r.some(c => c)) return;
    let id = iId >= 0 ? String(r[iId]).trim() : '';
    if (id && byAdno[id]) id = byAdno[id];
    if (!id || !ids.has(id)) {
      const k = key(r);
      if (dup[k]) { ambiguous++; return; }
      id = byKey[k] || '';
    }
    if (!id) { if (YEARS_IN_APP.includes(yearNum_(r[iYear]))) unmatched++; return; }
    cls.forEach(i => { const c = String(r[i] || '').trim(); if (c && /^\d/.test(c)) out.push({ class_id: c, student_id: id }); });
  });
  out.unmatched = unmatched; out.ambiguous = ambiguous; out.byId = iId >= 0;
  return out;
}

/** Tutors from the reg group: 7ABB/MRM → ABB and MRM. */
function tutorsOf_(form, staffIds) {
  return String(form).replace(/^\d+/, '').split('/').map(x => x.trim()).filter(x => staffIds.has(x));
}

const TITLES = /^(mr|mrs|miss|ms|mx|dr|prof|rev|sir)\.?$/i;

/** Staff list rows → staff objects. A Full Name like "Mrs J Bloggs" is split into title, initials and surname. */
function parseStaffList_(rows, label) {
  const norm = h => String(h).toLowerCase().replace(/[^a-z0-9]/g, '');
  const full = rows.slice(0, 5).some(r => r.some(h => STAFF_COLS.full_name.test(norm(h))) && !r.some(h => STAFF_COLS.last_name.test(norm(h))));
  return objects_(rows, STAFF_COLS, full ? ['staff_id', 'full_name'] : ['staff_id', 'last_name'], label).map(o => {
    if (o.full_name && !o.last_name) {
      const w = String(o.full_name).trim().split(/\s+/);
      if (w.length > 1 && TITLES.test(w[0])) o.title = o.title || w.shift().replace('.', '');
      const first = [];
      while (w.length > 1 && /^([A-Za-z]\.?){1,3}$/.test(w[0]) && w[0].length <= 4) first.push(w.shift());
      if (!first.length && w.length > 1) first.push(w.shift());
      o.first_name = o.first_name || first.join(' ');
      o.last_name = w.join(' ');
    }
    delete o.full_name;
    o.staff_id = String(o.staff_id || '').trim();
    return tidy_('staff', o);
  }).filter(o => o.staff_id);
}

/** Staff emails file → [{name, email}]. Either Outlook's pasted list ("Jo Bloggs" <j.bloggs@…>; …) or a sheet. */
function parseEmails_(rows) {
  if (rows.length === 1 && rows[0].length === 1) {
    const out = [], re = /"?([^"<>;,\n]*?)"?\s*<([^<>\s]+@[^<>\s]+)>|([\w.'+-]+@[\w-]+(?:\.[\w-]+)+)/g;
    let m; while ((m = re.exec(rows[0][0]))) out.push({ name: (m[1] || '').trim(), email: (m[2] || m[3]).toLowerCase() });
    return out;
  }
  return objects_(rows, { name: STAFF_COLS.full_name, first_name: STAFF_COLS.first_name, last_name: STAFF_COLS.last_name, email: STAFF_COLS.email }, ['email'], 'Staff emails')
    .map(r => ({ name: r.name || [r.first_name, r.last_name].filter(Boolean).join(' '), email: String(r.email).toLowerCase().trim() })).filter(r => /@/.test(r.email));
}

/** Gives staff without an email the one whose first initial and surname match, if exactly one does. Returns how many. */
function matchEmails_(staff, pairs) {
  const n = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
  const by = {}, add = (k, e) => (by[k] = by[k] || new Set()).add(e);
  pairs.forEach(p => {
    const w = p.name.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean);
    if (w.length >= 2) { add(n(w[0])[0] + '|' + n(w[w.length - 1]), p.email); add(n(w[0])[0] + '|' + n(w.slice(1).join('')), p.email); }
    const m = p.email.split('@')[0].match(/^([a-z])[a-z]*\.([a-z'-]+?)\d*$/i);
    if (m) add(m[1].toLowerCase() + '|' + n(m[2]), p.email);
  });
  const taken = new Set(staff.map(s => s.email).filter(Boolean));
  let matched = 0;
  staff.forEach(s => {
    if (s.email) return;
    const i = n(s.first_name)[0]; if (!i) return;
    for (const k of [i + '|' + n(s.last_name), i + '|' + n(String(s.last_name).split(/[\s-]+/).pop())]) {
      const set = by[k]; if (set && set.size === 1) { s.email = [...set][0]; matched++; break; }
    }
  });
  const cnt = {}; staff.forEach(s => { if (s.email) cnt[s.email] = (cnt[s.email] || 0) + 1; });
  staff.forEach(s => { if (s.email && cnt[s.email] > 1 && !taken.has(s.email)) { s.email = ''; matched--; } });
  return matched;
}

/** Works out Staff, Timetable, Classes, ClassStudents and Forms from the newest exports, without writing anything.
    A table is null when its file isn't there (the last one is kept). */
function computeReference_(students, codes) {
  const sets = listFiles_(), run = newest_(sets, ['manifest', 'classlists']), lists = run ? readClassLists_(sets[run].classlists) : null;
  const ref = referenceFiles_(), warnings = [], counts = {}, out = { files: {}, warnings: warnings, counts: counts };
  Object.keys(ref).forEach(k => out.files[k] = ref[k].file.getName() + ' (' + Utilities.formatDate(ref[k].file.getLastUpdated(), TZ, 'd MMM yyyy HH:mm') + ')');
  if (!ref.wholett) warnings.push('no whole-school timetable in the folder, kept the last one');
  if (!ref.studenttt && !lists) warnings.push('no student timetable in the folder, kept the last class lists');

  // staff: the list, emails matched from the emails file, then anything we knew before
  const oldStaff = readObjs_('Staff'), old = {}; oldStaff.forEach(r => old[r.staff_id] = r);
  let staff = null;
  if (ref.stafflist) {
    staff = parseStaffList_(ref.stafflist.rows, ref.stafflist.file.getName());
    if (!staff.length) throw new Error(ref.stafflist.file.getName() + ': no staff found under the Staff Code heading.');
  } else if (ref.staffemails) staff = oldStaff.map(r => Object.assign({}, r));
  else warnings.push('no staff list in the folder, kept the last one');
  if (staff) {
    if (ref.staffemails) {
      const pairs = parseEmails_(ref.staffemails.rows);
      out.emailsInFile = pairs.length; out.emailsMatched = matchEmails_(staff, pairs);
    }
    staff.forEach(s => { const o = old[s.staff_id]; if (!o) return;
      if (!s.email && o.email) s.email = o.email; if (!s.department && o.department) s.department = o.department; });
  }
  out.staff = staff;
  const staffNow = applyStaffEdits_(staff || oldStaff);
  counts.staff = staffNow.length;
  const noEmail = staffNow.filter(s => !s.email).length;
  if (noEmail) warnings.push(noEmail + ' staff have no email, so they can\'t sign in yet: add them in Settings → Staff');

  let tt = null;
  if (ref.wholett) {
    tt = parseWholeTT_(ref.wholett.rows);
    if (!tt.length) throw new Error(ref.wholett.file.getName() + ': no lessons found in the timetable.');
  }
  out.tt = tt; const ttNow = tt || readObjs_('Timetable');
  counts.timetable = ttNow.length;
  const known = new Set(staffNow.map(s => s.staff_id));
  const missing = [...new Set(ttNow.map(t => t.staff_id).filter(x => x && !known.has(x)))];
  if (missing.length) warnings.push(missing.length + ' teacher codes in the timetable aren\'t in the staff list (' + missing.slice(0, 5).join(', ') + '): add them in Settings → Staff');

  // classes: from the timetable; subject from the attendance data, else the class code; teacher and room = most often
  const oldC = {}; readObjs_('Classes').forEach(c => oldC[c.class_id] = c);
  const subj = {}; (codes || []).forEach(c => { if (c.subject) subj[c.class_id] = c.subject; });
  const tally = {}; ttNow.forEach(t => { const o = tally[t.class_id] = tally[t.class_id] || { t: {}, r: {}, y: t.year };
    if (t.staff_id) o.t[t.staff_id] = (o.t[t.staff_id] || 0) + 1; if (t.room) o.r[t.room] = (o.r[t.room] || 0) + 1; });
  // a class with codes but no timetable entry still counts: it has no teacher or room until the timetable has it
  const notInTT = {}; (codes || []).forEach(c => { if (!tally[c.class_id] && c.class_id && PERIODS.includes(c.period) && /^\d+/.test(c.class_id) && inYears_(c.class_id)) notInTT[c.class_id] = (notInTT[c.class_id] || 0) + 1; });
  const extra = Object.keys(notInTT); extra.forEach(c => tally[c] = { t: {}, r: {}, y: null });
  if (extra.length) warnings.push(extra.length + ' classes have codes but aren\'t in the timetable (' + extra.slice(0, 5).join(', ') + '): upload a newer whole-school timetable');
  const top = o => Object.keys(o).sort((a, b) => o[b] - o[a])[0] || '';
  out.classes = Object.keys(tally).sort().map(c => {
    const ab = (c.match(/\/([A-Za-z]{2})/) || [])[1] || '';
    const subject = subj[c] || (oldC[c] && oldC[c].subject) || SUBJECTS[ab] || ab || c;
    return { class_id: c, subject: subject, department: subject, year: String(tally[c].y || yearNum_((c.match(/^\d+/) || [''])[0]) || ''), set: c.split('/')[1] || '', teacher_id: top(tally[c].t), room: top(tally[c].r) };
  });
  counts.classes = out.classes.length;

  out.cs = null;
  const inTT = new Set(out.classes.map(c => c.class_id)), inApp = new Set(students.map(s => String(s.student_id)));
  if (lists) {
    out.cs = lists.filter(x => inTT.has(x.class_id) && inApp.has(String(x.student_id))).map(x => ({ class_id: x.class_id, student_id: x.student_id }));
  } else if (ref.studenttt) {
    const cs = parseStudentTT_(ref.studenttt.rows, students);
    out.cs = cs.filter(x => inTT.has(x.class_id));
    if (cs.unmatched) warnings.push(cs.unmatched + ' students in the student timetable didn\'t match the attendance data' + (cs.byId ? '' : ' by name and reg group (an ID column would fix this)'));
    if (cs.ambiguous) warnings.push(cs.ambiguous + ' students share a name and reg group with someone else, so their classes were skipped (an ID column would fix this)');
  }
  // anyone left without a class list, and any class that isn't in the timetable, is filled in from the codes
  const cs = out.cs || readObjs_('ClassStudents').map(x => ({ class_id: x.class_id, student_id: x.student_id })), has = {}, pair = {};
  cs.forEach(x => { has[x.student_id] = 1; pair[x.class_id + '|' + x.student_id] = 1; });
  const filled = {};
  (codes || []).forEach(c => {
    if (!inTT.has(c.class_id) || !inApp.has(String(c.student_id)) || (has[c.student_id] && !notInTT[c.class_id]) || pair[c.class_id + '|' + c.student_id]) return;
    pair[c.class_id + '|' + c.student_id] = 1; cs.push({ class_id: c.class_id, student_id: c.student_id }); if (!has[c.student_id]) filled[c.student_id] = 1;
  });
  if (Object.keys(filled).length) warnings.push(Object.keys(filled).length + ' students had no class list, so their classes come from their codes');
  if (out.cs || Object.keys(pair).length) { out.cs = cs; counts.classstudents = cs.length; }

  // forms and tutors from the reg groups
  const forms = {}; students.forEach(s => { if (!forms[s.form]) forms[s.form] = s.year; });
  out.forms = [];
  Object.keys(forms).sort().forEach(f => tutorsOf_(f, known).forEach(t => out.forms.push({ form: f, year: forms[f], tutor_id: t, room: '' })));
  counts.forms = out.forms.length;
  return out;
}

function writeReference_(r) {
  if (r.staff) { writeTab_('Staff', HEADS.staff, toRows_('staff', r.staff)); CacheService.getScriptCache().remove('staffEmails'); }
  if (r.tt) writeTab_('Timetable', HEADS.timetable, toRows_('timetable', r.tt));
  writeTab_('Classes', HEADS.classes, toRows_('classes', r.classes));
  if (r.cs) writeTab_('ClassStudents', HEADS.classstudents, toRows_('classstudents', r.cs));
  writeTab_('Forms', HEADS.forms, toRows_('forms', r.forms));
}

/** Nightly: rebuilds the reference tabs from the newest exports and tonight's students and codes. */
function buildReference_(students, codes) {
  const r = computeReference_(students, codes); writeReference_(r);
  return { warnings: r.warnings, counts: r.counts };
}

/** Settings → Data import → Check: what applying the newest exports would change, in plain words. */
function previewReference_() {
  const r = computeReference_(readObjs_('Students'), readObjs_('Codes')), lines = [];
  Object.keys(REF_LABELS).forEach(k => lines.push(REF_LABELS[k] + ': ' + (r.files[k] || 'none in the folder')));
  lines.push('');
  const diff = (a, b, key) => { const o = new Set(a.map(key)), n = new Set(b.map(key)); return [[...n].filter(x => !o.has(x)), [...o].filter(x => !n.has(x))]; };
  const few = a => a.length ? ': ' + a.slice(0, 8).join(', ') + (a.length > 8 ? ' …' : '') : '';
  if (r.staff) {
    const oldS = readObjs_('Staff'), oe = {}; oldS.forEach(s => oe[s.staff_id] = s.email);
    const [add, gone] = diff(oldS, r.staff, s => s.staff_id);
    const ch = r.staff.filter(s => oe[s.staff_id] !== undefined && oe[s.staff_id] !== s.email).length;
    lines.push('Staff: ' + r.staff.length + ' · ' + add.length + ' new' + few(add) + ' · ' + gone.length + ' gone' + few(gone) + ' · ' + ch + ' email changes');
    if (r.emailsInFile != null) lines.push('Emails: ' + r.emailsMatched + ' matched from ' + r.emailsInFile + ' addresses (shared mailboxes are left out)');
  } else lines.push('Staff: no change');
  if (r.tt) {
    const oldC = readObjs_('Classes'), ot = {}; oldC.forEach(c => ot[c.class_id] = c.teacher_id);
    const [add, gone] = diff(oldC, r.classes, c => c.class_id);
    const tch = r.classes.filter(c => ot[c.class_id] !== undefined && ot[c.class_id] !== c.teacher_id).length;
    lines.push('Timetable: ' + r.tt.length + ' lessons, ' + r.classes.length + ' classes · ' + add.length + ' new' + few(add) + ' · ' + gone.length + ' gone' + few(gone) + ' · ' + tch + ' change teacher');
  } else lines.push('Timetable: no change');
  if (r.cs) {
    const [add, gone] = diff(readObjs_('ClassStudents'), r.cs, x => x.class_id + '|' + x.student_id);
    lines.push('Class lists: ' + r.cs.length + ' places · ' + add.length + ' added · ' + gone.length + ' removed');
  } else lines.push('Class lists: no change');
  lines.push('Tutors: ' + r.forms.length + ' across ' + new Set(r.forms.map(f => f.form)).size + ' forms');
  if (r.warnings.length) { lines.push(''); r.warnings.forEach(w => lines.push('⚠ ' + w)); }
  return lines.join('\n');
}

/** No lessons file: count each timetabled lesson's codes. If the codes include 4s the counts are exact; if not,
    the class list size stands in for how many were on the register, and everyone without a code is counted as a 4. */
function lessonsFromCodes_(allCodes, from, to) {
  const tt = readObjs_('Timetable'), size = {}, hols = holidays_();
  readObjs_('ClassStudents').forEach(r => size[r.class_id] = (size[r.class_id] || 0) + 1);
  const has4 = allCodes.some(c => c.code === '4'), L = {};
  const k = (d, p, c) => d + '|' + p + '|' + c;
  if (!has4) {
    const slots = {}; tt.forEach(t => (slots[t.day] = slots[t.day] || []).push(t));
    for (let d = from; d <= to; d = addDays_(d, 1)) {
      if (!isSchoolDay_(d, hols)) continue;
      (slots[DAYS[dow_(d) - 1]] || []).forEach(t => { L[k(d, t.period, t.class_id)] = { date: d, period: t.period, class_id: t.class_id, staff_id: t.staff_id, room: t.room, students: size[t.class_id] || 0 }; });
    }
  }
  allCodes.forEach(c => {
    const o = L[k(c.date, c.period, c.class_id)] = L[k(c.date, c.period, c.class_id)] || { date: c.date, period: c.period, class_id: c.class_id, staff_id: c.staff_id || '', room: '', students: 0 };
    const f = 'n' + c.code; o[f] = (o[f] || 0) + 1; if (has4) o.students++;
  });
  return Object.keys(L).map(key => { const o = L[key];
    if (!has4) { const other = ['n6', 'n5', 'n3', 'n2', 'n1', 'n0', 'nL', 'nN'].reduce((a, f) => a + (o[f] || 0), 0); o.students = Math.max(o.students, other); o.n4 = o.students - other; }
    ['n6', 'n5', 'n4', 'n3', 'n2', 'n1', 'n0', 'nL', 'nN'].forEach(f => o[f] = o[f] || 0); return o; });
}
