import JSZip from "jszip";
import { SleepStudyData } from "@/types";
import { cleanName, studyDateValue } from "@/lib/naming";

export function parseDate(dateStr: string): string {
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

export function safeNum(val: string | null | undefined): number | null {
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

// XML-escape text and strip characters that are illegal in XML 1.0.
function xmlText(v: string): string {
  return v
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// Fills the template by editing its sheet XML directly. The template is never re-saved
// through a spreadsheet library, so Excel opens exactly what was designed. Styles in the
// template cells are already black and not bold.
export async function populateExcel(
  templateBase64: string,
  night1: SleepStudyData,
  night2: SleepStudyData | null,
  referringDoctor = "",
  referralDate = "",
  testType = "HST"
): Promise<Buffer> {
  const zip = await JSZip.loadAsync(Buffer.from(templateBase64, "base64"));
  const sheetPath = "xl/worksheets/sheet1.xml";
  const file = zip.file(sheetPath);
  if (!file) throw new Error("Template sheet1.xml not found");
  let xml = await file.async("string");

  function setCell(addr: string, value: string | number | null) {
    if (value === null || value === undefined || value === "") return;
    const re = new RegExp(`<c r="${addr}"((?: [a-zA-Z:]+="[^"]*")*?)\\s*(?:/>|>[\\s\\S]*?</c>)`);
    const m = xml.match(re);
    if (!m) return;
    const style = (m[1].match(/ s="(\d+)"/) || [])[1];
    const sAttr = style ? ` s="${style}"` : "";
    let cell: string;
    if (typeof value === "number" && isFinite(value)) {
      cell = `<c r="${addr}"${sAttr} t="n"><v>${value}</v></c>`;
    } else {
      cell = `<c r="${addr}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${xmlText(String(value))}</t></is></c>`;
    }
    xml = xml.replace(re, () => cell);
  }

  // Patient info
  const name = `${cleanName(night1.patient_last_name)} ${cleanName(night1.patient_first_name)}`.trim();
  setCell("B3", name);
  setCell("H3", referralDate);
  setCell("H4", parseDate(night1.dob));
  setCell("H5", night1.gender);
  setCell("H6", night1.height);
  setCell("H7", night1.weight);
  setCell("H8", ((night1.bmi ?? "").match(/\d+(?:\.\d+)?/) || [""])[0]);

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

  zip.file(sheetPath, xml);
  const out = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return out;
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
