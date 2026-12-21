# Dummy data for the behaviour tool mock-up

All people are invented. Regenerate any time with `python3 generate.py` (fixed seed, so same output).
Mock "now" is **Fri 18 Dec 2026, 11:45 (P3)**, so the class view has a current period to show.
Six school weeks: 9 Nov to 18 Dec 2026.

## Shape (matches the agreed import plan)
| File | Rows | What it is |
|---|---|---|
| `students.csv` | 1,500 | Y7 to Y11, 10 forms of 30 per year, band X/Y, SEN and PP flags |
| `staff.csv` | 86 | Department, roles (Teacher, Tutor + form, Learning Leader + year, Head of Department, SLT + title), home room |
| `forms.csv` | 50 | Each form's year, tutor and form room (form time 08:50 to 09:15) |
| `classes.csv` | 600 | Subject, year, set, teacher, room. English/Maths/Science set by ability, other subjects taught in forms |
| `class_students.csv` | 18,000 | Which students are in which class |
| `timetable.csv` | 1,250 | One-week timetable: class, day, period, teacher, room, `double` (first/second/blank). No teacher or room clashes |
| `periods.csv` | 8 | Form 08:50, P1 09:15, P2 10:30, P3 11:30, P4 13:15, P5 14:15 to 15:15 |
| `lesson_codes_raw.csv` | ~13k | **Last 3 weeks only, non-4 codes only.** One row per student per lesson, with `last_modified` (about 12% entered a day late) |
| `lesson_summary.csv` | 7,500 | One row per taught lesson, all 6 weeks: count of each code including 4s, `all_fours` flag |
| `weekly_code_counts.csv` | ~10k | Weeks 1 to 3 rolled up: week, student, class, code, count |
| `actions.csv` | ~800 | Logged actions (called home, seating plan changed, detention...) with optional note |
| `delegations.csv` | 60 | Actions delegated by LL/HoD/SLT to teachers, with due date and status |
| `dropin_requests.csv` | 30 | Teacher requests for a drop-in, to their LL or HoD, with status |
| `tutor_shortlist.csv` | ~115 | Weekly list of students for tutors to speak to, auto-picked from negative codes. Each row: reason, last week's negatives, previous 2-week average, change, and Learning Leader decision (`pending`, `approved`, `removed`, or `added_by_ll`) |
| `tutor_conversations.csv` | ~65 | Conversations tutors logged in form time for approved students: topic, outcome, note, follow-up |
| `contacts.csv` | 1,500 | Clearly fake student and parent contacts for mail merge: names, salutation, relationship, emails (@example.com) and mobiles (Ofcom drama range 07700 900xxx) |
| `meta.json` | | Code labels, action types, periods, school days, raw window dates |
| `answer_key.json` | | Hidden patterns, for checking the analytics. Not for the UI |

**Student location** = timetable + class_students: at any day/period you get class, teacher and room for every student.

## Calibration (Sam's real November figures, one year group, 3 weeks)
Real: worst students 12, 11, 11, 9, 8, 7, then 5s, 4s, 3s (19 students on 3 or more). Code totals 0: 4, 1: 24, 2: 64, 3: 84 (176 in all).
Simulated, last 3 weeks: about 150 to 210 warnings per year group (Year 8 the worst), about 18 to 33 students on 3 or more,
about 230 of 300 students on none. The mix is mostly 3s and 2s, with about 1 in 10 a removal and patrol calls rare.
School-wide that is about 0.2 warnings per lesson.

## Patterns built in (see answer_key.json)
- 2 struggling teachers (about 3 times the warnings per lesson, and they follow up less)
- 2 teachers who never change codes (100% all-4 registers) and 2 who rarely do (about 84%)
- 3 teachers generous with 5s, 2 strict ones, 1 teacher improving over the 6 weeks
- About 6% of classes declining week on week, 5% improving
- Students: 70% settled, 15% chatty, 8% concern, 4% declining, 3% improving
- P5, Fridays and Years 8 and 9 slightly worse

## Tutor shortlist rule (in meta.json, easy to change)
A student is picked for the following week if, in the week just gone, they had **3 or more warnings** (codes 3 to 0),
or their warnings **rose by 2 or more and at least doubled** against their average for the 2 weeks before.
Learning Leaders approve or remove each student, and can add their own, before the list goes to tutors.
- Weeks of 30 Nov, 7 Dec and 14 Dec: decided by the LL. Most conversations logged; some in the current week are still to do.
- Week of 4 Jan 2027 (built from w/c 14 Dec): **pending** LL approval, so the approval screen has something to show.

## L and N codes
`L` (late) and `N` (not in lesson, skipped) sit in the same `code` column as the behaviour codes, because the register
takes one value per lesson. `lesson_summary.csv` has `nL` and `nN` counts. Over 3 weeks, about 110 to 140 lates per year
group (most students none, about 20 school-wide on 5 or more), worst in P1 and P4 (after form and lunch).
About 50 students skip at least one lesson, mostly P4 and P5.

## Double lessons
Science and PE have one double a week in every year, and English has one in Years 10 and 11. A double is the same class in
back-to-back periods on one day (only ever P2+P3 or P4+P5). As in Synergy, the register is taken
once and the same code is copied into both periods, so every warning in a double appears **twice** in the import
(about 8% of warning rows). `lesson_summary.csv` marks these with `double_part` (1 or 2) and `double_with`
(the partner lesson). `lesson_codes_raw.csv` has no flag, like the real import. The app should find doubles from the
timetable (same class, same day, adjacent periods) and count each double once.
The calibration figures above are in import terms, duplicates included, like Sam's real figures.
`weekly_code_counts.csv` is the exception: older weeks are frozen by the nightly roll-up after doubles are merged, so each double counts once there. The tutor shortlist also counts each double once.

Attendance and patrol are run by other systems, so they are not simulated.
