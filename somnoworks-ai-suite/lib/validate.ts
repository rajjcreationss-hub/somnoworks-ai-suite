import { SleepStudyData } from "@/types";
import { cleanName } from "@/lib/naming";

// Joe's rule: each night must record over 5 hours.
export const MIN_RECORDING_MINUTES = 300;

// English letters plus space, apostrophe, period and hyphen.
const ENGLISH_NAME = /^[A-Za-z][A-Za-z '.\-]*$/;

function joinList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function hasNumber(value: string | null | undefined): boolean {
  return /\d/.test(value ?? "");
}

// Returns the problems found in a single night. Empty array means the night passes.
export function validateNight(data: SleepStudyData): string[] {
  const problems: string[] = [];

  const first = cleanName(data.patient_first_name);
  const last = cleanName(data.patient_last_name);

  const missing: string[] = [];
  if (!first) missing.push("first name");
  if (!last) missing.push("last name");
  if (!hasNumber(data.height)) missing.push("height");
  if (!hasNumber(data.weight)) missing.push("weight");
  if (missing.length) problems.push(`missing ${joinList(missing)}`);

  const badNames: string[] = [];
  if (first && !ENGLISH_NAME.test(first)) badNames.push("first name");
  if (last && !ENGLISH_NAME.test(last)) badNames.push("last name");
  if (badNames.length) problems.push(`${joinList(badNames)} must use English letters only`);

  const mins = data.recording_duration_min;
  if (mins === null || mins === undefined || !Number.isFinite(mins)) {
    problems.push("recording duration could not be read");
  } else if (mins < MIN_RECORDING_MINUTES) {
    problems.push(`recording is ${(mins / 60).toFixed(1)} hours (minimum is 5 hours)`);
  }

  return problems;
}

// One line per file, e.g. "HST-Sierra.pdf: missing height; recording is 3.2 hours (minimum is 5 hours)"
export function describeIssues(fileName: string, problems: string[]): string[] {
  return problems.length ? [`${fileName}: ${problems.join("; ")}`] : [];
}

export function buildRejectionMessage(patient: string, issues: string[]): string {
  const who = patient ? ` for ${patient}` : "";
  return `Rejected${who}. ${issues.join(". ")}. Please resubmit with complete information.`;
}
