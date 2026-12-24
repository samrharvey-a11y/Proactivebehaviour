/* ---------- Storage: one private Google Sheet, one tab per table ---------- */

function props_() { return PropertiesService.getScriptProperties(); }

function book_() {
  const id = props_().getProperty('SHEET_ID');
  if (!id) throw new Error('The app has not been set up yet. Run setup() in the Apps Script editor.');
  return SpreadsheetApp.openById(id);
}

function tab_(name, head) {
  const ss = book_();
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (head && sh.getLastRow() === 0) { sh.getRange(1, 1, 1, head.length).setNumberFormat('@').setValues([head]); sh.setFrozenRows(1); }
  return sh;
}

/** Reads a whole tab as text: {head:[...], rows:[[...]]}. */
function readTab_(name) {
  const sh = book_().getSheetByName(name);
  if (!sh || sh.getLastRow() < 1) return { head: [], rows: [] };
  // getValues is quicker than getDisplayValues; everything is stored as text, so only a hand-typed date needs turning back
  const v = sh.getRange(1, 1, sh.getLastRow(), Math.max(1, sh.getLastColumn())).getValues()
    .map(r => r.map(x => x instanceof Date ? Utilities.formatDate(x, TZ, 'yyyy-MM-dd') : String(x)));
  return { head: v[0], rows: v.slice(1).filter(r => r.some(x => x !== '')) };
}

/** Reads a tab as objects keyed by heading. */
function readObjs_(name) {
  const t = readTab_(name);
  return t.rows.map(r => { const o = {}; t.head.forEach((h, i) => o[h] = r[i]); return o; });
}

/** Replaces a whole tab. Everything is stored as plain text so IDs, dates and codes never change shape. */
function writeTab_(name, head, rows) {
  replaceRows_(tab_(name, head), 1, [head].concat(rows), head.length);
}

/** Puts `rows` in place of everything from startRow down. The new rows go in before the leftovers are cleared, so a Google
    error half way never leaves the tab empty. */
function replaceRows_(sh, startRow, rows, width) {
  const last = sh.getLastRow(), cols = sh.getLastColumn(), next = startRow + rows.length;
  if (rows.length) { writeRows_(sh, startRow, rows, width); SpreadsheetApp.flush(); }   // Google queues writes: make sure they are in
  if (last >= next) sh.getRange(next, 1, last - next + 1, cols).clearContent();
  if (cols > width) sh.getRange(startRow, width + 1, Math.max(last, next - 1) - startRow + 1, cols - width).clearContent();
}

function appendRows_(name, head, rows) {
  if (!rows.length) return;
  const sh = tab_(name, head);
  writeRows_(sh, sh.getLastRow() + 1, rows, head.length);
}

function writeRows_(sh, startRow, rows, width) {
  const CH = 20000;
  if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
  const need = startRow + rows.length - 1;
  if (sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
  for (let i = 0; i < rows.length; i += CH) {
    const part = rows.slice(i, i + CH).map(r => { const x = r.slice(0, width); while (x.length < width) x.push(''); return x.map(v => v == null ? '' : String(v)); });
    sh.getRange(startRow + i, 1, part.length, width).setNumberFormat('@').setValues(part);
  }
}

/* ---------- Dates ---------- */
function todayISO_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function nowHM_() { return Utilities.formatDate(new Date(), TZ, 'HH:mm'); }
function addDays_(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function dow_(iso) { return new Date(iso + 'T12:00:00Z').getUTCDay(); }            // 0 Sunday … 6 Saturday
function mondayOf_(iso) { const w = dow_(iso); return addDays_(iso, w === 0 ? -6 : 1 - w); }
function isHoliday_(iso, hols) { return (hols || []).some(h => iso >= h.from && iso <= (h.to || h.from)); }
function isSchoolDay_(iso, hols) { const w = dow_(iso); return w >= 1 && w <= 5 && !isHoliday_(iso, hols); }
function prettyDate_(iso) { return Utilities.formatDate(new Date(iso + 'T12:00:00Z'), TZ, 'EEE d MMM'); }
function prettyWhen_(d) { return Utilities.formatDate(d, TZ, 'HH:mm EEE d MMM'); }

/* ---------- Tidying values from Power BI ---------- */

/** Tidies every cell, and turns Power BI headings like "Codes[date]" into "date". (From the Attendance app.) */
function cleanRows_(rows) {
  rows = rows.map(r => r.map(v => v == null ? '' : String(v).replace(/\u00A0/g, ' ').replace(/^\uFEFF/, '').trim()));
  const h = rows.findIndex(r => r.some(v => /\[[^\]]+\]$/.test(v)));
  if (h >= 0 && h < 5) rows[h] = rows[h].map(v => { const m = v.match(/\[([^\]]+)\]$/); return m ? m[1] : v; });
  return rows;
}

/** "7", "Y7", "Yr 7" and "Year 7" all mean Year 7. (From the Attendance app.) */
function normYear_(v) {
  const t = String(v == null ? '' : v).trim(), m = t.match(/^(?:y|yr|year)?\s*(\d{1,2})$/i);
  return m ? 'Year ' + Number(m[1]) : t;
}
function yearNum_(v) { const m = normYear_(v).match(/^Year (\d+)$/); return m ? Number(m[1]) : null; }

function normDate_(v) {
  const t = String(v || '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return t;
}
function normPeriod_(v) {
  const t = String(v || '').trim(), m = t.match(/(\d)/);
  if (/^(form|reg|am|tut)/i.test(t)) return 'Form';
  return m ? 'P' + m[1] : t;
}
function normDay_(v) {
  const t = String(v || '').trim();
  if (/^[1-5]$/.test(t)) return DAYS[Number(t) - 1];
  const k = t.slice(0, 3).toLowerCase();
  return DAYS.find(d => d.toLowerCase() === k) || t;
}
function normCode_(v) { const t = String(v == null ? '' : v).trim().toUpperCase(); return /^\d+(\.0+)?$/.test(t) ? String(Number(t)) : t; }
/** SEN / PP flags: "Y", "Yes", "True", "1", "K - SEN Support", "E", "EHCP" are yes; blank, "N", "No", "False", "0", "None" are no. */
function yes_(v) { const t = String(v == null ? '' : v).replace(/[()\[\]]/g, '').trim(); return !!t && !/^(n|no|false|0|none|not\b|-)/i.test(t); }
