"""Make test files shaped like Synergy's exports, from the dummy data (all people invented).

Run:  python3 tools/make_synergy_fixtures.py OUT_DIR [--with-id]
Writes into OUT_DIR:
  whole school TT.xlsx  "Period Timetable Mon:1" blocks, a column per year, class row then "TCH ROOM" row
  SS TT.xlsx            "General Student List": Full Name, Year Group, Reg Group, Class 1..26 (an Adno column with --with-id)
  staff list.xlsx       Staff Code, Full Name ("Mrs J Bloggs"), like Synergy's staff list
  Staff emails.txt      Outlook address list: "Jo Bloggs" <j.bloggs@…>; … with shared mailboxes and two odd addresses
  emails.json           staff id → the email the test signs in with
Reg groups are the year plus the tutor's code (7T065), like Synergy's 7ABB/MRM.
Used by tools/appscript_test.js; nothing here goes to the app.
"""
import csv, os, sys
from collections import defaultdict
from openpyxl import Workbook

src = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dummy-data')
out = sys.argv[1]; with_id = '--with-id' in sys.argv
os.makedirs(out, exist_ok=True)
rows = lambda n: list(csv.DictReader(open(os.path.join(src, n), encoding='utf-8')))
NB = '\xa0'

classes = {c['class_id']: c for c in rows('classes.csv')}
tt = rows('timetable.csv')
wb = Workbook(); ws = wb.active; ws.title = 'rpttemp'
years = [13, 12, 7, 8, 9, 10, 11]
for day in ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']:
    for p in range(1, 6):
        ws.append([]); ws.append([f'Period Timetable {day}:{p}']); ws.append(['as at 25/11/2026']); ws.append([])
        ws.append([None] + [f'Year {y}' for y in years])
        cols = defaultdict(list)
        for r in tt:
            if r['day'] == day and r['period'] == f'P{p}':
                c = classes[r['class_id']]; cols[int(c['year'])].append((c['class_code'] + NB, f"{r['staff_id']} {r['room']}{NB}"))
        n = max([len(v) for v in cols.values()] + [0])
        for i in range(n):
            ws.append([i + 1] + [cols[y][i][0] if i < len(cols[y]) else None for y in years])
            ws.append([None] + [cols[y][i][1] if i < len(cols[y]) else None for y in years])
wb.save(os.path.join(out, 'whole school TT.xlsx'))

forms = {f['form']: f for f in rows('forms.csv')}
members = defaultdict(list)
for r in rows('class_students.csv'): members[r['student_id']].append(classes[r['class_id']]['class_code'])
wb = Workbook(); ws = wb.active
ws.append(['General Student List as of 25/11/2026']); ws.append([])
ws.append((['Adno'] if with_id else []) + ['Full Name', 'Year Group', 'Reg Group'] + [f'Class {i}' for i in range(1, 27)])
for s in rows('students.csv'):
    reg = s['year'] + forms[s['form']]['tutor_id']
    ws.append((['A' + s['student_id'][1:]] if with_id else []) + [f"{s['last_name']}, {s['first_name']}", f"Year {s['year']}", reg] + members[s['student_id']])
wb.save(os.path.join(out, 'SS TT.xlsx'))

import json, re
wb = Workbook(); ws = wb.active
ws.append(['Staff Code', 'Full Name'])
seen = defaultdict(int); emails = {}; book = []
for i, s in enumerate(rows('staff.csv')):
    ws.append([s['staff_id'], f"{s['title']} {s['first_name'][0]} {s['last_name']}"])
    clean = lambda x: re.sub(r"[^a-z.'-]", '', x.lower())
    if i == 3: e = clean(s['first_name'] + '.' + s['last_name'])           # first.last: still matched
    elif i == 5: e = clean(s['first_name'] + s['last_name'][0])            # firstL: left for the admin
    else:
        e = clean(s['first_name'][0] + '.' + s['last_name']); seen[e] += 1
        e += str(seen[e]) if seen[e] > 1 else ''
    emails[s['staff_id']] = e + '@rainford.org.uk'
    book.append(f'"{s["first_name"]} {s["last_name"]}" <{emails[s["staff_id"]]}>')
wb.save(os.path.join(out, 'staff list.xlsx'))
book[10:10] = ['"Shared Inbox" <zz.sharedinbox@rainford.org.uk>', '"Demo Account" <zz.demoaccount@rainford.org.uk>']
open(os.path.join(out, 'Staff emails.txt'), 'w').write('; '.join(book))
json.dump(emails, open(os.path.join(out, 'emails.json'), 'w'))
print('wrote 4 files to', out)
