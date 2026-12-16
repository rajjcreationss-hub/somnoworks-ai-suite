import { NextRequest, NextResponse } from "next/server";
import { buildPiPdf, DIAGNOSES, DOCTORS, Diagnosis, PiData } from "@/lib/pipdf";

export const maxDuration = 30;

// Builds the one-page PI PDF once the physician has picked the diagnosis and signer.
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { pi_data?: PiData; diagnosis?: string; doctor_id?: string };
    if (!body.pi_data || !body.pi_data.night1) {
      return NextResponse.json({ error: "Missing study data" }, { status: 400 });
    }
    const diagnosis = DIAGNOSES.find((d) => d === body.diagnosis) as Diagnosis | undefined;
    if (!diagnosis) {
      return NextResponse.json({ error: "Pick a diagnosis first" }, { status: 400 });
    }
    const doctor = DOCTORS.find((d) => d.id === body.doctor_id) ?? null;
    const bytes = await buildPiPdf(body.pi_data, diagnosis, doctor);
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: { "Content-Type": "application/pdf", "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("pi-pdf error:", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
