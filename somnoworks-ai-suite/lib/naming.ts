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
