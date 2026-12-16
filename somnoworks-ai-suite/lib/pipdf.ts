import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import { SleepStudyData } from "@/types";
import { parseDate, safeNum } from "@/lib/excel";
import wordingData from "@/lib/data/wording.json";

// ── Choices the physician can pick ───────────────────────────────────────────
export const DIAGNOSES = [
  "NO CLINICAL SIGNS OF OSA",
  "MILD",
  "MODERATE",
  "SEVERE",
  "SNORING",
  "OTHER FATIGUE",
] as const;
export type Diagnosis = (typeof DIAGNOSES)[number];

export interface Doctor {
  id: string;
  name: string; // printed under the signature line
  credentials: string;
}

// Only Dr. Vadhan for now (per Joe). Add more doctors here.
export const DOCTORS: Doctor[] = [
  {
    id: "vadhan",
    name: "Deepak Vadhan – MD",
    credentials: "Internal, Pulmonary, Sleep, Obesity & Geriatric Medicine - Board Certified",
  },
];

export interface PiData {
  night1: SleepStudyData;
  night2: SleepStudyData | null;
  referring_doctor: string;
  referral_date: string;
  test_type: string;
}

type WordLine = [string, boolean];
const WORDING = wordingData as unknown as Record<string, { intro: WordLine[]; rest: WordLine[] }>;

const BLACK = rgb(0, 0, 0);
const BANDS = [
  { label: "Normal", range: "AHI <5", fill: rgb(0.78, 0.86, 0.95) },
  { label: "Mild", range: "AHI 5-14", fill: rgb(1, 1, 0) },
  { label: "Moderate", range: "AHI 15-29", fill: rgb(0.62, 0.78, 0.93) },
  { label: "Severe", range: "AHI 30 or >", fill: rgb(1, 0.2, 0.2) },
];

// Helvetica can only print Latin-1 text. Anything else (other scripts) becomes "?".
function clean(text: string): string {
  return text
    .replace(/[\t\r\n]+/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF–—‘’“”•]/g, "?");
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = clean(text).split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (cur && font.widthOfTextAtSize(test, size) > maxWidth) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

const num = (v: string | null | undefined) => {
  const n = safeNum(v);
  return n === null ? "" : String(n);
};
// "25.7", "25.7kg/m2" and "25.7 kg/m\u00B2" all become "25.7"
export function bmiText(v: string | null | undefined): string {
  const m = (v ?? "").match(/\d+(?:\.\d+)?/);
  return m ? m[0] : "";
}
const dashed = (v: string | null | undefined) => (v === null || v === undefined || v === "" ? "--" : v);

export async function buildPiPdf(data: PiData, diagnosis: Diagnosis, doctor: Doctor | null): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]); // US Letter
  const reg = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const L = 40;
  const R = 572;
  const W = R - L;
  let y = 752;

  const text = (s: string, x: number, yy: number, size: number, font: PDFFont = reg) =>
    page.drawText(clean(s), { x, y: yy, size, font, color: BLACK });
  const center = (s: string, cx: number, yy: number, size: number, font: PDFFont = reg) => {
    const t = clean(s);
    text(t, cx - font.widthOfTextAtSize(t, size) / 2, yy, size, font);
  };
  const line = (x1: number, y1: number, x2: number, y2: number, t = 0.7) =>
    page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: t, color: BLACK });
  const box = (x: number, yy: number, w: number, h: number, fill?: ReturnType<typeof rgb>, t = 0.7) =>
    page.drawRectangle({ x, y: yy, width: w, height: h, borderColor: BLACK, borderWidth: t, color: fill });

  // ── Title ──
  const title = "PHYSICIAN IMPRESSION";
  center(title, 306, y, 16, bold);
  const tw = bold.widthOfTextAtSize(title, 16);
  line(306 - tw / 2, y - 2, 306 + tw / 2, y - 2, 1);
  y -= 26;

  // ── Patient block ──
  const n1 = data.night1;
  const n2 = data.night2;
  const name = clean(`${n1.patient_last_name ?? ""} ${n1.patient_first_name ?? ""}`.trim());
  const left: [string, string][] = [
    ["PATIENT NAME", name],
    ["STUDY DATE 1", parseDate(n1.study_date)],
    ["STUDY DATE 2", n2 ? parseDate(n2.study_date) : ""],
    ["STUDY DATE 3", ""],
    ["REFERRING DR", data.referring_doctor],
    ["TEST TYPE", data.test_type || "HST"],
  ];
  const right: [string, string][] = [
    ["REFERRAL DATE", data.referral_date],
    ["DATE OF BIRTH", parseDate(n1.dob)],
    ["GENDER", n1.gender],
    ["HEIGHT", n1.height],
    ["WEIGHT", n1.weight],
    ["BMI", bmiText(n1.bmi)],
  ];
  left.forEach(([k, v], i) => {
    text(k, L, y - i * 13, 9, bold);
    text(v || "", L + 82, y - i * 13, 9.5);
  });
  right.forEach(([k, v], i) => {
    text(k, 360, y - i * 13, 9, bold);
    text(v || "", 450, y - i * 13, 9.5);
  });
  y -= 6 * 13 + 10;

  // ── Results table ──
  const labelW = 118;
  const colW = (W - labelW) / 6; // NITE 1 (3%,4%), NITE 2 (3%,4%), NITE 3 (3%,4%)
  const rowH = 13.5;
  const tx = L + labelW;
  const tableTop = y;
  // header rows
  const nights = ["NITE 1", "NITE 2", "NIITE 3"];
  nights.forEach((n, i) => {
    box(tx + i * colW * 2, y - rowH, colW * 2, rowH);
    center(n, tx + i * colW * 2 + colW, y - 11, 9, bold);
  });
  y -= rowH;
  for (let i = 0; i < 6; i++) {
    box(tx + i * colW, y - rowH, colW, rowH);
    center(i % 2 === 0 ? "3% DESAT" : "4% DESAT", tx + i * colW + colW / 2, y - 11, 8.5, bold);
  }
  y -= rowH;

  type Row = { label: string; kind: "pair" | "single"; v1: string[]; v2: string[] };
  const d = (x: SleepStudyData | null) => ({
    ahi: [num(x?.ahi_3pct), num(x?.ahi_4pct)],
    rdi: [num(x?.rdi_3pct), num(x?.rdi_4pct)],
    odi: num(x?.odi_3pct),
    o2: num(x?.o2_mean),
    hr: num(x?.hr_mean),
    t90: x ? dashed(x.t90) : "",
    t85: x ? dashed(x.t85) : "",
    hb: x ? dashed(x.hypoxic_burden) : "",
    se: x?.sleep_efficiency ?? "",
  });
  const a = d(n1);
  const b = d(n2);
  const rows: Row[] = [
    { label: "AHI", kind: "pair", v1: a.ahi, v2: b.ahi },
    { label: "RDI", kind: "pair", v1: a.rdi, v2: b.rdi },
    { label: "ODI", kind: "single", v1: [a.odi], v2: [b.odi] },
    { label: "O2 DESAT MEAN", kind: "single", v1: [a.o2], v2: [b.o2] },
    { label: "HEART RATE MEAN", kind: "single", v1: [a.hr], v2: [b.hr] },
    { label: "T90(MINS-%)", kind: "single", v1: [a.t90], v2: [b.t90] },
    { label: "T85(MINS-%)", kind: "single", v1: [a.t85], v2: [b.t85] },
    { label: "HYPOXIC BURDEN", kind: "single", v1: [a.hb], v2: [b.hb] },
    { label: "SLEEP EFFICIENCY", kind: "single", v1: [a.se], v2: [b.se] },
  ];
  for (const r of rows) {
    text(r.label, L, y - 11, 9, bold);
    for (let i = 0; i < 3; i++) {
      const vals = i === 0 ? r.v1 : i === 1 ? r.v2 : r.kind === "pair" ? ["", ""] : [""];
      if (r.kind === "pair") {
        for (let j = 0; j < 2; j++) {
          box(tx + (i * 2 + j) * colW, y - rowH, colW, rowH);
          center(vals[j] ?? "", tx + (i * 2 + j) * colW + colW / 2, y - 11, 9.5);
        }
      } else {
        box(tx + i * colW * 2, y - rowH, colW * 2, rowH);
        center(vals[0] ?? "", tx + i * colW * 2 + colW, y - 11, 9.5);
      }
    }
    y -= rowH;
  }
  void tableTop;
  y -= 14;

  // ── Diagnosis ──
  text("DIAGNOSIS", L, y - 12, 10, bold);
  box(L + 80, y - 18, 300, 22);
  text(diagnosis, L + 88, y - 12, 10.5, bold);
  y -= 34;

  // ── Footer geometry (drawn after the wording is sized) ──
  const footerTop = 128; // space reserved at the bottom: recommendation lines + signature
  const wordingBottom = footerTop + 6;

  // ── Wording (auto-sized to stay on one page) ──
  const w = WORDING[diagnosis];
  if (w) {
    const showBands = true;
    const bandH = 15;
    const build = (size: number) => {
      const lead = size * 1.28;
      const items: { text: string; bold: boolean; indent: number }[] = [];
      const push = (lines: WordLine[]) => {
        for (const [t, bd] of lines) {
          const indent = /^\s{2,}/.test(t) ? 14 : 0;
          const body = t.trim();
          const f = bd ? bold : reg;
          for (const ln of wrap(body, f, size, W - indent)) items.push({ text: ln, bold: bd, indent });
        }
      };
      push(w.intro);
      const introCount = items.length;
      push(w.rest);
      const height = items.length * lead + (showBands ? bandH * 2 + 14 : 0) + 4;
      return { items, introCount, lead, height };
    };
    const avail = y - wordingBottom;
    let size = 9;
    let built = build(size);
    while (built.height > avail && size > 5.5) {
      size -= 0.25;
      built = build(size);
    }
    if (process.env.PI_DEBUG) console.log("wording size", size, "avail", avail, "height", built.height);
    let yy = y;
    built.items.forEach((it, idx) => {
      if (idx === built.introCount && showBands) {
        yy -= 4;
        const bw = 78;
        BANDS.forEach((bnd, i) => {
          const chosen = diagnosis !== "NO CLINICAL SIGNS OF OSA" ? bnd.label.toUpperCase() === diagnosis : bnd.label === "Normal";
          box(L + i * bw, yy - bandH, bw, bandH, bnd.fill, chosen ? 1.8 : 0.6);
          center(bnd.label, L + i * bw + bw / 2, yy - 11, 9, bold);
          box(L + i * bw, yy - bandH * 2, bw, bandH, bnd.fill, chosen ? 1.8 : 0.6);
          center(bnd.range, L + i * bw + bw / 2, yy - bandH - 11, 8.5);
        });
        yy -= bandH * 2 + 10;
      }
      yy -= built.lead;
      text(it.text, L + it.indent, yy + built.lead * 0.25, size, it.bold ? bold : reg);
    });
    if (built.introCount === built.items.length && showBands) {
      // wording with an intro only: still draw the band table after it
      yy -= 4;
      const bw = 78;
      BANDS.forEach((bnd, i) => {
        box(L + i * bw, yy - bandH, bw, bandH, bnd.fill, 0.6);
        center(bnd.label, L + i * bw + bw / 2, yy - 11, 9, bold);
        box(L + i * bw, yy - bandH * 2, bw, bandH, bnd.fill, 0.6);
        center(bnd.range, L + i * bw + bw / 2, yy - bandH - 11, 8.5);
      });
    }
  }

  drawFooter(page, reg, bold, doctor, footerTop, L, R);
  return pdf.save();
}

function drawFooter(
  page: PDFPage,
  reg: PDFFont,
  bold: PDFFont,
  doctor: Doctor | null,
  top: number,
  L: number,
  R: number
) {
  let y = top - 4;
  const lines = [
    "Recommendations based upon clinical history supplied by referring physician and/or patient.",
    "Patient should be made aware of possible consequences of excessive daytime sleepiness",
    "on their health and well-being. Please see tabulated and graphic data.",
  ];
  for (const t of lines) {
    page.drawText(t, { x: L, y: y - 9, size: 8.5, font: reg, color: BLACK });
    y -= 11;
  }
  y -= 34;
  page.drawText("SIGNATURE", { x: L, y, size: 9, font: bold, color: BLACK });
  page.drawLine({ start: { x: L + 70, y: y - 2 }, end: { x: L + 290, y: y - 2 }, thickness: 0.8, color: BLACK });
  page.drawText("DATE", { x: 360, y, size: 9, font: bold, color: BLACK });
  page.drawLine({ start: { x: 392, y: y - 2 }, end: { x: R, y: y - 2 }, thickness: 0.8, color: BLACK });
  if (doctor) {
    page.drawText(clean(doctor.name), { x: L + 70, y: y - 14, size: 9, font: bold, color: BLACK });
    page.drawText(clean(doctor.credentials), { x: L + 70, y: y - 25, size: 8, font: reg, color: BLACK });
  }
}
