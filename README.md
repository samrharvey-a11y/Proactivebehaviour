# Rainford High · Behaviour (mock-up)

Clickable UI mock-up of the proactive behaviour tool. Static site for GitHub Pages; it will move to Google Apps Script later.
**All people and data are invented.**

Open `index.html` (works offline too). Use the dark bar at the top to switch profile (Teacher, Tutor, Learning Leader, Head of Department, SLT), pick a person, and change what "now" is. **Tablet view** (link in that bar, or `tablet.html`) shows the app in an iPad mini frame, upright or sideways.

## Files
| File | What it is |
|---|---|
| `index.html` | The whole app: styles, data layer and views |
| `tablet.html` | The app inside an iPad mini frame |
| `data.js` | Dummy data packed for the app (generated) |
| `tools/build_data.py` | Rebuilds `data.js` from `dummy-data/` (`python3 tools/build_data.py`) |
| `appscript/` | The Google Apps Script version and its set-up plan |
| `tools/build_appscript.py`, `tools/appscript_test.js` | Copy the page into `appscript/`, and test the Apps Script code against the dummy data in Node |
| `dummy-data/` | Simulated school data and its generator |

## Moving to Apps Script
The live version is in [`appscript/`](appscript/README.md), with the step-by-step set-up (Power BI, Power Automate, Drive, Apps Script).
Views only read data through the `Data` object at the top of the script in `index.html`; in Apps Script the server fills it with the same shapes
from the nightly Drive import, and what staff log is saved to a shared Google Sheet instead of the browser. That code only switches on when
Apps Script serves the page (`window.PBM_LIVE`), so this mock-up works exactly as before. After changing `index.html`, run
`python3 tools/build_appscript.py` to refresh `appscript/Index.html`, and `node tools/appscript_test.js` to test the import against the dummy data.

## Definitions used
- **Warnings** = codes 3, 2, 1 and 0. 4s are the default and never shown.
- **Change** = last 3 weeks against the 3 weeks before.
- **Class trend** = slope of warnings per lesson over 6 weeks, so one bad week doesn't flag a class.
- **Registers not changed** = share of lessons where every student stayed on 4.
- **Tutor list** = by default students with 6 or more warnings last week, up by 3 or more (and doubled) on the 2 weeks before, or improving (down by 3 or more and halved). Admins change the codes and numbers in **Settings**; lists still waiting for approval update straight away. The Learning Leader approves each week's list before tutors see it.
- **Settings** (admins only; tick **Admin** in the demo bar to try it): praise and sanction buttons, follow-up outcome buttons, senior staff "What was done?" buttons, default follow-up due date (4 working days), form-time topic and outcome options, tutor list rule, admins.
- **Drop-ins**: a teacher asks the Learning Leader or Head of Department if they're free that period, otherwise "anyone available", which any senior member of staff (LL, HoD, SLT) can pick up from Requests or Classes now.
- **Recording a visit**: from Requests (or Record a drop-in visit on a class) senior staff tick what was done, add a note and add follow-ups for named students in one pop-up. Follow-ups land in the teacher's Asked of you list.
- **Register reminder**: puts an "Update lesson codes on your registers" task in the teacher's Asked of you list and shows as Reminded, then Updated once they tick it off.
- **Class cards**: Counts (bars per code) or Summary (warnings per lesson, change, 5s per lesson, one stacked bar, 6-week line).
- **SLT**: Overview tab first (headline numbers, by year and by department, classes getting worse fastest, students rising most). **Staff actions** replaces Tutor lists for SLT: tutors' conversations done this week, Learning Leaders and Heads of department (drop-ins answered and recorded, tutor lists approved, concerns waiting, actions logged) and everyone's overdue follow-ups, furthest behind first.
- **Student panel** opens with what's been done: actions logged, follow-ups asked for (open, late, done) and concerns.
- **Teacher page**: Asked of you sits at the top as cards. Recently logged is ordered by when it was logged. The note box is always open. Drop-in requests can name students (selected students are added automatically).
- **Tutor view**: cards clear once a conversation is logged or a concern is passed to the Learning Leader (that counts as the conversation); finished ones are under "Done this week". Undo on the message.
- **Student vault** (LL, HoD for students taught in their department, SLT): search a student, then one timeline of incidents (removed/patrol), actions, requests and their replies, form time, concerns, drop-ins and comments, filterable. Comment on any entry or the whole file; Send a request to any member of staff.
- **Follow-up requests**: Who is split into Teachers of the student, Head of department and Pastoral (tutor, LL), plus anyone else. Picking a Head of department swaps the task buttons to department ones (speak to the class teacher, subject report and so on). Both lists are editable in Settings.
- **Plan** (replaces Requests for LL, HoD, SLT): a day strip (today plus the next 5 school days), the day's list to tick off, and suggestions to add: drop in on classes above expectations (1.25x the school rate), see the students rising most in action, meet the teacher once drop-ins have been tried and it has lasted 3+ weeks, then the HoD (or LL, for a HoD) if it lasts 5+ weeks or after meeting. Slots are picked where you are free and the class (or person) is on. Requests sit below.
- **Student vault** is the last tab; export a student's file as .csv or print / save as PDF.
- **Header** (Sam chose one row): logo, icon tabs (short labels on tablets, icon over label when upright) and an initials menu holding your name, the Teacher/Leader switch and Settings. A gold dot on the initials means a leader is in teacher mode.
- **Logging actions**: tap one or more praise or sanction buttons (they stay highlighted), add a note, then **Record**. Same in the class panel and the student Log an action panel.
- **Requests tied to a vault entry**: Comment → "Send as a request…" (or Send a request on the entry). The request sits under that entry; the teacher sees what it is about in Asked of you, and their reply appears under the entry, which shows Updated.
- **What happened**: a row above praise and sanctions (positive and negative incident types, editable in Settings). An incident can be recorded on its own. **Raise with** Learning Leader, Head of department or both: it lands in their Plan tab under Concerns and concerns and in the Student vault.
- **Plan**: "Add all to my plan" adds every suggestion, each in its own free slot.
- **Review fixes (Sam: "fix all")**: term dates and INSET days in Settings, and every due date, plan day and drop-in date skips them. Overdue is shown the same way everywhere. Teachers see today's five lessons above the lesson panel (whole week on demand). Classes with many removals or patrol calls are flagged and sorted first. "Asked to call home" gives the tutor a task. Actions are typed as praise, sanction, support or follow-up. Drop-in requests have a real date and expire. Duplicate staff names show their department. Raise with now includes the tutor. Tutor cards show where warnings come from. Tutor lists have a per-form limit with "also suggested", and sent lists stay sent. Plan puts waiting drop-ins first and folds dealt-with concerns. Analytics measures teachers on the classes in scope. Students has a "No actions yet" filter. Staff actions rows open what is outstanding, with a one-tap reminder, and SLT can approve tutor lists and deal with concerns for an absent Learning Leader. Overview tiles are clickable.
- **Settings sections**: Lessons, Follow-ups, Form time, Rules, Term dates, People. Every list can be renamed in place, reordered and added to with Enter. Rules covers every threshold the tool uses; People sets the Learning Leader for each year and the Head of each department.
- **Plan (Sam, 21 Dec)**: drop-in requests and teacher and tutor concerns can be added to the Plan. A concern joins a drop-in already planned in a class the student is in; otherwise it goes in the next lesson they are in when you are free. Anything missed moves to a Missed list with a Roll on button (and Roll all on) that finds the next sensible time. Same for Learning Leaders, Heads of department and SLT.
- **Consistently high (Sam, 21 Dec)**: third list in Analytics, next to Declining and Improving: classes above a set multiple of the school average for a set number of weeks running. Its levels, the teacher "Check in" levels and the list length are in Settings → Rules.
- **Departments (Sam, 21 Dec)**: Settings → Departments lets an admin add departments and move subjects between them (for example Drama and Music into Performing Arts). The imported department is the default; People then sets who heads each one, and that Head of Department sees the new department.
- **Real-scale data (21 Dec)**: dummy data regenerated to Sam's real November figures (about 0.2 warnings a lesson). Defaults recalibrated: removals flag at 3 in 3 weeks, getting worse at a slope of 0.1 a week, classes with fewer than 5 warnings ignored for trends, plan and consistently high, students to watch at 3+ warnings and up 2, tutor list at 3+ in a week or up 2 and doubled. Rates under 1 show two decimals. Rule values saved under the old scale are reset once.
- **Leadership review (Sam, 21 Dec)**: counts instead of tiny rates ("8 in 12 lessons, usually 3"); Analytics lists only classes and teachers that meet a rule, and says why a teacher is flagged. "Same students elsewhere" on flagged class cards, the class panel, Analytics and Plan reasons ("Mostly this lesson" or "Same in other lessons"). Student cards show what's been done (tutor list, spoken to, follow-up open, concern, nothing yet) on one shared chart scale. Students tab filters: warnings at least N, 5s at least N, and a Most 5s sort. Heads of department get "Students in <subject>". "Did it work?": warnings a week 2 weeks before and after each tutor conversation, follow-up and drop-in, rolled up on the SLT Overview, per tutor and LL in Staff actions, and per student.
- **Pill explanations:** every status pill and tag explains itself on hover (PC) or tap (tablet). The wording lives in `PILL_TIPS` in index.html.
- **Double lessons:** the register code is exported against both periods. The `Data` layer finds doubles from the timetable (same class, same day, P2–3 or P4–5 only) and counts each one once, under its first period, for warnings, removals, patrol, 5s, lesson counts and all-4s checks. Doubles show as "P2–3". Frozen weekly counts must be built after this step.
- **Drop-in visits in the vault:** a drop-in that named students shows in each named student's vault with who visited and what was done; follow-ups for those students sit under it.
- **Updates (bell):** anyone who raised a concern, asked for a drop-in or sent a follow-up sees what was done, by whom, and any follow-ups set. In-app only (no email).
- **First sign-in:** Apps Script knows who you are; on first use you pick what you do (class teacher, form tutor with one or more forms in any years, Learning Leader for a year, head of department or TLR holder for a department, SLT). Change it later under My roles. Mock: "First sign-in" in the demo bar.
- **Lates (L) and skipped lessons (N):** same register column as the codes, never counted as warnings. Student cards, Students filters and sorts, tutor list rule (Settings → Rules: lates and skips in the week, 0 = off), urgent "Skipped lesson" suggestion in the LL Plan, lates per class with the worst period, a panel in LL/HoD/SLT Analytics, and skipped lessons in the student vault.
- **Parent mail merge:** Analytics → Lates and skipped lessons has "Lates this week" and "Skipped this week" downloads (.csv, one row per parent with an email or mobile).
- **Contacts:** Settings → Contacts imports a student and parent contacts CSV (columns found by name, IDs matched on digits). The mock starts with dummy-data/contacts.csv.
- **Roles:** Learning Leaders and SLT are set by an admin in Settings → People; staff pick teacher, tutor (forms) and HoD/TLR themselves at first sign-in.
- **Phone:** under 600px wide the tabs move to a bottom bar, everything is one column, and wide tables scroll sideways. A teacher who selects students gets a "Log for N" button. phone.html shows it in a phone frame.
- **Less on screen (review, 21 Dec)**: every view leads with exceptions. Classes now shows only classes that need attention (the rest fold away). Students is a short table, "To watch" first, with extra filters under "More filters". Tutor lists is one table with one approve button. Analytics is three stacked panels. The Plan gives each item at most two buttons, folds suggestions into "Ideas", shows the slot each idea really gets, and hides finished requests. SLT Overview compares departments per 100 lessons and against their usual, with no sparklines. Staff actions lists only people with something outstanding. The student panel shows status, three numbers, what's been done and "Full history in the vault". Badges count only what needs action; pills show only when something is unusual. New settings: Classes now flag level (nowWatch) and Did it work? minimum (didMin).
- **Design rule (Sam)**: no explanatory text on pages. If a screen needs instructions, the design needs fixing.
- Attendance and patrol are handled by other teams and are out of scope.
