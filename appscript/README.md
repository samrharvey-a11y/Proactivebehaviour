# Behaviour tool: Apps Script version and set-up plan

This folder is the live version of the mock-up. The GitHub Pages mock-up (`index.html` + `data.js` in the repo root) is unchanged and keeps working: the live code only switches on when Apps Script serves the page.

```
Synergy ──(Power BI refresh, Basic auth)──▶ Power BI semantic models (attendance data)
   "Behaviour" (nightly: Codes, Lessons, Students)   "Behaviour today" (optional, 5 runs a day)
Synergy reports, exported when they change ─▶ whole-school timetable, student timetable, staff list (.xlsx), staff emails (.txt)
        (uploaded in Settings → Data import, or dropped in the folder)
        │  Power Automate: Run a query → Create CSV table → Google Drive Create file
        ▼
Google Drive folder "Behaviour import" (private)   behaviour-<table>-<stamp>.csv + behaviour-manifest-<stamp>.csv
        │  Apps Script timers: 22:00 nightly, every 15 min (day and late files), 06:00 rebuild
        ▼
Google Sheet "Behaviour app data (private)"  ──▶  web app (staff sign in automatically)
   Codes, Lessons, WeeklyCounts, Students, Staff, Classes, ClassStudents, Timetable, Forms,
   Store (everything staff log), Incidents (removals, patrol and skipped lessons, kept all year),
   Archive (finished records over 60 days old), Contacts, IdMap
```

## Files

| File | What it does |
|---|---|
| `Config.gs` | The two set-up values, times, code list, and which column headings mean what |
| `Code.gs` | The web app: sign-in by school email, the page, saving and sharing what staff log, contacts, Settings → Data import buttons |
| `Import.gs` | Reads the Drive files: nightly import, daytime import, one-off history, set-up and timers |
| `Reference.gs` | Reads Synergy's own exports (.xlsx/.csv/.txt): whole-school timetable, student timetable, staff list, staff emails; works out classes, class lists, forms and tutors; the "Check for changes" preview |
| `Scope.gs` | Who sees what: cuts the page data and shared records down to each person's roles |
| `Payload.gs` | Turns the Sheet into the data the page reads (same shape as the mock-up's `data.js`), merges double lessons |
| `Sheet.gs` | Sheet helpers, dates, and `cleanRows_` / `normYear_` from the Attendance app |
| `Index.html` | The mock-up page. Made by `python3 tools/build_appscript.py`; don't edit it by hand |
| `appsscript.json` | Time zone and web app settings |

### Tests

All run in Node with dummy data and stand-ins for Google's services. They need Python with `openpyxl` (`pip install openpyxl`); the page tests also need Playwright. GitHub runs all four on each pull request.

| Command | What it checks |
|---|---|
| `node tools/appscript_test.js` | Imports (first, normal, repeated, cut short, late), sign-in, permissions, who sees what |
| `node tools/appscript_year_test.js` | A dummy school year through real dates: Christmas, half term, the weeks after a holiday, the new year |
| `node tools/pages_test.js` | Every role, tab, Settings section and pop-up on PC, tablet and phone |
| `node tools/live_pages_test.js` | The live pages in a browser, talking to the real server code |

## What changed from the mock-up

- **Who can open it**: the web app is deployed for Rainford accounts only, and the server then sends nothing (no data, not even the app) unless the email is a `@rainford.org.uk` account **and** belongs to someone on the staff list (emails matched from the staff emails file, or set by an admin in Settings → Staff). Student accounts (`R<number>@rainford.org.uk`) always get a "Staff only" page, even if someone adds one to the staff list by mistake. Shared mailboxes aren't on the staff list, so they get "not set up". Every server call (saving, the minute-by-minute check, imports, contacts) checks the same thing.
- **Who sees what** (`Scope.gs`): teachers get the students they teach; tutors their forms; Learning Leaders their year; Heads of department the students in their department's classes; SLT and admins everything. Leaders also get classes with an open drop-in request they could pick up. Shared records (actions, follow-ups, concerns, comments, drop-ins, tutor notes) only go to people who can see that student or are named on the record. Plans and dismissed suggestions are personal. A student named on a record you can see comes with their name and form only, never codes, SEN or PP. Contacts go to Learning Leaders (their year), SLT and admins. In the dummy data a teacher's page data is about 140 KB instead of 930 KB.
- **Who you are**: the app matches the email to the staff list. First visit shows the "What do you do?" screen. Learning Leaders and SLT are set by an admin in Settings → People.
- **Roles staff pick themselves** (Tutor of a form, Head of department) wait for an admin: Settings → People → **Roles to approve**. A tutor whose code is already on the form in Synergy, and anyone an admin sets, needs no approval. Until then they see what a teacher sees.
- **Comments** can be marked confidential: only the writer, the student's Learning Leader and SLT get them. Notes about a member of staff go only to the people they concern.
- **What staff log** (actions, follow-ups, drop-ins, plans, comments, concerns, tutor conversations, roles, Settings) is saved to the Store tab instead of the browser. Each save sends only what changed; other people's changes reach open pages within a minute. "Seen" marks on the bell are per person.
- **Permissions on the server**: only admins can change Settings or upload contacts; people can only change their own roles, and only edit records they made, were sent or lead on; set-up and import functions only run for the owning account.
- **Contacts** go only to Learning Leaders, SLT and admins.
- **Now** is the real day and period. The period moves on by itself unless you picked one.
- **Tutor lists**: once a Learning Leader approves a week, that list is kept as approved, so it doesn't change when the next week's codes arrive.
- **Settings → Data import** (admins): folder, last import, row counts, errors, Test connection, Import now, timers on/off. **Timetables and staff**: which file is in use for each export, **Upload a file**, **Check for changes** (a plain-English preview: new and gone staff, email changes, new and gone classes, teacher changes, class list changes, anything that didn't match) and **Apply**. An uploaded file goes live at the next nightly import, or straight away with Apply, so don't upload next term's timetable early; a file that isn't one of the four exports is refused with the headings it needs.
- **Settings → Staff** (admins, also in the mock-up): every member of staff with code, name, department and email; filters for No email, Added and Removed; **Add staff**, **Edit** (title, names, email, department) and remove/restore. These changes sit on top of the imported list, so they survive the next staff list and take effect for sign-in straight away.
- **Backups** (Settings → Data import): the data sheet is copied every week into **Behaviour app backups (private)** and the last 8 are kept. **Back up now** makes one straight away. **Second owner** gives one colleague access to the sheet, the backups and the import folder.
- **Settings → New school year**: **Start new year** and the September routine as a tick list, each step with a button to the right Settings page.
- **Years 7 to 11 only** (`YEARS_IN_APP` in `Config.gs`): sixth formers, their codes and their classes are left out at import.
- A yellow line at the top appears only if the last import failed or is out of date, or a save hasn't gone through.
- The demo bar, Reset demo and Tablet view don't appear in the live app.

---

# Set-up plan, step by step

Do it in this order. Parts 1 and 2 are in Microsoft, 3 and 4 in Google.

## Part 1. Power BI: the "Behaviour" model (nightly)

Built in the browser (powerbi.com), straight from Synergy's data access feed. Synergy's two entities used: **GetAttendanceLessons** (StudentId, LastName, FirstName, Year, TutorGroup, Date, Period, Class, Code, Comment, MinutesLate: one row per student per lesson, 4s included) and **Students** (StudentId, Admission Number, FirstName, LastName, YearGroup, RegGroup, SEND, PP and more). Power Query does the filtering and counting, so each table the flow reads is well under Power Automate's 100,000-row limit. Paste each block whole; no M to write.

1. **Connect**: powerbi.com → **Create → Get data → OData**. URL: the Synergy data access address. Connection: **Create new connection**, **Basic** with the Synergy data access login, privacy **Organizational**. In the Navigator tick **GetAttendanceLessons** and **Students** → **Transform data**.
2. Rename them (right-click → Rename) **Attendance** and **StudentInfo**.
3. For each query below: **Home → Get data → Blank query**, rename it, **Home → Advanced editor**, replace everything with the block, **OK**.
4. Right-click **Attendance**, **StudentInfo** and **BehaviourBase** → untick **Enable load**. Codes, Lessons and Students stay loaded.

**BehaviourBase** (the last 21 days, Years 7 to 11):
```
let
    Source = Attendance,
    Since = Date.AddDays(Date.From(DateTime.LocalNow()), -20),
    Recent = Table.SelectRows(Source, each Date.From([Date]) >= Since),
    Kept = Table.SelectColumns(Recent, {"StudentId", "Year", "Date", "Period", "Class", "Code"}),
    Renamed = Table.RenameColumns(Kept, {{"StudentId", "id"}, {"Year", "year"}, {"Date", "date"}, {"Period", "period"}, {"Class", "class"}, {"Code", "lesson code"}}),
    Typed = Table.TransformColumns(Renamed, {
        {"id", each Text.From(_), type text}, {"year", each Text.From(_), type text}, {"date", each Date.From(_), type date},
        {"period", each Text.From(_), type text}, {"class", each Text.From(_), type text},
        {"lesson code", each Text.Upper(Text.Trim(Text.From(_ ?? ""))), type text}}),
    Years7to11 = Table.SelectRows(Typed, each List.Contains({"7", "8", "9", "10", "11"}, Text.Select([year] ?? "", {"0".."9"}))),
    BehaviourOnly = Table.SelectRows(Years7to11, each List.Contains({"6", "5", "4", "3", "2", "1", "0", "L", "N"}, [lesson code]))
in
    BehaviourOnly
```
The last step drops attendance marks (I, B, M and so on), so lessons count only students who were there. If the app is ever sent other marks it skips them and says so in Settings → Data import.

**Codes** (every code except 4):
```
let
    Source = BehaviourBase,
    Not4 = Table.SelectRows(Source, each [lesson code] <> "4" and [lesson code] <> ""),
    Codes = Table.SelectColumns(Not4, {"id", "date", "period", "class", "lesson code"})
in
    Codes
```
**Lessons** (one row per lesson, how many of each code, 4s included):
```
let
    Source = BehaviourBase,
    n = (t, c) => List.Count(List.Select(t[lesson code], each _ = c)),
    Lessons = Table.Group(Source, {"date", "period", "class"}, {
        {"students", each Table.RowCount(_), Int64.Type},
        {"n6", each n(_, "6"), Int64.Type}, {"n5", each n(_, "5"), Int64.Type}, {"n4", each n(_, "4"), Int64.Type},
        {"n3", each n(_, "3"), Int64.Type}, {"n2", each n(_, "2"), Int64.Type}, {"n1", each n(_, "1"), Int64.Type},
        {"n0", each n(_, "0"), Int64.Type}, {"nL", each n(_, "L"), Int64.Type}, {"nN", each n(_, "N"), Int64.Type}})
in
    Lessons
```
**Students** (Years 7 to 11 with a lesson in the last 3 weeks, with SEND, PP and the admission number):
```
let
    Source = StudentInfo,
    Kept = Table.SelectColumns(Source, {"StudentId", "Admission Number", "FirstName", "LastName", "YearGroup", "RegGroup", "SEND", "PP"}),
    Renamed = Table.RenameColumns(Kept, {{"StudentId", "id"}, {"Admission Number", "adno"}, {"FirstName", "first name"}, {"LastName", "last name"},
        {"YearGroup", "year"}, {"RegGroup", "tutor group"}, {"SEND", "sen"}, {"PP", "pp"}}),
    Typed = Table.TransformColumns(Renamed, {{"id", each Text.From(_), type text}, {"adno", each Text.From(_), type text},
        {"year", each Text.From(_), type text},
        {"sen", each if List.Contains({"E", "K"}, Text.Upper(Text.Trim(Text.From(_ ?? "")))) then "Y" else "", type text},
        {"pp", each if Text.Upper(Text.Trim(Text.From(_ ?? ""))) = "Y" then "Y" else "", type text}}),
    Years7to11 = Table.SelectRows(Typed, each List.Contains({"7", "8", "9", "10", "11"}, Text.Select([year] ?? "", {"0".."9"}))),
    Current = List.Buffer(List.Distinct(BehaviourBase[id])),
    OnRoll = Table.SelectRows(Years7to11, each List.Contains(Current, [id]))
in
    OnRoll
```
SEND codes E and K count as SEN; blank, (N) and M don't. PP is Y or blank. With the admission number in this table, an **Adno** column in the student timetable export matches every student exactly.

**ClassLists** (optional: who is in each class, sent every night, so a student who moves set shows up without a new student timetable):
```
let
    Since = Date.AddDays(Date.From(DateTime.LocalNow()), -20),
    Recent = Table.SelectRows(Attendance, each Date.From([Date]) >= Since and [Class] <> null),
    Kept = Table.SelectColumns(Recent, {"StudentId", "Date", "Class"}),
    Typed = Table.TransformColumns(Kept, {{"StudentId", each Text.From(_), type text}, {"Date", each Date.From(_), type date}, {"Class", each Text.From(_), type text}}),
    Newest = Table.Group(Typed, {"Class"}, {{"last", each List.Max([Date]), type date}}),
    Joined = Table.ExpandTableColumn(Table.NestedJoin(Typed, {"Class"}, Newest, {"Class"}, "n", JoinKind.Inner), "n", {"last"}),
    LastWeek = Table.SelectRows(Joined, each [Date] > Date.AddDays([last], -7)),
    ClassLists = Table.RenameColumns(Table.Distinct(Table.SelectColumns(LastWeek, {"Class", "StudentId"})), {{"Class", "class"}, {"StudentId", "id"}})
in
    ClassLists
```
It takes everyone on the class's register in its latest week, absent or not. To send it, add it to the flow in Part 3, step 5, as `behaviour-classlists-<stamp>.csv`. When it's there, the app uses it instead of the student timetable. This block hasn't been run against Synergy yet: check the row count looks right with **Test connection** first.

5. **Create a semantic model only**, name **Behaviour**, in the Attendance workspace. Then the model's **⋯ → Settings**: Data source credentials (the Basic connection) and **Scheduled refresh** daily at **20:30**. You need Build permission for Power Automate. To change a query later: open the model → **Open data model** → **Transform data**.
6. **If the web editor refuses**: workspace **New → Dataflow (Gen1) → Add new tables → OData**, same steps and blocks (on Pro, the helper queries must have load off, or they count as Premium-only computed tables), save as **Behaviour data**, refresh 20:00. Then **Create → Get data → Dataflows**, pick Codes, Lessons and Students → **Create a semantic model only** named **Behaviour**, refresh 20:30.
7. **Optional, codes after each period**: a second model **Behaviour today** made the same way, with BehaviourBase's `Recent` line changed to `each Date.From([Date]) = Date.From(DateTime.LocalNow())` and no Students. No scheduled refresh: the daytime flow refreshes it (Part 3, step 9).
8. **One-off history** (go-live only, so trends work from day one), in Behaviour, load on, then delete after the history flow has run:
   ```
   let
       Source = Table.SelectRows(Attendance, each List.Contains({"7", "8", "9", "10", "11"}, Text.Select(Text.From([Year] ?? ""), {"0".."9"}))),
       Typed = Table.TransformColumns(Table.SelectColumns(Source, {"StudentId", "Date", "Period", "Class", "Code"}),
           {{"StudentId", each Text.From(_), type text}, {"Date", each Date.From(_), type date}, {"Period", each Text.From(_), type text}, {"Code", each Text.Upper(Text.Trim(Text.From(_ ?? ""))), type text}}),
       Digits = (t) => Text.Select(t ?? "", {"0".."9"}),
       Firsts = Table.Distinct(Table.SelectRows(Table.AddColumn(Table.SelectColumns(Typed, {"Date", "Class", "Period"}), "p", each Digits([Period])), each [p] = "2" or [p] = "4"), {"Date", "Class", "p"}),
       Not4 = Table.SelectRows(Typed, each [Code] <> "4" and [Code] <> ""),
       WithP = Table.AddColumn(Not4, "p", each Digits([Period])),
       WithPrev = Table.AddColumn(WithP, "prev", each if [p] = "3" then "2" else if [p] = "5" then "4" else null),
       Joined = Table.NestedJoin(WithPrev, {"Date", "Class", "prev"}, Firsts, {"Date", "Class", "p"}, "d", JoinKind.LeftOuter),
       Keyed = Table.AddColumn(Joined, "slot", each if Table.RowCount([d]) > 0 then [prev] else [p]),
       Week = Table.AddColumn(Keyed, "week_start", each Date.StartOfWeek([Date], Day.Monday), type date),
       OneEach = Table.Distinct(Week, {"StudentId", "Date", "Class", "slot", "Code"}),
       Counted = Table.Group(OneEach, {"week_start", "StudentId", "Class", "Code"}, {{"count", each Table.RowCount(_), Int64.Type}})
   in
       Counted
   ```
   Name it **HistoryWeekly**.

## Part 2. Timetables and staff (when they change)

Export these from Synergy as they are, then in the app **Settings → Data import → Upload a file** (or drop them into the **Behaviour import** folder). **Check for changes** shows what would change; **Apply** makes it live straight away. The nightly import also uses the newest of each. Any file name and column order; extra columns are ignored. Do it whenever the timetable, class lists or staff change; no code or AI needed.

| Export | What the app takes from it |
|---|---|
| **Whole-school timetable** ("Period Timetable Mon:1" … "Fri:5", a column per year, each class with "TCH ROOM" under it) | who teaches each class each period, rooms, doubles, each class's main teacher. Years 7 to 11 only. |
| **Student timetable** ("General Student List": Full Name, Year Group, Reg Group, Class 1 … 26) | class lists. Matched to the attendance data by the student ID if the export has an Adno column, otherwise by name + reg group (name + year if the reg group differs). Anyone sharing both with another student is skipped and counted in the preview. |
| **Staff list** (Staff Code, Full Name like "Mrs J Bloggs"; or Title, First name, Surname; Email and Department if you have them) | who's who, and the allow-list for sign-in |
| **Staff emails**: in Outlook, open the all-staff group, select every address and paste into a .txt file (`"Jo Bloggs" <j.bloggs@rainford.org.uk>; …`), or a sheet with name and email columns | emails, matched to the staff list by first initial and surname (about 95% in Rainford's list). The rest show under **Settings → Staff → No email**, to set by hand once; that sticks. |

Forms and tutors come from the reg group: `7ABB/MRM` is tutored by ABB and MRM, `10BRN` by BRN. The class subject comes from the attendance data's subject column, or the class code (`9h/Ma1` → Maths) until it's seen. Subjects can be grouped into departments in Settings → Departments. A new member of staff who isn't on the staff list yet: **Settings → Staff → Add staff** (code, name, email, department).

## Part 3. Power Automate and Drive

1. Signed in as the school Google account that will own the app, make a folder **Behaviour import** in **My Drive**. Don't share it: it holds pupil data. Copy its link.
2. Open the Attendance flow → **⋯ → Save As** → "Behaviour nightly".
3. **Recurrence**: Interval 1, Frequency Week, Monday to Friday, hour **21**, minute **30**, time zone (UTC+00:00) Dublin, Edinburgh, Lisbon, London.
4. **Initialize variable** `stamp` (String) = expression `convertFromUtc(utcNow(),'GMT Standard Time','yyyy-MM-dd-HHmm')`, and **Initialize variable** `manifest` (Array), empty.
5. For **Codes**, **Lessons** and **Students**, four steps each (rename the first, for example "Query codes"):
   1. Power BI **Run a query against a dataset**: dataset **Behaviour**, query `EVALUATE 'Codes'` (then `'Lessons'`, `'Students'`), **Include nulls: Yes**.
   2. **Create CSV table**: From = **First table rows**, Columns Automatic.
   3. Google Drive **Create file**: folder **/Behaviour import** (signed in to Google as the owning account), file name as an *expression* `concat('behaviour-codes-', variables('stamp'), '.csv')`, content = Output of Create CSV table.
   4. **Append to array variable** `manifest`, value as an expression: `json(concat('{"file":"codes","rows":', length(body('Query_codes')?['results']?[0]?['tables']?[0]?['rows']), '}'))`.
6. **Last**: Create CSV table From = `variables('manifest')`, then Create file `concat('behaviour-manifest-', variables('stamp'), '.csv')`. It runs after everything else, so its existence means the set is complete, and its row counts catch a cut-short file.
7. **Test → Manually → Run**: `behaviour-codes-…`, `behaviour-lessons-…`, `behaviour-students-…` and `behaviour-manifest-…` should appear.
8. **History** (once): the same four steps for HistoryWeekly → `behaviour-history-weekly-<stamp>.csv` (and HistoryLessons → `behaviour-history-lessons-<stamp>.csv`), run by hand.
9. **Optional, codes after each period**: the **Behaviour today** model from Part 1, queried with `EVALUATE 'Codes'` (file `behaviour-today-codes-<stamp>.csv`) and `EVALUATE 'Lessons'` (`behaviour-today-lessons-<stamp>.csv`). A flow on Recurrence Mon–Fri, hours **10, 11, 12, 14, 15**, minute **35** → Power BI **Refresh a dataset** (Behaviour today) → **Delay** 10 minutes → `stamp` → then the four steps for each query. 5 of the 8 refreshes a day Power BI Pro allows this model. The app checks every 15 minutes, 09:00 to 16:45.
10. School settings (already done if the Attendance flow works): Power BI *Dataset Execute Queries REST API* on; Google Workspace trusts Power Automate; the Google Drive connector allowed by the data policy.

## Part 4. Apps Script

1. Go to **script.google.com → New project**, name it **Behaviour**.
2. **Project Settings → tick "Show appsscript.json"**, then paste in `appsscript.json` from this folder.
3. Add the script files (**+ → Script**): `Config`, `Code`, `Sheet`, `Import`, `Reference`, `Scope`, `Payload`, pasting each `.gs` file. Add **+ → HTML** named `Index` and paste `Index.html`. (Or use `clasp push` from this folder.)
4. In `Config.gs`, paste the folder link and your school email into `SETUP`. Save.
5. Pick **setup** in the function list and **Run**. Approve the permissions (Drive, Sheets, time-based triggers, your email). The log shows the new private Sheet's link and what it finds in the folder.
6. Put the four exports from Part 2 in the folder. Run **testConnection**. Each nightly file and each export should show ✓, with row counts and which heading matched which column. Fix any ✗ and run it again.
7. Run **runFirstImport**. The log says how many codes, lessons, students and staff came in.
8. (Go-live) Run the history flow, then **runImportHistory**.
9. **Deploy → New deployment → Web app**. Execute as **Me**; Who has access **Anyone within Rainford High**. Copy the web app link.
10. Open the link. You'll see "What do you do?" first. Then **Settings**:
    - **Term dates**: this year's holidays and INSET days, and the times of the school day (imports, due dates and the weeks the app compares all use them).
    - **Staff**: anyone under **No email** (the few whose address didn't match), new starters, leavers.
    - **People**: a Learning Leader for each year, SLT, Heads of department, admins. **Roles to approve** lists roles staff picked themselves.
    - **Departments**, Lessons, Follow-ups, Form time and Rules as you want them.
    - **Contacts**: upload the student and parent contacts CSV.
    - **Data import → Backups**: choose a second owner. The script itself is shared by hand: in the Apps Script editor, **Share** → add the same person as Editor.
11. Run **turnTimersOn** (or Settings → Data import → Turn timers on). That sets the nightly import at 22:00, the daytime check every 15 minutes, and a 06:00 rebuild so the week moves on.
12. Pilot with a handful of staff (one Learning Leader, one Head of Department, a few teachers and tutors) for a week before sharing the link with everyone.

**After any change to the page**: run `python3 tools/build_appscript.py`, paste the new `Index.html`, then **Deploy → Manage deployments → Edit → Version: New version → Deploy**. Saving without a new version changes nothing for staff (Deploy → Test deployments gives a `/dev` link that runs the latest code, for you only).

## Routine changes (no code, no AI)

| What changed | Where |
|---|---|
| Timetable, class lists | Settings → Data import → Upload a file → Check for changes → Apply |
| Staff list, new emails | the same, with the staff list and/or the staff emails file |
| One new starter, a wrong email, a leaver | Settings → Staff (Add staff / Edit / ✕) |
| Learning Leaders, SLT, admins | Settings → People |
| Subjects and departments | Settings → Departments |
| Contacts | Settings → Contacts → Import contacts |
| Holidays and INSET days | Settings → Term dates |
| Times of the school day | Settings → Term dates |
| A role someone picked | Settings → People → Roles to approve |
| Places | Settings → Lessons |
| Report types and targets, support types | Settings → Follow-ups |
| A copy of the data | Settings → Data import → Back up now |
| Codes, lists, thresholds, tutor rule | Settings → Lessons, Follow-ups, Form time, Rules |

If a file's headings are wrong the app says which headings it needs and which it found, and changes nothing.

## New school year (September)

The same list is in the app under **Settings → New school year**, with a button to each page and ticks you can clear for next year.

Press **Start new year** first. It saves a full copy of last year in the backups folder, then clears the codes, lesson counts and everyone's roles. Logged records move to the archive, so each student's history stays in the vault. Settings stay.

1. **Term dates**: add the new year's holidays and INSET days.
2. **Whole-school timetable**: upload, Check, Apply.
3. **Student timetable**: upload once classes are set, Check, Apply.
4. **Staff list and staff emails**: upload both, Check, Apply.
5. **Staff**: fix anyone under No email, add new starters, remove leavers.
6. **People**: a Learning Leader for each year, SLT, admins.
7. **Departments**: check each subject's department.
8. **Contacts**: import the new file.
9. **Data import → Test connection**: the attendance data has the new Year 7 and no Year 11 leavers. (Year 11 leave the app the night they leave the attendance data; nothing to delete.)
10. **Rules**: check the thresholds still suit.

Nothing in Power BI, Power Automate or Apps Script needs changing for a new year.

## Each night (what the import does)
1. Finds the newest set (by the stamp in the file names) that has a manifest. Skips it if it was already imported.
2. Reads each file, strips the byte order mark and the `Table[ ]` headings, finds columns by heading, tidies dates, periods, days, years and codes.
3. Stops and keeps yesterday's data if: a file is missing, a row count doesn't match the manifest, there are under 60% of the usual codes for each school day, or the newest codes are older than the ones already in the app (Import now accepts the last two anyway).
4. Keeps codes one by one for the last 8 school weeks (holidays don't count), using the earlier nights for days the file no longer covers. Older weeks become weekly counts, merging doubles first, and removals, patrol calls and skipped lessons keep their dates in Incidents.
5. Replaces the students (Years 7 to 11), then rebuilds the timetable, classes, class lists, staff and forms from the newest exports in the folder (keeping the last of any that's missing).
6. Replaces the codes from the file's first day on, and adds tonight's lessons (counted from the codes and timetable if there's no Lessons file) to the year's lessons.
7. Tidies nightly files over 14 days old into the Drive bin, records the time and row counts, and rebuilds the page data.
8. If the files come late, the 15-minute timer picks them up that evening or before school (05:30 to 08:45). A set that fails three times isn't tried again until a new one arrives.
9. Once a week, copies the data sheet to the backups folder.

Errors show in Settings → Data import and as a yellow line for admins. Everyone else only sees how old the codes are.

## Speed
- The page arrives with its data inside it: one request, no loading spinner. The data comes from the cache (in 90 KB pieces), not Drive, and is rebuilt after each import and at 06:00, never while someone waits (unless the 06:00 timer failed).
- Saving is instant on screen; the record goes to the server in the background (only what changed, batched), and is retried if the network drops.
- The minute-by-minute check reads a cached list of the last 15 minutes of changes, and returns straight away when nothing has been saved, so it doesn't read the Sheet.
- Saves touch only the Sheet rows that changed, in one block. Sheet reads use `getValues`. Settings, the staff email list and each person's scope are cached.
- `node tools/appscript_test.js` and a browser check: pages load in under 0.25 s once the HTML arrives; the slowest tab (Students for a Learning Leader) draws in about 0.1 s.

## Things to know
- A Head of a core subject (Maths, English, Science) covers nearly every student, and gets their codes in other subjects too, so "Same in other lessons" works.
- How long to keep records, backups and the archive is the school's decision; nothing in Archive or an end-of-year copy is deleted by the app.
- CSV downloads (parent mail merge, student file export) run inside Google's sandboxed frame: test them in the pilot.
- A page left open overnight asks for a reload the next day, so nothing is logged against yesterday.
- A holiday with no start date, or longer than 100 days, is ignored.
- A timetable or staff file that fails its check when uploaded isn't kept. One put straight into the Drive folder is, and stops the nightly import until it is removed.
- Students who leave drop out of the data the night after Synergy drops them.
- Size: a year of WeeklyCounts is about 130,000 rows and Lessons about 47,000; one Sheet lasts several years. The page data is about 1 MB.
