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
  google_drive_folder_id?: string;  // HST folder ID in Drive
}

export interface ProcessPatientResponse {
  success: boolean;
  rejected?: boolean;               // true when validation rules rejected the study
  issues?: string[];                // one line per problem, e.g. "file.pdf: missing height"
  message?: string;                 // precise rejection alert for the office
  patient_name?: string;
  suggested_diagnosis?: string;     // AHI-based reference only; NOT written to the report
  excel_base64?: string;            // populated PI Excel as base64
  excel_filename?: string;          // "PI - Last, First.xlsx"
  hst_pdf_name_1?: string;          // "HST - Last, First - 1.pdf"
  hst_pdf_name_2?: string;
  drive_file_id_1?: string;         // Google Drive file ID after upload
  drive_file_id_2?: string;
  error?: string;
}
