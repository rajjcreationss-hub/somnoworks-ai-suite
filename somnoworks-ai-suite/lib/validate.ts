import { SleepStudyData } from "@/types";
import { cleanName } from "@/lib/naming";

// Joe's rule: each night should record at least 5 hours.
export const MIN_RECORDING_MINUTES = 300;

// Exact wording Joe supplied for the patient.
export const PATIENT_REDO_TEXT =
  "Sleep Study has been rejected due to inadequate data - Lack of complete first & last name, date of birth, or minimum 5 hours of sleep data. Please redo. TY. Somnoworks";

// English letters plus space, apostrophe, period and hyphen.
const ENGLISH_NAME = /^[A-Za-z][A-Za-z '.\-]*$/;

function joinList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function hasNumber(value: string | null | undefined): boolean {
  return /\d/.test(value ?? "");
}

export interface NightCheck {
  notes: string[];     // everything worth flagging to the office
  redoText: boolean;   // true when the patient should get the redo text
}

// Nothing here blocks a report. Joe's rule: always accept and generate the PI, flag the
// problem, and text the patient to redo when the data is inadequate.
export function checkNight(data: SleepStudyData): NightCheck {
  const notes: string[] = [];
  let redoText = false;

  const first = cleanName(data.patient_first_name);
  const last = cleanName(data.patient_last_name);

  const missingName: string[] = [];
  if (!first) missingName.push("first name");
  if (!last) missingName.push("last name");
  if (missingName.length) {
    notes.push(`missing ${joinList(missingName)}`);
    redoText = true;
  }

  const badNames: string[] = [];
  if (first && !ENGLISH_NAME.test(first)) badNames.push("first name");
  if (last && !ENGLISH_NAME.test(last)) badNames.push("last name");
  if (badNames.length) notes.push(`${joinList(badNames)} not in English letters`);

  if (!hasNumber(data.dob)) {
    notes.push("missing date of birth");
    redoText = true;
  }

  const missingBody: string[] = [];
  if (!hasNumber(data.height)) missingBody.push("height");
  if (!hasNumber(data.weight)) missingBody.push("weight");
  if (missingBody.length) notes.push(`missing ${joinList(missingBody)}`);

  const mins = data.recording_duration_min;
  if (mins === null || mins === undefined || !Number.isFinite(mins)) {
    notes.push("recording duration could not be read");
    redoText = true;
  } else if (mins < MIN_RECORDING_MINUTES) {
    notes.push(`recording is ${(mins / 60).toFixed(1)} hours (minimum is 5 hours)`);
    redoText = true;
  }

  // 4% values are filled from the report; if they could not be read, tell the office.
  const missing4: string[] = [];
  if (!hasNumber(data.ahi_4pct)) missing4.push("AHI");
  if (!hasNumber(data.rdi_4pct)) missing4.push("RDI");
  if (missing4.length) notes.push(`4% ${joinList(missing4)} not found on the report`);

  return { notes, redoText };
}
