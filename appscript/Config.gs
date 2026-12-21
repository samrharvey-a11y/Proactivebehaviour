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

/* Who may open the app at all: a school account (STAFF_DOMAIN) that is in the staff list, with the emails matched
   from the staff emails file or set by an admin in Settings → Staff. Student accounts (R-number@…) are always
   refused, even if someone adds one by mistake. Shared mailboxes aren't in the staff list, so they get nothing. */
const STAFF_DOMAIN = /@rainford\.org\.uk$/i;
const STUDENT_EMAIL = /^r\d+@/i;
const isStaffEmail_ = e => STAFF_DOMAIN.test(e || '') && !STUDENT_EMAIL.test(e || '');

const TZ = 'Europe/London';
const IMPORT_TIME = '22:00';            // nightly import (the flow runs at 21:30)
const TODAY_FROM = '09:00', TODAY_TO = '16:45';   // when the daytime check looks for new codes
const KEEP_FILES_DAYS = 14;             // older import files go to the Drive bin
const CATCH_UP = [['05:30', '08:45'], ['21:35', '23:50']];   // when a file that came late is picked up
const IMPORT_TRIES = 3;                 // a file that keeps failing isn't tried again after this many goes
const MIN_CODES_SHARE = 0.6;            // reject a night with under 60% of last night's codes for each school day
const WEEKS_KEPT = 8;                   // school weeks of codes kept one by one; older weeks become weekly counts
const ARCHIVE_DAYS = 60;                // finished records older than this move to the Archive tab
const BACKUPS_KEPT = 8, BACKUP_EVERY_DAYS = 7;
const DOUBLE_PAIRS = [['P2', 'P3'], ['P4', 'P5']];
const PERIODS = ['P1', 'P2', 'P3', 'P4', 'P5'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
/* Used until an admin saves term dates in Settings → Term dates (same examples as the mock-up). */
const DEFAULT_HOLIDAYS = [
  { from: '2026-10-26', to: '2026-10-30', label: 'October half term' }, { from: '2026-12-19', to: '2027-01-03', label: 'Christmas holiday' },
  { from: '2027-01-04', to: '2027-01-04', label: 'INSET day' }, { from: '2027-02-15', to: '2027-02-19', label: 'February half term' }];
const CODE_LIST = ['6', '5', '4', '3', '2', '1', '0', 'L', 'N'];

/* What the app shows for each code and period. Same as the mock-up's meta.json.
   Lesson times are changed in Settings → Term dates; these are the starting ones. */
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

/* The nightly files from Power BI (attendance data). Each is saved by the flow as behaviour-<key>-<yyyy-MM-dd-HHmm>.csv.
   Columns are found by heading (lower case, letters and digits only), so order doesn't matter and extra columns are ignored. */
const NIGHTLY_NEED = ['codes', 'students'];          // lessons is optional: worked out from codes and the timetable if missing
const ID_COL = /^(studentid|pupilid|adno|admissionno|admissionnumber|id|upn|synergyid)$/;
const CLASS_COL = /^(classid|class|classcode|group|groupcode|teachinggroup)$/;
const FILES = {
  codes: { tab: 'Codes', need: ['date', 'period', 'class_id', 'student_id', 'code'],
    cols: { date: /^(date|lessondate)$/, period: /^(period|lesson|periodname)$/, class_id: CLASS_COL, student_id: ID_COL,
      staff_id: /^(staffid|staffcode|teacherid|teacher|takenby)$/, code: /^(code|mark|behaviourcode|lessoncode)$/,
      last_modified: /^(lastmodified|modified|updated|changed)$/, subject: /^(subject|subjectname)$/ } },
  lessons: { tab: 'Lessons', need: ['date', 'period', 'class_id'],
    cols: { date: /^(date|lessondate)$/, period: /^(period|lesson|periodname)$/, class_id: CLASS_COL,
      staff_id: /^(staffid|staffcode|teacherid|teacher|takenby)$/, room: /^room$/, students: /^(students|onroll|pupils|count)$/,
      n6: /^n6$/, n5: /^n5$/, n4: /^n4$/, n3: /^n3$/, n2: /^n2$/, n1: /^n1$/, n0: /^n0$/, nL: /^nl$/, nN: /^nn$/ } },
  students: { tab: 'Students', need: ['student_id', 'first_name', 'last_name', 'year', 'form'],
    cols: { student_id: ID_COL, first_name: /^(firstname|forename|preferredforename|legalforename)$/,
      last_name: /^(lastname|surname|familyname|preferredsurname)$/, year: /^(year|yeargroup|ncyear)$/, form: /^(tutorgroup|reggroup|regroup|form|reg)$/,
      adno: /^(adno|admissionnumber|admissionno)$/,
      sen: /^(sen|send|senstatus|senneed)$/, pupil_premium: /^(pupilpremium|pp|disadvantaged|da)$/ } }
};

/* Files dropped into the same folder whenever they change, exactly as exported from Synergy (.xlsx, .csv or a Google Sheet,
   any name). The app recognises each by what's in it. */
const STAFF_COLS = { staff_id: /^(staffid|staffcode|code|initials|abbreviation|teachercode|shortname)$/, title: /^title$/,
  full_name: /^(fullname|name|staffname|displayname)$/,
  first_name: /^(firstname|forename|preferredforename)$/, last_name: /^(lastname|surname)$/,
  email: /^(email|schoolemail|workemail|emailaddress)$/, department: /^(department|dept|faculty)$/ };
const YEARS_IN_APP = [7, 8, 9, 10, 11];               // sixth form classes in the timetable are left out
/* Subject from the class code (9h/Ma1 → Ma). The attendance data's subject column wins when it has one. */
const SUBJECTS = { En: 'English', Ma: 'Maths', Sc: 'Science', Bi: 'Biology', Ch: 'Chemistry', Ph: 'Physics', Hi: 'History', Gg: 'Geography',
  Mf: 'French', Fr: 'French', Sp: 'Spanish', Mu: 'Music', Dr: 'Drama', Ar: 'Art', Dt: 'Design and Technology', Pe: 'PE', Cp: 'Computing',
  Rs: 'Religious Studies', Re: 'Religious Education', Pr: 'PSHE', Bs: 'Business', Cl: 'Childcare', Co: 'Computer Science', Fd: 'Food' };
/* Optional nightly file behaviour-classlists-<stamp>.csv: who is in each class. It replaces the student timetable. */
const CLASSLIST_COLS = { class_id: CLASS_COL, student_id: ID_COL };
const HISTORY_COLS = { week_start: /^(weekstart|week|weekbeginning)$/, student_id: /^(studentid|pupilid|adno|id)$/,
  class_id: /^(classid|class|classcode|group)$/, code: /^(code|mark|lessoncode)$/, count: /^(count|n|total)$/ };
const WEEKLY_HEAD = ['week_start', 'student_id', 'class_id', 'code', 'count'];
/* Removals, patrol calls and skipped lessons kept with their date for the whole year, for the student vault. */
const INCIDENT_HEAD = ['date', 'period', 'class_id', 'student_id', 'code'], INCIDENT_CODES = ['1', '0', 'N'];
