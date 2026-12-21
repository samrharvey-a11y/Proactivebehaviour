/**
 * Rainford High · Behaviour — Apps Script version.
 *
 * ONE-OFF SET-UP: fill in the two values below, save, then pick `setup` in the
 * function list at the top of the editor and press Run. See README.md, part 4.
 */
const SETUP = {
  // Link to the Google Drive folder that Power Automate writes into ("Behaviour import").
  folder: 'PASTE THE FOLDER LINK HERE',
  // School Google emails of the people who can always open Settings (comma separated).
  adminEmails: 'PASTE YOUR SCHOOL EMAIL HERE'
};

/* Who may open the app at all: staff accounts are initial.lastname@rainford.org.uk (a number may follow
   the surname for two people with the same name). Student accounts (R-number@…) never match. The email
   must ALSO be in Synergy's staff list, or the person gets a "not set up" page and no data. */
const STAFF_EMAIL = /^[a-z]\.[a-z][a-z'-]*\d*@rainford\.org\.uk$/i;

const TZ = 'Europe/London';
const IMPORT_TIME = '22:00';            // nightly import (the flow runs at 21:30)
const TODAY_FROM = '09:00', TODAY_TO = '16:45';   // when the daytime check looks for new codes
const KEEP_FILES_DAYS = 14;             // older import files go to the Drive bin
const MIN_CODES_SHARE = 0.6;            // reject a night with under 60% of last night's codes
const DOUBLE_PAIRS = [['P2', 'P3'], ['P4', 'P5']];
const PERIODS = ['P1', 'P2', 'P3', 'P4', 'P5'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
/* Used until an admin saves term dates in Settings → Term dates (same examples as the mock-up). */
const DEFAULT_HOLIDAYS = [
  { from: '2026-10-26', to: '2026-10-30', label: 'October half term' }, { from: '2026-12-19', to: '2027-01-03', label: 'Christmas holiday' },
  { from: '2027-01-04', to: '2027-01-04', label: 'INSET day' }, { from: '2027-02-15', to: '2027-02-19', label: 'February half term' }];
const CODE_LIST = ['6', '5', '4', '3', '2', '1', '0', 'L', 'N'];

/* What the app shows for each code and period. Same as the mock-up's meta.json. */
const META = {
  periods: [
    { period: 'Form', start: '08:50', end: '09:15', taught: false },
    { period: 'P1', start: '09:15', end: '10:15', taught: true },
    { period: 'Break', start: '10:15', end: '10:30', taught: false },
    { period: 'P2', start: '10:30', end: '11:30', taught: true },
    { period: 'P3', start: '11:30', end: '12:30', taught: true },
    { period: 'Lunch', start: '12:30', end: '13:15', taught: false },
    { period: 'P4', start: '13:15', end: '14:15', taught: true },
    { period: 'P5', start: '14:15', end: '15:15', taught: true }
  ],
  codes: [
    { code: 6, label: 'Toilet', kind: 'info' }, { code: 5, label: 'Amazing', kind: 'positive' },
    { code: 4, label: 'Standard', kind: 'default' }, { code: 3, label: 'One warning', kind: 'negative' },
    { code: 2, label: 'Two warnings', kind: 'negative' }, { code: 1, label: 'Three warnings, removed', kind: 'negative' },
    { code: 0, label: 'Patrol called', kind: 'negative' }, { code: 'L', label: 'Late', kind: 'attendance' },
    { code: 'N', label: 'Not in lesson (skipped)', kind: 'attendance' }
  ],
  actionTypes: ['Called home', 'Seating plan changed', 'Detention set', 'Restorative conversation', 'Praise postcard',
    'Positive call home', 'Moved within room', 'Emailed parent', 'Put on department report'],
  shortlistRule: { high_negatives: 3, rising_by: 2, rising_ratio: 2.0 }
};

/* The nightly files. Each is saved by the flow as behaviour-<key>-<yyyy-MM-dd-HHmm>.csv.
   Columns are found by heading (lower case, letters and digits only), so order doesn't matter. */
const FILES = {
  codes: { tab: 'Codes', need: ['date', 'period', 'class_id', 'student_id', 'code'],
    cols: { date: /^(date|lessondate)$/, period: /^(period|lesson|periodname)$/, class_id: /^(classid|class|classcode|group|groupcode)$/,
      student_id: /^(studentid|pupilid|adno|admissionno|id)$/, staff_id: /^(staffid|staffcode|teacherid|teacher|takenby)$/,
      code: /^(code|mark|behaviourcode|lessoncode)$/, last_modified: /^(lastmodified|modified|updated|changed)$/ } },
  lessons: { tab: 'Lessons', need: ['date', 'period', 'class_id'],
    cols: { date: /^(date|lessondate)$/, period: /^(period|lesson|periodname)$/, class_id: /^(classid|class|classcode|group|groupcode)$/,
      staff_id: /^(staffid|staffcode|teacherid|teacher|takenby)$/, room: /^room$/, students: /^(students|onroll|pupils|count)$/,
      n6: /^n6$/, n5: /^n5$/, n4: /^n4$/, n3: /^n3$/, n2: /^n2$/, n1: /^n1$/, n0: /^n0$/, nL: /^nl$/, nN: /^nn$/ } },
  timetable: { tab: 'Timetable', need: ['class_id', 'day', 'period'],
    cols: { class_id: /^(classid|class|classcode|group|groupcode)$/, day: /^(day|dayname|weekday)$/, period: /^(period|lesson|periodname)$/,
      staff_id: /^(staffid|staffcode|teacherid|teacher)$/, room: /^room$/ } },
  classes: { tab: 'Classes', need: ['class_id', 'subject', 'year'],
    cols: { class_id: /^(classid|class|classcode|group|groupcode)$/, subject: /^subject/, department: /^(department|dept|faculty)$/,
      year: /^(year|yeargroup|ncyear)$/, set: /^(set|band)$/, teacher_id: /^(teacherid|teacher|staffid|staffcode|mainteacher)$/, room: /^room$/ } },
  classstudents: { tab: 'ClassStudents', need: ['class_id', 'student_id'],
    cols: { class_id: /^(classid|class|classcode|group|groupcode)$/, student_id: /^(studentid|pupilid|adno|admissionno|id)$/ } },
  students: { tab: 'Students', need: ['student_id', 'first_name', 'last_name', 'year', 'form'],
    cols: { student_id: /^(studentid|pupilid|adno|admissionno|id)$/, first_name: /^(firstname|forename|preferredforename|legalforename)$/,
      last_name: /^(lastname|surname|familyname|preferredsurname)$/, year: /^(year|yeargroup|ncyear)$/, form: /^(form|reggroup|regroup|tutorgroup|reg)$/,
      sen: /^(sen|send|senstatus|senneed)$/, pupil_premium: /^(pupilpremium|pp|disadvantaged|da)$/ } },
  staff: { tab: 'Staff', need: ['staff_id', 'last_name', 'email'],
    cols: { staff_id: /^(staffid|staffcode|code|id|initials)$/, title: /^title$/, first_name: /^(firstname|forename|preferredforename)$/,
      last_name: /^(lastname|surname)$/, email: /^(email|schoolemail|workemail|emailaddress)$/, department: /^(department|dept|faculty)$/ } },
  forms: { tab: 'Forms', need: ['form', 'tutor_id'],
    cols: { form: /^(form|reggroup|tutorgroup|reg)$/, year: /^(year|yeargroup|ncyear)$/, tutor_id: /^(tutorid|tutor|staffid|staffcode)$/, room: /^room$/ } }
};
const HISTORY_COLS = { week_start: /^(weekstart|week|weekbeginning)$/, student_id: /^(studentid|pupilid|adno|id)$/,
  class_id: /^(classid|class|classcode|group)$/, code: /^(code|mark)$/, count: /^(count|n|total)$/ };
const WEEKLY_HEAD = ['week_start', 'student_id', 'class_id', 'code', 'count'];
