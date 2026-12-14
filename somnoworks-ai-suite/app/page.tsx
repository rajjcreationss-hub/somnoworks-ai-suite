"use client";

import { useState } from "react";

export default function Home() {
  const [night1, setNight1] = useState<File | null>(null);
  const [night2, setNight2] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    success: boolean;
    studies?: {
      patient_name: string;
      name_missing: boolean;
      notes: string[];
      needs_patient_text: boolean;
      patient_text?: string;
      excel_base64: string;
      excel_filename: string;
      hst_pdf_names: string[];
    }[];
    different_patients?: string;
    drive_links?: { kind: string; name: string; url: string }[];
    filing_error?: string;
    error?: string;
  } | null>(null);

  const toBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve((reader.result as string).split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleSubmit = async () => {
    if (!night1) return alert("Please upload at least Night 1 PDF.");
    setLoading(true);
    setResult(null);

    try {
      const body: Record<string, string> = {
        night1_pdf_base64: await toBase64(night1),
        night1_pdf_name: night1.name,
      };
      if (night2) {
        body.night2_pdf_base64 = await toBase64(night2);
        body.night2_pdf_name = night2.name;
      }

      const res = await fetch("/api/process-patient", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();
      setResult(data);
    } catch (e) {
      setResult({ success: false, error: String(e) });
    } finally {
      setLoading(false);
    }
  };

  const downloadExcel = (base64: string, filename: string) => {
    const blob = new Blob(
      [Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))],
      { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "PI_Report.xlsx";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main style={{ maxWidth: 600, margin: "3rem auto", fontFamily: "sans-serif", padding: "0 1rem" }}>
      <h1 style={{ fontSize: "1.5rem", marginBottom: "0.25rem" }}>SomnoWorks AI Suite</h1>
      <p style={{ color: "#666", marginBottom: "2rem" }}>Physician Impression Generator</p>

      <div style={{ marginBottom: "1.5rem" }}>
        <label style={{ display: "block", fontWeight: 600, marginBottom: "0.5rem" }}>
          Night 1 PDF <span style={{ color: "red" }}>*</span>
        </label>
        <input
          type="file"
          accept=".pdf"
          onChange={(e) => setNight1(e.target.files?.[0] || null)}
          style={{ width: "100%" }}
        />
      </div>

      <div style={{ marginBottom: "1.5rem" }}>
        <label style={{ display: "block", fontWeight: 600, marginBottom: "0.5rem" }}>
          Night 2 PDF <span style={{ color: "#999" }}>(optional)</span>
        </label>
        <input
          type="file"
          accept=".pdf"
          onChange={(e) => setNight2(e.target.files?.[0] || null)}
          style={{ width: "100%" }}
        />
      </div>

      <button
        onClick={handleSubmit}
        disabled={loading || !night1}
        style={{
          backgroundColor: loading ? "#999" : "#1a56db",
          color: "white",
          border: "none",
          padding: "0.75rem 2rem",
          borderRadius: "6px",
          fontSize: "1rem",
          cursor: loading ? "not-allowed" : "pointer",
          width: "100%",
        }}
      >
        {loading ? "Processing..." : "Generate Physician Impression"}
      </button>

      {result && (
        <div
          style={{
            marginTop: "2rem",
            padding: "1.5rem",
            borderRadius: "8px",
            backgroundColor: result.success ? "#f0fdf4" : "#fef2f2",
            border: `1px solid ${result.success ? "#86efac" : "#fca5a5"}`,
          }}
        >
          {result.success && result.studies ? (
            <>
              {result.different_patients && (
                <p style={{ margin: "0 0 1rem", color: "#b45309", fontWeight: 600 }}>
                  {result.different_patients}
                </p>
              )}
              {result.studies.map((st, i) => (
                <div
                  key={i}
                  style={{ marginBottom: i < (result.studies?.length ?? 1) - 1 ? "1.5rem" : 0 }}
                >
                  <p style={{ margin: "0 0 0.5rem", fontWeight: 600, fontSize: "1.1rem" }}>
                    Patient: {st.patient_name}
                  </p>
                  <p style={{ margin: "0 0 0.5rem", color: "#444" }}>
                    Diagnosis: <strong>left blank for the physician to select</strong>
                  </p>
                  {st.notes.length > 0 && (
                    <div
                      style={{
                        margin: "0 0 0.75rem",
                        padding: "0.75rem",
                        backgroundColor: "#fffbeb",
                        border: "1px solid #fcd34d",
                        borderRadius: "6px",
                        color: "#92400e",
                        fontSize: "0.9rem",
                      }}
                    >
                      <strong>Flagged. The PI was still created:</strong>
                      <ul style={{ margin: "0.25rem 0 0", paddingLeft: "1.25rem" }}>
                        {st.notes.map((n, j) => (
                          <li key={j}>{n}</li>
                        ))}
                      </ul>
                      {st.needs_patient_text && (
                        <p style={{ margin: "0.5rem 0 0" }}>
                          Patient redo text needed: &quot;{st.patient_text}&quot;
                          <br />
                          <em>Automatic sending to the patient is not connected yet.</em>
                        </p>
                      )}
                    </div>
                  )}
                  <p style={{ margin: "0 0 1rem", color: "#444", fontSize: "0.9rem" }}>
                    Files: {st.excel_filename}
                    {st.hst_pdf_names.map((n) => (
                      <span key={n}>
                        <br />
                        {n}
                      </span>
                    ))}
                  </p>
                  <button
                    onClick={() => downloadExcel(st.excel_base64, st.excel_filename)}
                    style={{
                      backgroundColor: "#16a34a",
                      color: "white",
                      border: "none",
                      padding: "0.6rem 1.5rem",
                      borderRadius: "6px",
                      fontSize: "0.95rem",
                      cursor: "pointer",
                    }}
                  >
                    Download Excel Report
                  </button>
                </div>
              ))}
              {result.drive_links && result.drive_links.length > 0 && (
                <div style={{ margin: "1.25rem 0 0", fontSize: "0.9rem" }}>
                  <strong>Filed in Google Drive:</strong>
                  <ul style={{ margin: "0.25rem 0 0", paddingLeft: "1.25rem" }}>
                    {result.drive_links.map((f) => (
                      <li key={f.url}>
                        <a href={f.url} target="_blank" rel="noreferrer">
                          {f.name}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {result.filing_error && (
                <p style={{ margin: "1rem 0 0", color: "#b45309", fontSize: "0.9rem" }}>
                  Could not file to Google Drive: {result.filing_error}. The Excel is still available above.
                </p>
              )}
            </>
          ) : (
            <p style={{ margin: 0, color: "#b91c1c" }}>
              Error: {result.error}
            </p>
          )}
        </div>
      )}
    </main>
  );
}
