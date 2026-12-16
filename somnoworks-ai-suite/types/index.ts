export interface SleepStudyData {
  patient_first_name: string | null;
  patient_last_name: string | null;
  dob: string;
  gender: string;
  height: string;
  weight: string;
  bmi: string;
  study_date: string;
  recording_duration_min: number | null;
  ahi_3pct: string;
  ahi_4pct: string | null;
  rdi_3pct: string;
  rdi_4pct: string | null;
  odi_3pct: string;
  odi_4pct: string | null;
  o2_mean: string;
  hr_mean: string;
  t90: string | null;
  t85: string | null;
  hypoxic_burden: string | null;
  sleep_efficiency: string;
}

export interface ProcessPatientRequest {
  night1_pdf_base64: string;        // base64 encoded PDF
  night2_pdf_base64?: string;       // optional
  night1_pdf_name: string;          // original filename
  night2_pdf_name?: string;
  referring_doctor?: string;
  referral_date?: string;
  test_type?: string;
}

export interface StudyResult {
  patient_name: string;
  name_missing: boolean;            // true when the report had a blank name (file uses a fallback)
  notes: string[];                  // everything flagged, one line each, prefixed with the file name
  needs_patient_text: boolean;      // true when the patient should get the redo text
  patient_text?: string;            // exact wording for the patient
  suggested_diagnosis?: string;     // AHI-based reference only; NOT written to the report
  pi_data: {                        // everything the PDF needs once the physician picks a diagnosis
    night1: SleepStudyData;
    night2: SleepStudyData | null;
    referring_doctor: string;
    referral_date: string;
    test_type: string;
  };
  pdf_filename: string;             // "PI - Last, First.pdf"
  excel_base64: string;             // populated PI Excel as base64
  excel_filename: string;           // "PI - Last, First.xlsx"
  hst_pdf_names: string[];          // "HST - Last, First - 1.pdf" (and - 2)
}

export interface ProcessPatientResponse {
  success: boolean;
  studies?: StudyResult[];          // one normally; two when the two files are different patients
  different_patients?: string;      // set when the two files do not belong to one patient
  drive_links?: { kind: "HST" | "PI"; name: string; id: string; url: string }[]; // filed in Drive
  filing_error?: string;            // Drive filing failed; the Excel is still returned
  error?: string;
}
