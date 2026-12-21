#!/usr/bin/env python3
"""Dummy data generator for the Rainford High behaviour tool mock-up.

All names are invented. Deterministic: same SEED -> same data.
Shapes follow the agreed import plan:
  * last 3 school weeks: raw lesson codes (non-4 only), one row per student per lesson
  * lesson_summary: one row per taught lesson, with the count of 4s
  * older weeks: weekly counts per student/class/code
Run:  python3 generate.py [output_dir]
"""
import csv, json, os, random, sys
from datetime import date, timedelta, datetime

SEED = 2026
rng = random.Random(SEED)
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- calendar
WEEKS = 6
LAST_DAY = date(2026, 12, 18)                     # last school day before "now"
FIRST_MON = LAST_DAY - timedelta(days=LAST_DAY.weekday()) - timedelta(weeks=WEEKS - 1)
DAYS = [FIRST_MON + timedelta(weeks=w, days=d) for w in range(WEEKS) for d in range(5)]
RAW_WEEKS = 3
RAW_FROM = FIRST_MON + timedelta(weeks=WEEKS - RAW_WEEKS)
MOCK_NOW = datetime(2026, 12, 18, 11, 45)         # Fri P3, for "current period" views
PERIODS = [
    {"period": "Form", "start": "08:50", "end": "09:15", "taught": False},
    {"period": "P1", "start": "09:15", "end": "10:15", "taught": True},
    {"period": "Break", "start": "10:15", "end": "10:30", "taught": False},
    {"period": "P2", "start": "10:30", "end": "11:30", "taught": True},
    {"period": "P3", "start": "11:30", "end": "12:30", "taught": True},
    {"period": "Lunch", "start": "12:30", "end": "13:15", "taught": False},
    {"period": "P4", "start": "13:15", "end": "14:15", "taught": True},
    {"period": "P5", "start": "14:15", "end": "15:15", "taught": True},
]
TAUGHT = [p["period"] for p in PERIODS if p["taught"]]
DAYNAMES = ["Mon", "Tue", "Wed", "Thu", "Fri"]
SLOTS = [(d, p) for d in DAYNAMES for p in TAUGHT]  # 25 per week

CODES = [
    {"code": 6, "label": "Toilet", "kind": "info"},
    {"code": 5, "label": "Amazing", "kind": "positive"},
    {"code": 4, "label": "Standard", "kind": "default"},
    {"code": 3, "label": "One warning", "kind": "negative"},
    {"code": 2, "label": "Two warnings", "kind": "negative"},
    {"code": 1, "label": "Three warnings, removed", "kind": "negative"},
    {"code": 0, "label": "Patrol called", "kind": "negative"},
    {"code": "L", "label": "Late", "kind": "attendance"},
    {"code": "N", "label": "Not in lesson (skipped)", "kind": "attendance"},
]
ACTION_TYPES = ["Called home", "Seating plan changed", "Detention set", "Restorative conversation",
                "Praise postcard", "Positive call home", "Moved within room", "Emailed parent",
                "Referred to Learning Leader", "Put on department report", "Spoke to tutor"]

# ---------------------------------------------------------------- names
FIRST = ("Olivia Amelia Isla Ava Mia Ivy Lily Isabella Rosie Sophia Grace Freya Willow Evie Ella Poppy "
         "Charlotte Florence Daisy Sienna Harper Ruby Alice Matilda Phoebe Millie Esme Ellie Erin Lucy "
         "Noah Oliver George Leo Arthur Oscar Harry Archie Jack Henry Charlie Freddie Theo Alfie Thomas "
         "Jacob Joshua Lucas William Isaac Max Ethan Mason Finley Reuben Logan Dylan Jamie Kai Toby "
         "Aisha Zara Hana Priya Amir Yusuf Ibrahim Ravi Mateo Kacper Zofia Nikola Chidi Tobi Ayo").split()
LAST = ("Ashworth Barker Birch Booth Bradshaw Brennan Cartwright Chadwick Clegg Crompton Dawson "
        "Eccles Fairclough Fletcher Gaskell Greenhalgh Hadfield Halliwell Hargreaves Heaton Holt "
        "Howarth Hulme Jolly Kershaw Lathom Leigh Lowe Marsden Mather Molyneux Nuttall Ogden Pilling "
        "Platt Prescott Rawlinson Riley Rimmer Rothwell Shaw Sharples Sutcliffe Tattersall Topping "
        "Unsworth Walmsley Whittle Wilcock Winstanley Worsley Yates Okafor Khan Patel Nowak Kowalski "
        "Ahmed Begum Silva Murphy Doyle Byrne").split()
def person():
    return rng.choice(FIRST), rng.choice(LAST)

# ---------------------------------------------------------------- departments / subjects
# subject: (department, lessons per week, set by ability?)
SUBJECTS = {
    "English":   ("English", 4, True),  "Maths": ("Maths", 4, True),
    "Science":   ("Science", 4, True),  "History": ("Humanities", 2, False),
    "Geography": ("Humanities", 2, False), "French": ("MFL", 2, False),
    "Computing": ("Computing", 1, False), "Art": ("Creative Arts", 1, False),
    "Music":     ("Creative Arts", 1, False), "PE": ("PE", 2, False),
    "RE":        ("Humanities", 1, False), "Drama": ("Creative Arts", 1, False),
}
assert sum(v[1] for v in SUBJECTS.values()) == 25
DEPTS = sorted({v[0] for v in SUBJECTS.values()})
SUBJ_CODE = {"English": "En", "Maths": "Ma", "Science": "Sc", "History": "Hi", "Geography": "Gg",
             "French": "Fr", "Computing": "Cp", "Art": "Ar", "Music": "Mu", "PE": "PE", "RE": "RE", "Drama": "Dr"}
ROOM_PREFIX = {"English": "E", "Maths": "M", "Science": "S", "Humanities": "H", "MFL": "L",
               "Computing": "C", "Creative Arts": "A", "PE": "G"}

YEARS = [7, 8, 9, 10, 11]
# Double lessons: same class in two back-to-back periods on one day. Synergy only takes ONE register code
# for a double and copies it into both periods, so each warning appears twice in the import.
DOUBLE_PAIRS = [("P2", "P3"), ("P4", "P5")]   # the only doubles Rainford runs (Sam, 21 Dec)
DOUBLES = {"Science": {7, 8, 9, 10, 11}, "PE": {7, 8, 9, 10, 11}, "English": {10, 11}}  # one double a week
FORM_LETTERS = "RAINFOPDHS"  # 10 forms per year, e.g. 7R, 7A ... (P replaces the second R; same sort order)
STUDENTS_PER_FORM = 30
# Chance of a warning (codes 3-0) per student per lesson, by hidden profile. Calibrated to Sam's real
# November figures: over 3 weeks the worst student in a year had ~12 warnings, ~19 students had 3+.
BASE_NEG = {"settled": 0.0007, "chatty": 0.005, "concern": 0.031, "declining": 0.008, "improving": 0.036}

# ---------------------------------------------------------------- students
students = []
sid = 1000
for y in YEARS:
    for fi, fl in enumerate(FORM_LETTERS):
        for _ in range(STUDENTS_PER_FORM):
            sid += 1
            f, l = person()
            # behaviour profile drives the simulation (exported for transparency, not for the UI)
            r = rng.random()
            profile = ("settled" if r < 0.70 else "chatty" if r < 0.85 else "concern" if r < 0.93
                       else "declining" if r < 0.97 else "improving")
            students.append({
                "student_id": f"S{sid}", "upn_mock": f"MOCK{sid:06d}", "first_name": f, "last_name": l,
                "year": y, "form": f"{y}{fl}", "band": "X" if fi < 5 else "Y",
                "sen": rng.random() < 0.14, "pupil_premium": rng.random() < 0.24,
                "_profile": profile, "_base": BASE_NEG[profile] * rng.uniform(0.7, 1.3) ** 3,  # cubed: long tail
                "_ability": rng.random(),
            })

# ---------------------------------------------------------------- classes
# Two bands per year (5 forms each). Each band has its own weekly grid.
classes, enrol = [], []
rng = random.Random(SEED + 10)   # own stream: timetable
grids = {}  # (year, band) -> {subject: [slots]}
dept_load = {}  # (dept, slot) -> classes running at once; balanced so staffing stays realistic
for y in YEARS:
    for band in "XY":
        free = SLOTS[:]
        grid, dbl = {}, {}
        for s, years_ in DOUBLES.items():
            if y not in years_:
                continue
            dept = SUBJECTS[s][0]
            pairs = [((d, a), (d, b)) for d in DAYNAMES for a, b in DOUBLE_PAIRS
                     if (d, a) in free and (d, b) in free]
            pr = min(pairs, key=lambda q: (dept_load.get((dept, q[0]), 0) + dept_load.get((dept, q[1]), 0), rng.random()))
            for t in pr:
                free.remove(t); dept_load[(dept, t)] = dept_load.get((dept, t), 0) + 5
            grid[s] = list(pr); dbl[s] = pr
        for s, (dept, n, _) in sorted(SUBJECTS.items(), key=lambda kv: -kv[1][1]):
            chosen = grid.get(s, [])[:]
            for _ in range(n - len(chosen)):
                used_days = {d for d, _ in chosen}
                cand = sorted(free, key=lambda t: (dept_load.get((dept, t), 0), t[0] in used_days, rng.random()))
                t = cand[0]; chosen.append(t); free.remove(t)
                dept_load[(dept, t)] = dept_load.get((dept, t), 0) + 5
            grid[s] = sorted(chosen, key=lambda t: (DAYNAMES.index(t[0]), TAUGHT.index(t[1])))
        grids[(y, band)] = grid
        band_students = [s for s in students if s["year"] == y and s["band"] == band]
        forms = sorted({s["form"] for s in band_students})
        for subj, (dept, n, setted) in SUBJECTS.items():
            if setted:
                ordered = sorted(band_students, key=lambda s: -s["_ability"])
                groups = [ordered[k * 30:(k + 1) * 30] for k in range(5)]
                names = [f"{y}{band}/{SUBJ_CODE[subj]}{k + 1}" for k in range(5)]
            else:
                groups = [[s for s in band_students if s["form"] == fm] for fm in forms]
                names = [f"{fm}/{SUBJ_CODE[subj]}" for fm in forms]
            for nm, g in zip(names, groups):
                cid = f"C{len(classes) + 1:04d}"
                classes.append({"class_id": cid, "class_code": nm, "subject": subj, "department": dept,
                                "year": y, "band": band, "set": nm.split("/")[1], "size": len(g),
                                "_slots": grid[subj], "_double": dbl.get(subj)})
                for s in g:
                    enrol.append({"class_id": cid, "student_id": s["student_id"]})

# ---------------------------------------------------------------- staff + teacher assignment
rng = random.Random(SEED + 20)   # own stream: staff, roles, teacher styles
staff = []
def new_staff(dept, role="Teacher", subject=None):
    f, l = person()
    title = rng.choice(["Mr", "Ms", "Mrs", "Miss", "Dr"])
    code = (f[0] + l[:2]).upper()
    while any(s["staff_code"] == code for s in staff):
        code = (f[0] + l[0] + rng.choice("ABCDEFGHJKLMNPRSTWXYZ")).upper()
    pre = ROOM_PREFIX.get(dept, "X")
    room_n = sum(1 for s in staff if s["department"] == dept) + 1
    st = {"staff_id": f"T{len(staff) + 1:03d}", "staff_code": code, "title": title, "first_name": f,
          "last_name": l, "display_name": f"{title} {l}", "department": dept, "main_subject": subject,
          "roles": [role] if role != "Teacher" else ["Teacher"], "year_responsibility": None,
          "home_room": f"{pre}{room_n:02d}" if dept != "PE" else ("Sports Hall" if room_n == 1 else f"Gym {room_n - 1}"),
          "_busy": set(), "_load": 0, "_style": "normal"}
    staff.append(st)
    return st

MAX_LOAD = 22
rng.shuffle(classes)  # spread teachers across years
for c in classes:
    pool = [t for t in staff if t["department"] == c["department"]
            and not (t["_busy"] & set(c["_slots"])) and t["_load"] + len(c["_slots"]) <= MAX_LOAD
            and (t["main_subject"] == c["subject"] or c["department"] in ("Humanities", "Creative Arts"))]
    t = max(pool, key=lambda t: (t["_load"], rng.random())) if pool else new_staff(c["department"], subject=c["subject"])
    t["_busy"] |= set(c["_slots"]); t["_load"] += len(c["_slots"])
    c["teacher_id"] = t["staff_id"]; c["room"] = t["home_room"]
classes.sort(key=lambda c: c["class_id"])

# roles: one HoD per dept, one Learning Leader per year (taken from teaching staff), SLT (light timetable)
for d in DEPTS:
    hod = rng.choice([t for t in staff if t["department"] == d and t["roles"] == ["Teacher"]])
    hod["roles"] = ["Teacher", "Head of Department"]
for y in YEARS:
    ll = rng.choice([t for t in staff if t["roles"] == ["Teacher"] and t["_load"] <= 20])
    ll["roles"] = ["Teacher", "Learning Leader"]; ll["year_responsibility"] = y
slt_titles = ["Headteacher", "Vice Principal (Behaviour)", "Assistant Head (Teaching & Learning)", "Assistant Head (KS4)"]
for i, ttl in enumerate(slt_titles):
    t = rng.choice([t for t in staff if t["roles"] == ["Teacher"]])
    t["roles"] = ["Teacher", "SLT"]; t["slt_title"] = ttl
for t in staff:
    t.setdefault("slt_title", None)

# teacher styles that the analytics should surface
teachers_by_load = [t for t in staff if t["roles"] == ["Teacher"] and t["_load"] >= 12]
rng.shuffle(teachers_by_load)
style_plan = [("struggling", 2), ("never_changes_codes", 2), ("rarely_changes_codes", 2),
              ("generous_5s", 3), ("strict", 2), ("improving_teacher", 1)]
for style, n in style_plan:
    for _ in range(n):
        teachers_by_load.pop()["_style"] = style

# class trends (a few classes declining or improving regardless of teacher)
for c in classes:
    r = rng.random()
    c["_trend"] = "declining" if r < 0.06 else "improving" if r < 0.11 else "flat"
    c["_base"] = rng.uniform(0.8, 1.25)

# ---------------------------------------------------------------- lesson code simulation
# L / N propensities (own stream). Most students are never late or missing; a few are often.
arng = random.Random(SEED + 40)
for s in students:
    r = arng.random()
    s["_late"] = 0.0015 if r < 0.72 else 0.008 if r < 0.93 else 0.03 * arng.uniform(0.6, 1.6)
    r = arng.random()
    s["_skip"] = 0.0 if r < 0.93 else 0.002 if r < 0.98 else 0.015 * arng.uniform(0.6, 1.6)
    if s["_profile"] == "concern":
        s["_late"] *= 2; s["_skip"] = max(s["_skip"], 0.003)
LATE_PERIOD = {"P1": 2.0, "P2": 0.6, "P3": 1.0, "P4": 1.6, "P5": 0.9}   # after form and after lunch worst
SKIP_PERIOD = {"P1": 0.8, "P2": 0.8, "P3": 1.0, "P4": 1.3, "P5": 1.5}
rng = random.Random(SEED + 30)   # own stream: lesson codes and everything after
stu = {s["student_id"]: s for s in students}
tch = {t["staff_id"]: t for t in staff}
class_students = {}
for e in enrol:
    class_students.setdefault(e["class_id"], []).append(e["student_id"])

def neg_code(severity):
    r = rng.random() ** (1 / severity)  # severity > 1 skews towards worse codes, stays below 1
    return 3 if r < 0.56 else 2 if r < 0.88 else 1 if r < 0.985 else 0  # matches real mix 84:64:24:4

raw_codes, lesson_summary, weekly, double_cache = [], [], {}, {}
lesson_seq = 0
for di, day in enumerate(DAYS):
    dname = DAYNAMES[day.weekday()]
    week_idx = di // 5
    progress = week_idx / (WEEKS - 1)          # 0 -> 1 across the six weeks
    for c in classes:
        for (sd, sp) in c["_slots"]:
            if sd != dname:
                continue
            lesson_seq += 1
            lesson_id = f"L{lesson_seq:06d}"
            t = tch[c["teacher_id"]]
            dpart = 0 if not c["_double"] else 1 if (sd, sp) == c["_double"][0] else 2 if (sd, sp) == c["_double"][1] else 0
            if dpart == 2:   # second half of a double: the one register code is copied into this period too
                first_id, first_rows, counts = double_cache.pop(c["class_id"])
                for row in first_rows:
                    if day >= RAW_FROM:
                        raw_codes.append({**row, "period": sp, "lesson_id": lesson_id})
                    # older weeks are frozen by the nightly roll-up AFTER doubles are merged, so no copy here
                lesson_summary.append({"lesson_id": lesson_id, "date": day.isoformat(), "day": dname, "period": sp,
                                       "class_id": c["class_id"], "staff_id": t["staff_id"], "room": c["room"],
                                       "students": len(class_students[c["class_id"]]),
                                       **{f"n{k}": counts[k] for k in (6, 5, 4, 3, 2, 1, 0, "L", "N")},
                                       "all_fours": counts[4] == len(class_students[c["class_id"]]),
                                       "raw_window": day >= RAW_FROM, "double_part": 2, "double_with": first_id})
                continue
            style = t["_style"]
            mult = c["_base"]
            if c["_trend"] == "declining": mult *= 0.4 + 2.6 * progress
            if c["_trend"] == "improving": mult *= 2.6 - 2.2 * progress
            if style == "struggling": mult *= 3.0
            if style == "strict": mult *= 1.6
            if style == "improving_teacher": mult *= 3.0 - 2.4 * progress
            if sp == "P5": mult *= 1.25
            if dname == "Fri": mult *= 1.1
            if c["year"] in (8, 9): mult *= 1.15
            # teachers who don't change codes: leave everyone on 4
            skip = style == "never_changes_codes" or (style == "rarely_changes_codes" and rng.random() < 0.8) \
                   or rng.random() < 0.04  # everyone forgets sometimes
            counts = {k: 0 for k in (6, 5, 4, 3, 2, 1, 0, "L", "N")}
            changed_late = rng.random() < 0.12
            rows_this = []
            # a double's register is taken at the end of the double
            end_p = c["_double"][1][1] if dpart == 1 else sp
            for sid_ in class_students[c["class_id"]]:
                s = stu[sid_]
                p = s["_base"]
                if s["_profile"] == "declining": p *= 0.3 + 5.0 * progress
                if s["_profile"] == "improving": p *= 1.5 - 1.3 * progress
                p_neg = min(0.85, p * mult)
                p_pos = (0.22 if style == "generous_5s" else 0.07) * (1.3 - min(p, 0.6))
                r = rng.random(); ra = arng.random()
                if skip:
                    code = 4
                elif ra < s["_skip"] * SKIP_PERIOD[sp]:
                    code = "N"
                elif ra < s["_skip"] * SKIP_PERIOD[sp] + s["_late"] * LATE_PERIOD[sp]:
                    code = "L"
                elif r < 0.015:
                    code = 6
                elif r < 0.015 + p_neg:
                    code = neg_code(1.0 + (0.3 if style == "struggling" else 0) + (0.3 if s["_profile"] == "concern" else 0))
                elif r < 0.015 + p_neg + p_pos:
                    code = 5
                else:
                    code = 4
                counts[code] += 1
                if code == 4:
                    continue
                hh, mm = next(p_["end"] for p_ in PERIODS if p_["period"] == end_p).split(":")
                entered = datetime(day.year, day.month, day.day, int(hh), int(mm)) + timedelta(minutes=rng.randint(-20, 90))
                if changed_late:
                    entered = entered + timedelta(days=1 if dname != "Fri" else 3, hours=rng.randint(-3, 2))
                row = {"date": day.isoformat(), "day": dname, "period": sp, "lesson_id": lesson_id,
                       "class_id": c["class_id"], "student_id": sid_, "staff_id": t["staff_id"],
                       "code": code, "last_modified": entered.isoformat(timespec="minutes")}
                rows_this.append(row)
                if day >= RAW_FROM:
                    raw_codes.append(row)
                else:
                    wk = (day - timedelta(days=day.weekday())).isoformat()
                    key = (wk, sid_, c["class_id"], code)
                    weekly[key] = weekly.get(key, 0) + 1
            lesson_summary.append({"lesson_id": lesson_id, "date": day.isoformat(), "day": dname, "period": sp,
                                   "class_id": c["class_id"], "staff_id": t["staff_id"], "room": c["room"],
                                   "students": len(class_students[c["class_id"]]),
                                   **{f"n{k}": counts[k] for k in (6, 5, 4, 3, 2, 1, 0, "L", "N")},
                                   "all_fours": counts[4] == len(class_students[c["class_id"]]),
                                   "raw_window": day >= RAW_FROM, "double_part": dpart, "double_with": ""})
            if dpart == 1:
                double_cache[c["class_id"]] = (lesson_id, rows_this, counts)
                lesson_summary[-1]["double_with"] = f"L{lesson_seq + 1:06d}?"  # filled in below

by_first = {r["double_with"]: r["lesson_id"] for r in lesson_summary if r["double_part"] == 2}
for r in lesson_summary:
    if r["double_part"] == 1:
        r["double_with"] = by_first[r["lesson_id"]]
raw_codes.sort(key=lambda r: (r["date"], TAUGHT.index(r["period"]), r["class_id"], r["student_id"]))

# ---------------------------------------------------------------- actions, delegations, drop-ins
def staff_name(tid): return tch[tid]["display_name"]
NOTES = {
    "Called home": ["Spoke to mum, supportive.", "Left voicemail, will try again.", "Dad will speak to them tonight.", ""],
    "Seating plan changed": ["Moved to front by window.", "Separated from friendship group.", ""],
    "Detention set": ["30 min Thursday.", "Lunchtime, refused work.", ""],
    "Restorative conversation": ["Agreed targets for next lesson.", "Apologised, good conversation."],
    "Praise postcard": ["Brilliant effort all week.", ""], "Positive call home": ["Huge turnaround this half term.", ""],
}
actions = []
recent_negs = [r for r in raw_codes if r["code"] in (0, 1, 2)]
rng.shuffle(recent_negs)
for r in recent_negs[:900]:
    if tch[r["staff_id"]]["_style"] == "struggling" and rng.random() < 0.7:
        continue  # struggling teachers follow up less
    a = rng.choice(["Called home", "Seating plan changed", "Detention set", "Restorative conversation",
                    "Emailed parent", "Moved within room", "Referred to Learning Leader", "Spoke to tutor"])
    actions.append({"action_id": f"A{len(actions) + 1:05d}", "date": r["date"], "period": r["period"],
                    "student_id": r["student_id"], "class_id": r["class_id"], "staff_id": r["staff_id"],
                    "action": a, "note": rng.choice(NOTES.get(a, [""])), "source": "teacher"})
for r in [r for r in raw_codes if r["code"] == 5][:350]:
    a = rng.choice(["Praise postcard", "Positive call home"])
    actions.append({"action_id": f"A{len(actions) + 1:05d}", "date": r["date"], "period": r["period"],
                    "student_id": r["student_id"], "class_id": r["class_id"], "staff_id": r["staff_id"],
                    "action": a, "note": rng.choice(NOTES[a]), "source": "teacher"})

leaders = [t for t in staff if len(t["roles"]) > 1]
delegations = []
DELEG = [("Call home about recent warnings", "Called home"), ("Update seating plan", "Seating plan changed"),
         ("Restorative conversation before next lesson", "Restorative conversation"),
         ("Positive call home to recognise improvement", "Positive call home"),
         ("Check in at start of next lesson", None), ("Set department detention", "Detention set")]
for i in range(60):
    frm = rng.choice(leaders)
    r = rng.choice(raw_codes)
    task, act = rng.choice(DELEG)
    d0 = date.fromisoformat(r["date"])
    status = rng.choices(["open", "done", "overdue"], [0.45, 0.4, 0.15])[0]
    delegations.append({"delegation_id": f"D{i + 1:04d}", "created": d0.isoformat(), "from_staff_id": frm["staff_id"],
                        "to_staff_id": r["staff_id"], "student_id": r["student_id"], "class_id": r["class_id"],
                        "task": task, "linked_action": act or "", "due": (d0 + timedelta(days=3)).isoformat(),
                        "status": status, "note": ""})
dropins = []
REASONS = ["Low-level disruption across the room", "Student refusing to follow instructions",
           "Support with new seating plan", "Group not settling after lunch", "Want a second pair of eyes on a student"]
for i in range(30):
    t = rng.choice([t for t in staff if t["_style"] in ("struggling", "strict", "normal")])
    my = [c for c in classes if c["teacher_id"] == t["staff_id"]]
    if not my: continue
    c = rng.choice(my); sd, sp = rng.choice(c["_slots"])
    target = next((l for l in staff if l["year_responsibility"] == c["year"]), None)
    if rng.random() < 0.4:
        target = next(l for l in staff if "Head of Department" in l["roles"] and l["department"] == c["department"])
    dropins.append({"request_id": f"R{i + 1:04d}", "requested": rng.choice(DAYS[-10:]).isoformat(),
                    "from_staff_id": t["staff_id"], "to_staff_id": target["staff_id"], "class_id": c["class_id"],
                    "day": sd, "period": sp, "room": c["room"], "reason": rng.choice(REASONS),
                    "status": rng.choices(["pending", "accepted", "completed", "declined"], [0.35, 0.25, 0.3, 0.1])[0]})

# ---------------------------------------------------------------- tutors + tutor conversations
# Uses its own RNG so adding this section leaves all data above unchanged.
trng = random.Random(SEED + 1)
forms_all = sorted({s["form"] for s in students}, key=lambda f: (int(f[:-1]), FORM_LETTERS.index(f[-1])))
tutor_pool = [t for t in staff if t["roles"] == ["Teacher"]]
trng.shuffle(tutor_pool)
form_tutor = {}
for f, t in zip(forms_all, tutor_pool):
    form_tutor[f] = t["staff_id"]
    t["roles"] = t["roles"] + ["Tutor"]; t["tutor_form"] = f
for t in staff:
    t.setdefault("tutor_form", None)
forms_out = [{"form": f, "year": int(f[:-1]), "tutor_id": form_tutor[f], "room": tch[form_tutor[f]]["home_room"],
              "students": sum(1 for s in students if s["form"] == f)} for f in forms_all]
ll_for_year = {t["year_responsibility"]: t["staff_id"] for t in staff if t["year_responsibility"]}

# negatives per student per week (all 6 weeks: raw rows for recent weeks, rollups for older)
week_starts = sorted({(d - timedelta(days=d.weekday())) for d in DAYS})
neg_week = {}
second_halves = {r["lesson_id"] for r in lesson_summary if r["double_part"] == 2}
for r in raw_codes:
    if r["code"] in (0, 1, 2, 3) and r["lesson_id"] not in second_halves:  # count each double once
        d = date.fromisoformat(r["date"]); wk = d - timedelta(days=d.weekday())
        neg_week[(r["student_id"], wk)] = neg_week.get((r["student_id"], wk), 0) + 1
for (wk, sid_, _, code), n in weekly.items():
    if code in (0, 1, 2, 3):
        k = (sid_, date.fromisoformat(wk)); neg_week[k] = neg_week.get(k, 0) + n

SHORTLIST_RULE = {"high_negatives": 3, "rising_by": 2, "rising_ratio": 2.0}
CONV_TOPICS = ["Check-in on recent warnings", "Talked through a difficult lesson", "Friendship issues",
               "Organisation and equipment", "Set a target for the week", "Praised improvement"]
CONV_OUTCOMES = ["Positive, agreed a target", "Student engaged, will monitor", "Reluctant to talk, try again",
                 "Concern passed to Learning Leader", "Asked to call home"]
shortlist, conversations = [], []
NEXT_TERM = date(2027, 1, 4)
for i, based_on in enumerate(week_starts):
    if i < 2:
        continue  # need two prior weeks to measure change
    for_week = based_on + timedelta(weeks=1) if based_on != week_starts[-1] else NEXT_TERM
    pending = based_on == week_starts[-1]
    for s in students:
        n = neg_week.get((s["student_id"], based_on), 0)
        prev = (neg_week.get((s["student_id"], week_starts[i - 1]), 0) + neg_week.get((s["student_id"], week_starts[i - 2]), 0)) / 2
        high = n >= SHORTLIST_RULE["high_negatives"]
        rising = n - prev >= SHORTLIST_RULE["rising_by"] and n >= SHORTLIST_RULE["rising_ratio"] * max(prev, 1)
        manual = not (high or rising) and n >= 2 and trng.random() < 0.08
        if not (high or rising or manual):
            continue
        reason = "added_by_ll" if manual else "both" if (high and rising) else "high_negatives" if high else "rising_negatives"
        status = "pending" if pending and not manual else \
            ("approved" if manual else trng.choices(["approved", "removed"], [0.85, 0.15])[0])
        if pending and manual: status = "approved"
        sl_id = f"TS{len(shortlist) + 1:05d}"
        decided = "" if status == "pending" else (for_week - timedelta(days=3)).isoformat()
        shortlist.append({"shortlist_id": sl_id, "for_week": for_week.isoformat(), "based_on_week": based_on.isoformat(),
                          "student_id": s["student_id"], "year": s["year"], "form": s["form"], "tutor_id": form_tutor[s["form"]],
                          "learning_leader_id": ll_for_year[s["year"]], "reason": reason, "negatives_last_week": n,
                          "negatives_prev_2wk_avg": round(prev, 1), "change": round(n - prev, 1), "status": status,
                          "decided_on": decided, "ll_note": trng.choice(["", "", "", "Already working with family"]) if status == "removed" else ""})
        if status != "approved" or for_week > LAST_DAY:
            continue
        # tutors log most approved conversations; some in the current week are still to do
        done_p = 0.55 if for_week == week_starts[-1] else 0.88
        if trng.random() > done_p:
            continue
        d = for_week + timedelta(days=trng.randint(0, 4 if for_week < week_starts[-1] else LAST_DAY.weekday()))
        outcome = trng.choice(CONV_OUTCOMES)
        conversations.append({"conversation_id": f"TC{len(conversations) + 1:05d}", "shortlist_id": sl_id,
                              "date": d.isoformat(), "period": "Form", "student_id": s["student_id"],
                              "tutor_id": form_tutor[s["form"]], "topic": trng.choice(CONV_TOPICS), "outcome": outcome,
                              "note": trng.choice(["", "", "Said lessons after lunch are hardest.", "Sitting next to a friend is a problem.",
                                                   "Things difficult at home, passed on to LL."]),
                              "follow_up": "Learning Leader" if "Learning Leader" in outcome else "Call home" if "call home" in outcome else ""})

# ---------------------------------------------------------------- student + parent contacts (clearly fake)
# Emails use the reserved example.com domain; phones use Ofcom's drama range 07700 900000-900999.
krng = random.Random(SEED + 50)
contacts = []
PARENT_FIRST = ("Sarah Claire Lisa Emma Rachel Joanne Nicola Gemma Kelly Laura Amy Helen Paul Mark Lee "
                "Darren Craig Gary Andrew Steven Jonathan Daniel Michael Imran Tariq Anita Agnieszka Tomasz").split()
for s in students:
    p1_last = s["last_name"] if krng.random() < 0.8 else krng.choice(LAST)
    p1 = (krng.choice(["Mrs", "Ms", "Mr", "Miss"]), krng.choice(PARENT_FIRST), p1_last)
    has2 = krng.random() < 0.55
    p2 = (krng.choice(["Mr", "Mrs", "Ms"]), krng.choice(PARENT_FIRST), s["last_name"] if krng.random() < 0.7 else krng.choice(LAST)) if has2 else None
    def mail(fn, ln): return f"{fn}.{ln}{krng.randint(1, 99)}@example.com".lower()
    def phone(): return f"07700 900{krng.randint(0, 999):03d}"
    contacts.append({
        "student_id": s["student_id"], "student_name": f'{s["first_name"]} {s["last_name"]}', "year": s["year"], "form": s["form"],
        "student_email": f'{s["first_name"][0]}{s["last_name"]}{s["student_id"][1:]}@students.example.com'.lower(),
        "parent1_title": p1[0], "parent1_first_name": p1[1], "parent1_last_name": p1[2],
        "parent1_relationship": {"Mrs": "Mother", "Ms": "Mother", "Miss": "Mother", "Mr": "Father"}[p1[0]] if krng.random() < 0.92 else "Carer",
        "parent1_email": mail(p1[1], p1[2]), "parent1_mobile": phone(),
        "parent1_salutation": f"{p1[0]} {p1[2]}",
        "parent2_title": p2[0] if p2 else "", "parent2_first_name": p2[1] if p2 else "", "parent2_last_name": p2[2] if p2 else "",
        "parent2_email": mail(p2[1], p2[2]) if p2 and krng.random() < 0.8 else "", "parent2_mobile": phone() if p2 else "",
        "priority_contact": 1, "lives_with": "Both" if has2 and krng.random() < 0.7 else "Parent 1",
    })

# ---------------------------------------------------------------- write
def write_csv(name, rows, fields=None):
    fields = fields or [k for k in rows[0] if not k.startswith("_")]
    with open(os.path.join(OUT, name), "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=fields, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow({k: (";".join(v) if isinstance(v, list) else v) for k, v in r.items() if k in fields})

timetable = [{"class_id": c["class_id"], "day": d, "period": p, "staff_id": c["teacher_id"], "room": c["room"],
              "double": ("first" if (d, p) == c["_double"][0] else "second") if c["_double"] and (d, p) in c["_double"] else ""}
             for c in classes for (d, p) in c["_slots"]]
write_csv("students.csv", students)
write_csv("staff.csv", staff, ["staff_id", "staff_code", "title", "first_name", "last_name", "display_name",
                               "department", "main_subject", "roles", "year_responsibility", "slt_title", "tutor_form", "home_room"])
write_csv("classes.csv", classes, ["class_id", "class_code", "subject", "department", "year", "band", "set",
                                   "size", "teacher_id", "room"])
write_csv("class_students.csv", enrol)
write_csv("timetable.csv", timetable)
write_csv("periods.csv", PERIODS)
write_csv("lesson_codes_raw.csv", raw_codes)
write_csv("lesson_summary.csv", lesson_summary)
write_csv("weekly_code_counts.csv", [{"week_start": k[0], "student_id": k[1], "class_id": k[2], "code": k[3], "count": v}
                                     for k, v in sorted(weekly.items(), key=lambda kv: (kv[0][:3], str(kv[0][3])))])
write_csv("actions.csv", actions)
write_csv("delegations.csv", delegations)
write_csv("dropin_requests.csv", dropins)
write_csv("forms.csv", forms_out)
write_csv("contacts.csv", contacts)
write_csv("tutor_shortlist.csv", shortlist)
write_csv("tutor_conversations.csv", conversations)

answer_key = {
    "note": "Hidden patterns built into the simulation, so you can check the analytics find them. Not for the UI.",
    "teachers": {t["staff_id"]: {"name": t["display_name"], "style": t["_style"], "department": t["department"]}
                 for t in staff if t["_style"] != "normal"},
    "classes": {c["class_id"]: {"code": c["class_code"], "trend": c["_trend"]} for c in classes if c["_trend"] != "flat"},
    "students": {s["student_id"]: {"name": f'{s["first_name"]} {s["last_name"]}', "year": s["year"], "profile": s["_profile"]}
                 for s in students if s["_profile"] in ("declining", "improving")},
}
json.dump(answer_key, open(os.path.join(OUT, "answer_key.json"), "w"), indent=1)
meta = {"generated_by": "generate.py", "seed": SEED, "mock_now": MOCK_NOW.isoformat(timespec="minutes"),
        "school_days": [d.isoformat() for d in DAYS], "raw_window_from": RAW_FROM.isoformat(),
        "raw_window_to": LAST_DAY.isoformat(), "codes": CODES, "action_types": ACTION_TYPES,
        "periods": PERIODS, "departments": DEPTS, "years": YEARS, "tutor_shortlist_rule": SHORTLIST_RULE,
        "double_pairs": DOUBLE_PAIRS, "doubles": {k: sorted(v) for k, v in DOUBLES.items()},
        "next_term_starts": NEXT_TERM.isoformat()}
json.dump(meta, open(os.path.join(OUT, "meta.json"), "w"), indent=1)
print({"students": len(students), "staff": len(staff), "classes": len(classes), "enrolments": len(enrol),
       "timetable": len(timetable), "raw_codes": len(raw_codes), "lessons": len(lesson_summary),
       "weekly_rows": len(weekly), "actions": len(actions), "delegations": len(delegations), "dropins": len(dropins), "shortlist": len(shortlist), "conversations": len(conversations)})
