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
| `dummy-data/` | Simulated school data and its generator |

## Moving to Apps Script
Views only read data through the `Data` object at the top of the script in `index.html`. To go live, replace it with
`google.script.run` calls that return the same shapes from the Drive import, and save actions, delegations and drop-ins to a Sheet
instead of the browser.

## Definitions used
- **Warnings** = codes 3, 2, 1 and 0. 4s are the default and never shown.
- **Change** = last 3 weeks against the 3 weeks before.
- **Class trend** = slope of warnings per lesson over 6 weeks, so one bad week doesn't flag a class.
- **Registers not changed** = share of lessons where every student stayed on 4.
- **Tutor list** = by default students with 6 or more warnings last week, up by 3 or more (and doubled) on the 2 weeks before, or improving (down by 3 or more and halved). Admins change the codes and numbers in **Settings**; lists still waiting for approval update straight away. The Learning Leader approves each week's list before tutors see it.
- **Settings** (admins only; tick **Admin** in the demo bar to try it): praise and sanction buttons, follow-up outcome buttons, form-time topic and outcome options, tutor list rule, admins.
- **Drop-ins**: a teacher asks the Learning Leader or Head of Department if they're free that period, otherwise "anyone available", which any senior member of staff (LL, HoD, SLT) can pick up from Requests or Classes now.
- Attendance and patrol are handled by other teams and are out of scope.
