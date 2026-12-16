import { NextRequest, NextResponse } from "next/server";
import { extractPdfText } from "@/lib/pdf";
import { extractSleepData } from "@/lib/extract";
import { populateExcel, suggestDiagnosis, maxAhi, orderNights } from "@/lib/excel";
import { filingConfigured, fileToDrive, FileToSave, SavedFile } from "@/lib/filing";
import { cleanName, fallbackNames, hstFileName, piFileName, sameIdentity } from "@/lib/naming";
import { checkNight, PATIENT_REDO_TEXT } from "@/lib/validate";
import { ProcessPatientRequest, ProcessPatientResponse, SleepStudyData, StudyResult } from "@/types";
import fs from "fs";
import path from "path";

// Two GPT-4o reads plus Drive filing can run longer than the 10-second default.
export const maxDuration = 60;

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

interface Night {
  data: SleepStudyData;
  buffer: Buffer;
  fileName: string;
}

// Load PI template from public folder
function getTemplateBase64(): string {
  const templatePath = path.join(process.cwd(), "public", "PI_TEMPLATE.xlsx");
  const buffer = fs.readFileSync(templatePath);
  return buffer.toString("base64");
}

async function readNight(base64: string, fileName: string): Promise<Night> {
  const buffer = Buffer.from(base64, "base64");
  const text = await extractPdfText(buffer);
  const data = await extractSleepData(text);
  return { data, buffer, fileName };
}

export async function POST(req: NextRequest) {
  try {
    const body: ProcessPatientRequest = await req.json();

    const {
      night1_pdf_base64,
      night2_pdf_base64,
      night1_pdf_name,
      night2_pdf_name,
      referring_doctor = "",
      referral_date = "",
      test_type = "HST",
    } = body;

    // ── Extract both nights (in parallel) ─────────────────────────────────────
    const uploaded: Night[] = await Promise.all([
      readNight(night1_pdf_base64, night1_pdf_name || "Night 1 PDF"),
      ...(night2_pdf_base64
        ? [readNight(night2_pdf_base64, night2_pdf_name || "Night 2 PDF")]
        : []),
    ]);

    // ── Joe's rule: never block. Accept every report, build the PI, and flag problems. ──
    // Two files that are clearly different patients are never merged into one PI.
    let groups: Night[][];
    let differentPatients: string | undefined;
    if (uploaded.length === 2) {
      const match = sameIdentity(uploaded[0].data, uploaded[1].data);
      if (!match.same) {
        differentPatients = `${uploaded[0].fileName} and ${uploaded[1].fileName} look like different patients (${match.reason}), so each got its own PI.`;
        groups = [[uploaded[0]], [uploaded[1]]];
      } else {
        groups = [orderNights(uploaded[0], uploaded[1])];
      }
    } else {
      groups = [[uploaded[0]]];
    }

    const templateBase64 = getTemplateBase64();
    const studies: StudyResult[] = [];
    const toSave: FileToSave[] = [];

    for (const group of groups) {
      const night1 = group[0];
      const night2: Night | null = group[1] ?? null;

      // Flags from every night in this study
      const checks = group.map((n) => ({ n, check: checkNight(n.data) }));
      const notes = checks.flatMap(({ n, check }) => check.notes.map((t) => `${n.fileName}: ${t}`));
      if (differentPatients) notes.push(differentPatients);
      const needsText = checks.some(({ check }) => check.redoText);

      // File names: "HST - Last, First - 1.pdf" and "PI - Last, First.xlsx".
      // A blank name falls back to "NAME MISSING, DOB ..." so nothing is lost.
      const ids = fallbackNames(
        cleanName(night1.data.patient_last_name) || cleanName(night2?.data.patient_last_name),
        cleanName(night1.data.patient_first_name) || cleanName(night2?.data.patient_first_name),
        night1.data.dob || night2?.data.dob
      );
      const hstName1 = hstFileName(ids.last, ids.first, 1);
      const hstName2 = night2 ? hstFileName(ids.last, ids.first, 2) : undefined;
      const excelName = piFileName(ids.last, ids.first);

      // The PI shows the same fallback name, so a blank name is obvious on the page
      const forExcel = (d: SleepStudyData): SleepStudyData => ({
        ...d,
        patient_last_name: ids.last,
        patient_first_name: ids.first,
      });

      // Populate Excel (diagnosis left blank for the physician)
      const excelBuffer = await populateExcel(
        templateBase64,
        forExcel(night1.data),
        night2 ? forExcel(night2.data) : null,
        referring_doctor,
        referral_date,
        test_type
      );

      const note = notes.length ? `FLAGGED: ${notes.join(" | ")}` : undefined;
      toSave.push({ kind: "HST", name: hstName1, mimeType: "application/pdf", base64: night1.buffer.toString("base64"), note });
      if (night2 && hstName2) {
        toSave.push({ kind: "HST", name: hstName2, mimeType: "application/pdf", base64: night2.buffer.toString("base64"), note });
      }
      toSave.push({ kind: "PI", name: excelName, mimeType: XLSX_MIME, base64: excelBuffer.toString("base64"), note });

      studies.push({
        patient_name: `${ids.last}, ${ids.first}`,
        name_missing: ids.missing,
        notes,
        needs_patient_text: needsText,
        patient_text: needsText ? PATIENT_REDO_TEXT : undefined,
        suggested_diagnosis: suggestDiagnosis(maxAhi(night1.data, night2 ? night2.data : null)),
        pi_data: {
          night1: forExcel(night1.data),
          night2: night2 ? forExcel(night2.data) : null,
          referring_doctor,
          referral_date,
          test_type,
        },
        pdf_filename: excelName.replace(/\.xlsx$/i, ".pdf"),
        excel_base64: excelBuffer.toString("base64"),
        excel_filename: excelName,
        hst_pdf_names: hstName2 ? [hstName1, hstName2] : [hstName1],
      });
    }

    // ── File HST PDFs and the PIs in the 2027 Drive folders ───────────────────
    // A filing failure never loses the Excel: the person can still download it.
    let driveLinks: SavedFile[] | undefined;
    let filingError: string | undefined;

    if (filingConfigured()) {
      try {
        driveLinks = await fileToDrive(toSave);
      } catch (e) {
        filingError = e instanceof Error ? e.message : String(e);
      }
    }

    const response: ProcessPatientResponse = {
      success: true,
      studies,
      different_patients: differentPatients,
      drive_links: driveLinks,
      filing_error: filingError,
    };

    return NextResponse.json(response);
  } catch (err) {
    console.error("process-patient error:", err);
    return NextResponse.json(
      { success: false, error: String(err) } as ProcessPatientResponse,
      { status: 500 }
    );
  }
}
