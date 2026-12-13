import { NextRequest, NextResponse } from "next/server";
import { extractPdfText } from "@/lib/pdf";
import { extractSleepData } from "@/lib/extract";
import { populateExcel, suggestDiagnosis, maxAhi, orderNights } from "@/lib/excel";
import { uploadPdfToDrive } from "@/lib/drive";
import { cleanName, hstFileName, piFileName } from "@/lib/naming";
import { validateNight, describeIssues, buildRejectionMessage } from "@/lib/validate";
import { ProcessPatientRequest, ProcessPatientResponse, SleepStudyData } from "@/types";
import fs from "fs";
import path from "path";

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
      google_drive_folder_id,
    } = body;

    // ── Extract both nights ───────────────────────────────────────────────────
    const uploaded: Night[] = [await readNight(night1_pdf_base64, night1_pdf_name || "Night 1 PDF")];
    if (night2_pdf_base64) {
      uploaded.push(await readNight(night2_pdf_base64, night2_pdf_name || "Night 2 PDF"));
    }

    // ── Rejection rules: names, height, weight, 5-hour minimum per night ──────
    const issues = uploaded.flatMap((n) => describeIssues(n.fileName, validateNight(n.data)));
    if (issues.length > 0) {
      const first = cleanName(uploaded[0].data.patient_first_name);
      const last = cleanName(uploaded[0].data.patient_last_name);
      const patient = last && first ? `${last}, ${first}` : last || first;
      const rejection: ProcessPatientResponse = {
        success: false,
        rejected: true,
        issues,
        message: buildRejectionMessage(patient, issues),
        patient_name: patient || undefined,
      };
      return NextResponse.json(rejection, { status: 422 });
    }

    // ── Put the nights in date order (earlier study = Night 1) ────────────────
    let night1 = uploaded[0];
    let night2: Night | null = uploaded[1] ?? null;
    if (night2) [night1, night2] = orderNights(night1, night2);

    // ── File names: "HST - Last, First - 1.pdf" and "PI - Last, First.xlsx" ──
    const last = cleanName(night1.data.patient_last_name);
    const first = cleanName(night1.data.patient_first_name);
    const hstName1 = hstFileName(last, first, 1);
    const hstName2 = night2 ? hstFileName(last, first, 2) : undefined;
    const excelName = piFileName(last, first);

    // ── Populate Excel (diagnosis left blank for the physician) ───────────────
    const excelBuffer = await populateExcel(
      getTemplateBase64(),
      night1.data,
      night2 ? night2.data : null,
      referring_doctor,
      referral_date,
      test_type
    );

    // ── Upload PDFs to Google Drive ───────────────────────────────────────────
    let driveId1: string | undefined;
    let driveId2: string | undefined;

    if (google_drive_folder_id) {
      driveId1 = await uploadPdfToDrive(night1.buffer, hstName1, google_drive_folder_id);
      if (night2 && hstName2) {
        driveId2 = await uploadPdfToDrive(night2.buffer, hstName2, google_drive_folder_id);
      }
    }

    const response: ProcessPatientResponse = {
      success: true,
      patient_name: `${last}, ${first}`,
      suggested_diagnosis: suggestDiagnosis(maxAhi(night1.data, night2 ? night2.data : null)),
      excel_base64: excelBuffer.toString("base64"),
      excel_filename: excelName,
      hst_pdf_name_1: hstName1,
      hst_pdf_name_2: hstName2,
      drive_file_id_1: driveId1,
      drive_file_id_2: driveId2,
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
