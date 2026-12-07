import { NextRequest, NextResponse } from "next/server";
import { extractPdfText } from "@/lib/pdf";
import { extractSleepData } from "@/lib/extract";
import { populateExcel } from "@/lib/excel";
import { uploadPdfToDrive } from "@/lib/drive";
import { ProcessPatientRequest, ProcessPatientResponse } from "@/types";
import fs from "fs";
import path from "path";

// Load PI template from public folder
function getTemplateBase64(): string {
  const templatePath = path.join(process.cwd(), "public", "PI_TEMPLATE.xlsx");
  const buffer = fs.readFileSync(templatePath);
  return buffer.toString("base64");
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

    // ── Extract Night 1 ───────────────────────────────────────────────────────
    const night1Buffer = Buffer.from(night1_pdf_base64, "base64");
    const night1Text = await extractPdfText(night1Buffer);
    const night1Data = await extractSleepData(night1Text);

    // ── Extract Night 2 (optional) ────────────────────────────────────────────
    let night2Data = null;
    let night2Buffer: Buffer | null = null;
    if (night2_pdf_base64) {
      night2Buffer = Buffer.from(night2_pdf_base64, "base64");
      const night2Text = await extractPdfText(night2Buffer);
      night2Data = await extractSleepData(night2Text);
    }

    // ── Build patient name & HST filenames ────────────────────────────────────
    const last  = (night1Data.patient_last_name  || "Unknown").replace(/\s+/g, "");
    const first = (night1Data.patient_first_name || "").replace(/\s+/g, "");
    const hstName1 = `HST-${last}-${first}-1.pdf`;
    const hstName2 = night2Data ? `HST-${last}-${first}-2.pdf` : undefined;
    const excelName = `PI_${last}_${first}.xlsx`;

    // ── Populate Excel ────────────────────────────────────────────────────────
    const templateBase64 = getTemplateBase64();
    const excelBuffer = populateExcel(
      templateBase64,
      night1Data,
      night2Data,
      referring_doctor,
      referral_date,
      test_type
    );

    // ── Upload PDFs to Google Drive ───────────────────────────────────────────
    let driveId1: string | undefined;
    let driveId2: string | undefined;

    if (google_drive_folder_id) {
      driveId1 = await uploadPdfToDrive(night1Buffer, hstName1, google_drive_folder_id);
      if (night2Buffer && hstName2) {
        driveId2 = await uploadPdfToDrive(night2Buffer, hstName2, google_drive_folder_id);
      }
    }

    // ── Determine diagnosis ───────────────────────────────────────────────────
    const ahi = parseFloat(night1Data.ahi_3pct) || 0;
    const ahi2 = night2Data ? parseFloat(night2Data.ahi_3pct) || 0 : 0;
    const maxAhi = Math.max(ahi, ahi2);
    const diagnosis =
      maxAhi < 5  ? "NO CLINICAL SIGNS OF OSA" :
      maxAhi < 15 ? "MILD" :
      maxAhi < 30 ? "MODERATE" : "SEVERE";

    const response: ProcessPatientResponse = {
      success: true,
      patient_name: `${last} ${first}`.trim(),
      diagnosis,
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
