// Files HST PDFs and the PI into the 2027 Drive folders through the Google Apps Script bridge
// (apps-script/Code.gs). The script runs as the folder owner, so no service account is needed.

export interface FileToSave {
  kind: "HST" | "PI";
  name: string;
  mimeType: string;
  base64: string;
  note?: string; // flags for the office; stored as the file description and shown in the daily report
}

export interface SavedFile {
  kind: "HST" | "PI";
  name: string;
  id: string;
  url: string;
}

export function filingConfigured(): boolean {
  return Boolean(process.env.APPS_SCRIPT_URL && process.env.APPS_SCRIPT_SECRET);
}

export async function fileToDrive(files: FileToSave[]): Promise<SavedFile[]> {
  const url = process.env.APPS_SCRIPT_URL;
  const secret = process.env.APPS_SCRIPT_SECRET;
  if (!url || !secret) throw new Error("Drive filing is not configured");

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" }, // avoids a CORS-style preflight on Apps Script
    body: JSON.stringify({ secret, files }),
    redirect: "follow",
    signal: AbortSignal.timeout(30000),
  });

  const text = await res.text();
  let parsed: { ok?: boolean; error?: string; files?: SavedFile[] };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`Drive bridge returned an unexpected response (HTTP ${res.status})`);
  }
  if (!parsed.ok || !parsed.files) throw new Error(parsed.error || "Drive bridge rejected the request");
  return parsed.files;
}
