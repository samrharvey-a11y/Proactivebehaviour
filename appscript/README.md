# Behaviour tool: Apps Script version and set-up plan

This folder is the live version of the mock-up. The GitHub Pages mock-up (`index.html` + `data.js` in the repo root) is unchanged and keeps working: the live code only switches on when Apps Script serves the page.

```
Synergy ──(Power BI refresh, Basic auth)──▶ Power BI semantic models
   "Behaviour" (nightly, 8 tables)   "Behaviour today" (optional, 5 runs a day)
        │  Power Automate: Run a query → Create CSV table → Google Drive Create file
        ▼
Google Drive folder "Behaviour import" (private)   behaviour-<table>-<stamp>.csv + behaviour-manifest-<stamp>.csv
        │  Apps Script timers: 22:00 nightly, every 15 min in the day, 06:00 rebuild
        ▼
Google Sheet "Behaviour app data (private)"  ──▶  web app (staff sign in automatically)
   Codes, Lessons, WeeklyCounts, Students, Staff, Classes, ClassStudents, Timetable, Forms,
   Store (everything staff log), Contacts, IdMap
```

## Files

| File | What it does |
|---|---|
| `Config.gs` | The two set-up values, times, code list, and which column headings mean what |
| `Code.gs` | The web app: sign-in by school email, the page, saving and sharing what staff log, contacts, Settings → Data import buttons |
| `Import.gs` | Reads the Drive files: nightly import, daytime import, one-off history, set-up and timers |
| `Scope.gs` | Who sees what: cuts the page data and shared records down to each person's roles |
| `Payload.gs` | Turns the Sheet into the data the page reads (same shape as the mock-up's `data.js`), merges double lessons |
| `Sheet.gs` | Sheet helpers, dates, and `cleanRows_` / `normYear_` from the Attendance app |
| `Index.html` | The mock-up page. Made by `python3 tools/build_appscript.py`; don't edit it by hand |
| `appsscript.json` | Time zone and web app settings |

`tools/appscript_test.js` runs all of this in Node against the dummy data (`node tools/appscript_test.js`), with stand-ins for Google's services. It plays a first import, the history file, a normal night, a repeated night, a cut-short file and a week being frozen, and checks sign-in and permissions.

## What changed from the mock-up

- **Who can open it**: the web app is deployed for Rainford accounts only, and the server then sends nothing (no data, not even the app) unless the email looks like a staff address, `initial.lastname@rainford.org.uk` (`STAFF_EMAIL` in `Config.gs`), **and** is in Synergy's staff list. Student accounts (`R…@rainford.org.uk`) get a "Staff only" page. Every server call (saving, the minute-by-minute check, imports, contacts) checks the same thing.
- **Who sees what** (`Scope.gs`): teachers get the students they teach; tutors their forms; Learning Leaders their year; Heads of department the students in their department's classes; SLT and admins everything. Leaders also get classes with an open drop-in request they could pick up. Shared records (actions, follow-ups, concerns, comments, drop-ins, tutor notes) only go to people who can see that student or are named on the record. Plans and dismissed suggestions are personal. A student named on a record you can see comes with their name and form only, never codes, SEN or PP. Contacts go to Learning Leaders (their year), SLT and admins. In the dummy data a teacher's page data is about 140 KB instead of 930 KB.
- **Who you are**: the app matches the email to `staff.csv`. First visit shows the "What do you do?" screen. Learning Leaders and SLT are set by an admin in Settings → People.
- **What staff log** (actions, follow-ups, drop-ins, plans, comments, concerns, tutor conversations, roles, Settings) is saved to the Store tab instead of the browser. Each save sends only what changed; other people's changes reach open pages within a minute. "Seen" marks on the bell are per person.
- **Permissions on the server**: only admins can change Settings or upload contacts; people can only change their own roles; set-up and import functions only run for the owning account.
- **Contacts** go only to Learning Leaders, SLT and admins.
- **Now** is the real day and period. The period moves on by itself unless you picked one.
- **Tutor lists**: once a Learning Leader approves a week, that list is kept as approved, so it doesn't change when the next week's codes arrive.
- **Settings → Data import** (admins): folder, last import, row counts, errors, Test connection, Import now, timers on/off.
- A yellow line at the top appears only if the last import failed or is out of date, or a save hasn't gone through.
- The demo bar, Reset demo and Tablet view don't appear in the live app.

---

# Set-up plan, step by step

Do it in this order. Parts 1 and 2 are in Microsoft, 3 and 4 in Google.

## Part 1. Power BI: the "Behaviour" model (nightly)

1. In Power BI Desktop, start from the model that already reads Synergy for Attendance (Basic authentication to the data access feed), or **File → Save as** a copy called **Behaviour**.
2. Add one query per file below, named exactly as shown (they become the table names). Use Synergy's own IDs: the student's Synergy ID, the staff code, the class code such as `9Y/En3`. Column order doesn't matter; headings do.

   | Table | One row per | Columns | Rows to keep |
   |---|---|---|---|
   | **Codes** | student per lesson | date, period, class_id, student_id, staff_id, code, last_modified | last 21 days, codes other than 4 (L and N included) |
   | **Lessons** | lesson (class, date, period) | date, period, class_id, staff_id, room, students, n6, n5, n4, n3, n2, n1, n0, nL, nN | last 21 days |
   | **Timetable** | class per day and period | class_id, day, period, staff_id, room | this week's pattern |
   | **Classes** | class | class_id, subject, department, year, set, teacher_id, room | current |
   | **ClassStudents** | student in a class | class_id, student_id | current |
   | **Students** | student on roll | student_id, first_name, last_name, year, form, sen, pupil_premium | current |
   | **Staff** | member of staff | staff_id, title, first_name, last_name, email, department | current (email = school Google email) |
   | **Forms** | tutor per form | form, year, tutor_id, room | current (a form with two tutors = two rows) |

   How to build the two big ones in Power Query:
   - **Codes**: start from the register lesson-marks table. Keep date, period, class, student, the staff who took the register, the mark and its last-changed time. Add a filter step `= Table.SelectRows(Prev, each [date] >= Date.AddDays(DateTime.Date(DateTime.LocalNow()), -20) and [code] <> "4")`. Set **code** to type **Text** so L and N travel like 3 or 5.
   - **Lessons**: **Group By** date, period, class_id (and staff_id, room) with these aggregations: `students` = Count Rows; `n6` … `n0`, `nL`, `nN` = Count Rows where code equals that value (add the conditional columns first: `n5 = if [code] = "5" then 1 else 0`, then Sum). Same 21-day filter. Count 4s here: it's the only place they travel.
   - Don't merge double lessons in either: the app does it (P2+P3 and P4+P5 only).
   - Day can be Mon/Monday/1, period P1/Period 1/1, dates any ISO or dd/mm/yyyy, year 7 or Year 7. True/False, Yes/No or 1/0 for sen and pupil_premium.
3. **Publish** to the same workspace as Attendance. In the service: **Settings → Data source credentials** (Basic), **Scheduled refresh** on, daily at **20:30**. You need Build permission on the model for Power Automate.
4. **One-off history** (for go-live only, so trends work from day one). Add two more tables, refresh once, then delete them:
   - **HistoryWeekly**: week_start (the Monday), student_id, class_id, code, count, from 1 September to today, codes other than 4. Merge doubles first: add `LessonKey` = date & class_id & (if period = "P3" and the class is also timetabled P2 that day then "P2" else if period = "P5" and also P4 then "P4" else period); then Group By week_start, student_id, class_id, code with **count distinct LessonKey**.
   - **HistoryLessons**: the same columns as Lessons, from 1 September to today (no merging).

## Part 2. Power Automate

### Flow A: "Behaviour nightly" (copy of the Attendance flow)
1. Open the Attendance flow → **⋯ → Save As** → "Behaviour nightly".
2. **Recurrence**: Interval 1, Frequency Week, Monday to Friday, hour **21**, minute **30**, time zone (UTC+00:00) Dublin, Edinburgh, Lisbon, London.
3. **Initialize variable** `stamp` (String) = expression `convertFromUtc(utcNow(),'GMT Standard Time','yyyy-MM-dd-HHmm')`.
4. **Initialize variable** `manifest` (Array), empty.
5. For **each** of the 8 tables, add these four steps (rename the first one, for example "Query codes"):
   1. Power BI **Run a query against a dataset**: workspace, dataset **Behaviour**, query `EVALUATE 'Codes'`, **Include nulls: Yes**.
   2. Data Operation **Create CSV table**: From = **First table rows** of that step, Columns Automatic.
   3. Google Drive **Create file**: folder **/Behaviour import**, file name as an *expression* `concat('behaviour-codes-', variables('stamp'), '.csv')`, content = Output of Create CSV table.
   4. **Append to array variable** `manifest`, value as an expression: `json(concat('{"file":"codes","rows":', length(body('Query_codes')?['results']?[0]?['tables']?[0]?['rows']), '}'))`.

   The names for the 8 tables: `codes`, `lessons`, `timetable`, `classes`, `classstudents`, `students`, `staff`, `forms` (query `EVALUATE 'ClassStudents'` for classstudents, and so on).
6. **Last**: Create CSV table From = `variables('manifest')`, then Google Drive Create file `concat('behaviour-manifest-', variables('stamp'), '.csv')`. Because it runs after everything else, its existence means the set is complete, and its row counts catch a cut-short file.
7. **Test → Manually → Run**. Nine files should appear, headings like `Codes[date]` (the app strips the `Codes[ ]`).

### Flow B: "Behaviour history" (once, at go-live)
Same as one table of Flow A, run by hand, for **HistoryWeekly** → `behaviour-history-weekly-<stamp>.csv` and **HistoryLessons** → `behaviour-history-lessons-<stamp>.csv`. If HistoryWeekly is over 100,000 rows, split it by year group into several queries and Union them in Power Query first, or run the flow per term and import each (the app replaces any weeks it's given).

### Flow C (optional): "Behaviour today", codes after each period
1. In Power BI, save a small second model **Behaviour today** with two tables, **TodayCodes** and **TodayLessons**: the same queries as Codes and Lessons but filtered to `[date] = DateTime.Date(DateTime.LocalNow())`. Publish; no schedule of its own.
2. New flow. **Recurrence**: Week, Monday to Friday, hours **10, 11, 12, 14, 15**, minute **35** (after P1 to P5 end). That is 5 of the 8 refreshes a day Power BI Pro allows for this model; the nightly model keeps its own 8.
3. Power BI **Refresh a dataset** (Behaviour today) → **Delay** 10 minutes → `stamp` variable as above → `EVALUATE 'TodayCodes'` → Create CSV table → Create file `behaviour-today-codes-<stamp>.csv` → `EVALUATE 'TodayLessons'` → Create CSV table → Create file `behaviour-today-lessons-<stamp>.csv`.
4. The app checks every 15 minutes between 09:00 and 16:45 and swaps in today's codes. The nightly import rewrites today anyway.

### School settings (already done if the Attendance flow works)
Power BI tenant setting *Dataset Execute Queries REST API* on; Google Workspace trusts Microsoft Power Automate; the Google Drive connector allowed by the data policy.

## Part 3. Google Drive

1. Signed in as the school Google account that will own the app (yours), make a folder **Behaviour import** in **My Drive**. Don't share it with anyone: it holds pupil data.
2. In Flow A's Create file steps, sign in to Google Drive with that same account and pick that folder.
3. Copy the folder's link.

## Part 4. Apps Script

1. Go to **script.google.com → New project**, name it **Behaviour**.
2. **Project Settings → tick "Show appsscript.json"**, then paste in `appsscript.json` from this folder.
3. Add the script files (**+ → Script**): `Config`, `Code`, `Sheet`, `Import`, `Payload`, pasting each `.gs` file. Add **+ → HTML** named `Index` and paste `Index.html`. (Or use `clasp push` from this folder.)
4. In `Config.gs`, paste the folder link and your school email into `SETUP`. Save.
5. Pick **setup** in the function list and **Run**. Approve the permissions (Drive, Sheets, time-based triggers, your email). The log shows the new private Sheet's link and what it finds in the folder.
6. Run **testConnection**. Each file should show ✓, its row count and which heading matched which column. Fix any ✗ in Power BI and re-run Flow A.
7. Run **runFirstImport**. The log says how many codes, lessons, students and staff came in.
8. (Go-live) Run Flow B, then **runImportHistory**.
9. **Deploy → New deployment → Web app**. Execute as **Me**; Who has access **Anyone within Rainford High**. Copy the web app link.
10. Open the link. You'll see "What do you do?" first. Then **Settings**:
    - **Term dates**: this year's holidays and INSET days (imports, due dates and the weeks the app compares all use them).
    - **People**: a Learning Leader for each year, SLT, Heads of department, admins.
    - **Departments**, Lessons, Follow-ups, Form time and Rules as you want them.
    - **Contacts**: upload the student and parent contacts CSV.
11. Run **turnTimersOn** (or Settings → Data import → Turn timers on). That sets the nightly import at 22:00, the daytime check every 15 minutes, and a 06:00 rebuild so the week moves on.
12. Pilot with a handful of staff (one Learning Leader, one Head of Department, a few teachers and tutors) for a week before sharing the link with everyone.

**After any change to the page**: run `python3 tools/build_appscript.py`, paste the new `Index.html`, then **Deploy → Manage deployments → Edit → Version: New version → Deploy**. Saving without a new version changes nothing for staff (Deploy → Test deployments gives a `/dev` link that runs the latest code, for you only).

## Each night (what the import does)
1. Finds the newest set (by the stamp in the file names) that has a manifest. Skips it if it was already imported.
2. Reads each file, strips the byte order mark and the `Table[ ]` headings, finds columns by heading, tidies dates, periods, days, years and codes.
3. Stops and keeps yesterday's data if: a file is missing, a row count doesn't match the manifest, a code isn't 6, 5, 4, 3, 2, 1, 0, L or N, or there are under 60% of last night's codes (Import now accepts it anyway).
4. Freezes any week whose Monday has left the window into weekly counts, from the codes as they were before tonight, merging doubles first.
5. Replaces the 3-week codes, adds tonight's lessons to the year's lessons, replaces the reference tables.
6. Tidies files over 14 days old into the Drive bin, records the time and row counts, and rebuilds the page data.
Errors show in Settings → Data import and as a yellow line for everyone.

## Speed
- The page arrives with its data inside it: one request, no loading spinner. The data comes from the cache (in 90 KB pieces), not Drive, and is rebuilt after each import and at 06:00, never while someone waits (unless the 06:00 timer failed).
- Saving is instant on screen; the record goes to the server in the background (only what changed, batched), and is retried if the network drops.
- The minute-by-minute check reads a cached list of the last 15 minutes of changes, and returns straight away when nothing has been saved, so it doesn't read the Sheet.
- Saves touch only the Sheet rows that changed, in one block. Sheet reads use `getValues`. Settings, the staff email list and each person's scope are cached.
- `node tools/appscript_test.js` and a browser check: pages load in under 0.25 s once the HTML arrives; the slowest tab (Students for a Learning Leader) draws in about 0.1 s.

## Things to know
- A Head of a core subject (Maths, English, Science) covers nearly every student, and gets their codes in other subjects too, so "Same in other lessons" works.
- Staff who change roles at first sign-in aren't checked by an admin yet (still an open question).
- CSV downloads (parent mail merge, student file export) run inside Google's sandboxed frame: test them in the pilot.
- Students who leave drop out of the data the night after Synergy drops them.
- Size: a year of WeeklyCounts is about 130,000 rows and Lessons about 47,000; one Sheet lasts several years. The page data is about 1 MB.
