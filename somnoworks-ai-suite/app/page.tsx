"use client";

import { useState } from "react";

export default function Home() {
  const [night1, setNight1] = useState<File | null>(null);
  const [night2, setNight2] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    success: boolean;
    patient_name?: string;
    diagnosis?: string;
    excel_base64?: string;
    excel_filename?: string;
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

  const downloadExcel = () => {
    if (!result?.excel_base64) return;
    const blob = new Blob(
      [Uint8Array.from(atob(result.excel_base64), (c) => c.charCodeAt(0))],
      { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = result.excel_filename || "PI_Report.xlsx";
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
          {result.success ? (
            <>
              <p style={{ margin: "0 0 0.5rem", fontWeight: 600, fontSize: "1.1rem" }}>
                Patient: {result.patient_name}
              </p>
              <p style={{ margin: "0 0 1rem", color: "#444" }}>
                Diagnosis: <strong>{result.diagnosis}</strong>
              </p>
              <button
                onClick={downloadExcel}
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
