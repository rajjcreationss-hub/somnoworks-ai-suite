import * as XLSX from "xlsx";
import { SleepStudyData } from "@/types";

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

function determineDiagnosis(ahi: number | null): string {
  if (ahi === null || ahi < 5) return "NO CLINICAL SIGNS OF OSA";
  if (ahi < 15) return "MILD";
  if (ahi < 30) return "MODERATE";
  return "SEVERE";
}

export function populateExcel(
  templateBase64: string,
  night1: SleepStudyData,
  night2: SleepStudyData | null,
  referringDoctor = "",
  referralDate = "",
  testType = "HST"
): Buffer {
  // Load template from base64
  const templateBuffer = Buffer.from(templateBase64, "base64");
  const wb = XLSX.read(templateBuffer, { type: "buffer", cellStyles: true });
  const ws = wb.Sheets[wb.SheetNames[0]];

  function setCell(addr: string, value: string | number | null) {
    if (value === null || value === undefined) return;
    if (!ws[addr]) ws[addr] = {};
    ws[addr].v = value;
    ws[addr].t = typeof value === "number" ? "n" : "s";
  }

  // Patient info
  const name = `${night1.patient_last_name || ""} ${night1.patient_first_name || ""}`.trim();
  setCell("B3", name || "");
  setCell("H3", referralDate);
  setCell("H4", parseDate(night1.dob));
  setCell("H5", night1.gender);
  setCell("H6", night1.height);
  setCell("H7", night1.weight);
  setCell("H8", night1.bmi.replace(/[^\d.]/g, ""));

  // Study dates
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

  // Diagnosis
  let ahi = safeNum(night1.ahi_3pct);
  if (night2) {
    const ahi2 = safeNum(night2.ahi_3pct);
    if (ahi2 !== null && (ahi === null || ahi2 > ahi)) ahi = ahi2;
  }
  setCell("B24", determineDiagnosis(ahi));

  // Write to buffer
  const out = XLSX.write(wb, { type: "buffer", bookType: "xlsx", cellStyles: true });
  return Buffer.from(out);
}
