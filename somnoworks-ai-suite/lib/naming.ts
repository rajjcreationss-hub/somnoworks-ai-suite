// File naming and date helpers.
// Joe's rules: "HST - Last Name, First Name - 1" (or 2) and "PI - Last Name, First Name".

const ILLEGAL_FILENAME_CHARS = /[\\/:*?"<>|]/g;

export function cleanName(s: string | null | undefined): string {
  return (s ?? "").replace(/\s+/g, " ").trim();
}

function safe(s: string): string {
  return cleanName(s).replace(ILLEGAL_FILENAME_CHARS, "");
}

export function hstFileName(last: string, first: string, night: 1 | 2): string {
  return `HST - ${safe(last)}, ${safe(first)} - ${night}.pdf`;
}

export function piFileName(last: string, first: string): string {
  return `PI - ${safe(last)}, ${safe(first)}.xlsx`;
}

// Birthdays come back from the model as 1977-01-02 or 01/02/1977 (month first). Normalise to
// 1977-01-02 so file names are unambiguous and two nights compare equal.
export function isoDob(s: string | null | undefined): string {
  const t = cleanName(s);
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return t;
}

// Names for the file and the PI when the report has a blank name. Nothing is invented:
// the missing part is marked, and a fully blank name falls back to the date of birth so
// the office can still tell whose study it is.
export function fallbackNames(
  last: string,
  first: string,
  dob: string | null | undefined
): { last: string; first: string; missing: boolean } {
  const l = cleanName(last);
  const f = cleanName(first);
  if (l && f) return { last: l, first: f, missing: false };
  const d = isoDob(dob);
  if (!l && !f) return { last: "NAME MISSING", first: d ? `DOB ${d}` : "NO DOB", missing: true };
  return { last: l || "LAST NAME MISSING", first: f || "FIRST NAME MISSING", missing: true };
}

function digits(s: string | null | undefined): string {
  return (s ?? "").replace(/\D/g, "");
}

// Do two reports belong to the same patient? Only a definite mismatch says no: a missing
// value never counts against a match. Returns the reason when they differ.
export function sameIdentity(
  a: { patient_first_name: string | null; patient_last_name: string | null; dob: string; gender: string },
  b: { patient_first_name: string | null; patient_last_name: string | null; dob: string; gender: string }
): { same: boolean; reason?: string } {
  const da = digits(isoDob(a.dob));
  const db = digits(isoDob(b.dob));
  if (da && db && da !== db) return { same: false, reason: "dates of birth differ" };

  const ga = cleanName(a.gender).toLowerCase();
  const gb = cleanName(b.gender).toLowerCase();
  if (ga && gb && ga !== gb) return { same: false, reason: "genders differ" };

  const la = cleanName(a.patient_last_name).toLowerCase();
  const lb = cleanName(b.patient_last_name).toLowerCase();
  if (la && lb && la !== lb) return { same: false, reason: "last names differ" };

  const fa = cleanName(a.patient_first_name).toLowerCase();
  const fb = cleanName(b.patient_first_name).toLowerCase();
  if (fa && fb && fa !== fb) return { same: false, reason: "first names differ" };

  return { same: true };
}

// Parses MM/DD/YYYY or YYYY-MM-DD into a sortable number, or null if unreadable.
export function studyDateValue(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const s = dateStr.trim();
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match) {
    m = parseInt(match[1], 10);
    d = parseInt(match[2], 10);
    y = parseInt(match[3], 10);
  } else {
    match = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    y = parseInt(match[1], 10);
    m = parseInt(match[2], 10);
    d = parseInt(match[3], 10);
  }
  return Date.UTC(y, m - 1, d);
}
