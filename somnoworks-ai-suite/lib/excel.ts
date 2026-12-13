import ExcelJS from "exceljs";
import { SleepStudyData } from "@/types";
import { cleanName, studyDateValue } from "@/lib/naming";

const BLACK = { argb: "FF000000" };

function parseDate(dateStr: string): string {
  if (!dateStr) return "";
  // Already MM/DD/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateStr)) return dateStr;
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split("-");
    return `${m}/${d}/${y}`;
  }
  return dateStr;
}

function safeNum(val: string | null | undefined): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = parseFloat(String(val).replace("%", "").trim());
  return isNaN(n) ? null : n;
}

// AHI-based reference only. It is NOT written to the report: the physician picks the diagnosis.
export function suggestDiagnosis(ahi: number | null): string {
  if (ahi === null || ahi < 5) return "NO CLINICAL SIGNS OF OSA";
  if (ahi < 15) return "MILD";
  if (ahi < 30) return "MODERATE";
  return "SEVERE";
}

export async function populateExcel(
  templateBase64: string,
  night1: SleepStudyData,
  night2: SleepStudyData | null,
  referringDoctor = "",
  referralDate = "",
  testType = "HST"
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(templateBase64, "base64") as unknown as ExcelJS.Buffer);
  const ws = wb.worksheets[0];

  // Writing through ExcelJS keeps the template's borders, fills, bold and merged cells.
  // Values are always black, per Joe.
  function setCell(addr: string, value: string | number | null) {
    if (value === null || value === undefined || value === "") return;
    const cell = ws.getCell(addr);
    cell.value = value;
    cell.font = { ...cell.font, color: BLACK, bold: false };
  }

  // Patient info
  const name = `${cleanName(night1.patient_last_name)} ${cleanName(night1.patient_first_name)}`.trim();
  setCell("B3", name);
  setCell("H3", referralDate);
  setCell("H4", parseDate(night1.dob));
  setCell("H5", night1.gender);
  setCell("H6", night1.height);
  setCell("H7", night1.weight);
  setCell("H8", (night1.bmi ?? "").replace(/[^\d.]/g, ""));

  // Study dates (route sorts the nights, so Night 1 is the earlier study)
  setCell("B4", parseDate(night1.study_date));
  if (night2) setCell("B5", parseDate(night2.study_date));

  // Referring doctor / test type
  setCell("B9", referringDoctor);
  setCell("B10", testType);

  // Night 1 diagnostics
  setCell("C14", safeNum(night1.ahi_3pct));
  setCell("D14", safeNum(night1.ahi_4pct));
  setCell("C15", safeNum(night1.rdi_3pct));
  setCell("D15", safeNum(night1.rdi_4pct));
  setCell("C16", safeNum(night1.odi_3pct));
  setCell("C17", safeNum(night1.o2_mean));
  setCell("C18", safeNum(night1.hr_mean));
  setCell("C19", night1.t90 !== null ? night1.t90 : "--");
  setCell("C20", night1.t85 !== null ? night1.t85 : "--");
  setCell("C21", night1.hypoxic_burden !== null ? night1.hypoxic_burden : "--");
  setCell("C22", night1.sleep_efficiency);

  // Night 2 diagnostics
  if (night2) {
    setCell("E14", safeNum(night2.ahi_3pct));
    setCell("F14", safeNum(night2.ahi_4pct));
    setCell("E15", safeNum(night2.rdi_3pct));
    setCell("F15", safeNum(night2.rdi_4pct));
    setCell("E16", safeNum(night2.odi_3pct));
    setCell("E17", safeNum(night2.o2_mean));
    setCell("E18", safeNum(night2.hr_mean));
    setCell("E19", night2.t90 !== null ? night2.t90 : "--");
    setCell("E20", night2.t85 !== null ? night2.t85 : "--");
    setCell("E21", night2.hypoxic_burden !== null ? night2.hypoxic_burden : "--");
    setCell("E22", night2.sleep_efficiency);
  }

  // Diagnosis (B24) is intentionally left blank: the physician selects it.

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}

// Highest AHI across nights, used only for the reference suggestion.
export function maxAhi(night1: SleepStudyData, night2: SleepStudyData | null): number | null {
  const a = safeNum(night1.ahi_3pct);
  const b = night2 ? safeNum(night2.ahi_3pct) : null;
  if (a === null) return b;
  if (b === null) return a;
  return Math.max(a, b);
}

// Orders two nights by study date (earlier first). Unreadable dates keep upload order.
export function orderNights<T extends { data: SleepStudyData }>(a: T, b: T): [T, T] {
  const da = studyDateValue(a.data.study_date);
  const db = studyDateValue(b.data.study_date);
  if (da !== null && db !== null && db < da) return [b, a];
  return [a, b];
}
