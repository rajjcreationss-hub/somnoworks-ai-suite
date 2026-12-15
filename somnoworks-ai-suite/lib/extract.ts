import OpenAI from "openai";
import { SleepStudyData } from "@/types";

const EXTRACTION_PROMPT = `
You are extracting data from a Somnoworks Sleep Apnea Monitoring Report.
Return ONLY a valid JSON object with these exact keys.
If a value is not present in the report, use null.

IMPORTANT NOTES:
- Patient First Name and Last Name fields may be BLANK. If blank, return null.
- AHI: use the total AHI value shown in the header (e.g. "AHI: 1.3 times/hour").
- The Respiratory Event Summary has a 3% block and a 4% block (the right-hand half). Each block has Apnea, Hypopnea and "Apnea / Hypopnea" columns.
- ahi_3pct = the "Index(times/hour)" value in the 3% block's "Apnea / Hypopnea" column. ahi_4pct = the "Index(times/hour)" value in the 4% block's "Apnea / Hypopnea" column (the LAST value of the Index row). If the header shows a single AHI, it equals the 3% value.
- rdi_3pct / rdi_4pct = the RDI row values for the 3% and 4% halves. odi_3pct / odi_4pct = the ODI row values for the 3% and 4% halves. These rows have one value per half, so the 4% value is the second number on the row.
- A 4% value of "0" must be returned as "0". Only return null for a 4% value shown as "--" or genuinely absent.
- Heart Rate Mean: use the TOTAL column value from "Mean PR(bpm)" row (last number).
- O2 Mean: use the TOTAL column value from "Mean SpO2(%)" row (last number).
- T90/T85: if shown as "--", return null. If shown as "0min (0%)" return "0".
- HBI (Hypoxic Burden Index): Total column value. If 0 return "0", if "--" return null.
- BMI: numeric only, no units (e.g. "36" not "36kg/m2").
- Sleep Efficiency: return as percentage string e.g. "97%".
- Study Date: format as MM/DD/YYYY.
- DOB: format as MM/DD/YYYY.
- Patient names: copy exactly as printed, in their original script. Do not translate or transliterate.
- recording_duration_min: the total recording Duration in MINUTES as a number (e.g. "Duration 3.2 h (191 min)" -> 191). null if not present.

{
  "patient_first_name": null,
  "patient_last_name": null,
  "dob": "",
  "gender": "",
  "height": "",
  "weight": "",
  "bmi": "",
  "study_date": "",
  "recording_duration_min": null,
  "ahi_3pct": "",
  "ahi_4pct": null,
  "rdi_3pct": "",
  "rdi_4pct": null,
  "odi_3pct": "",
  "odi_4pct": null,
  "o2_mean": "",
  "hr_mean": "",
  "t90": null,
  "t85": null,
  "hypoxic_burden": null,
  "sleep_efficiency": ""
}

Report text:
`;

export async function extractSleepData(pdfText: string): Promise<SleepStudyData> {
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

  const response = await client.chat.completions.create({
    model: "gpt-4o",
    messages: [
      {
        role: "user",
        content: EXTRACTION_PROMPT + pdfText,
      },
    ],
    temperature: 0,
    max_tokens: 800,
    response_format: { type: "json_object" },
  });

  const raw = response.choices[0].message.content;
  if (!raw) throw new Error("No response from GPT-4o");
  const data = JSON.parse(raw) as SleepStudyData;

  // Recording duration drives the 5-hour rule, so read it deterministically from the
  // report text first and only fall back to GPT-4o if the pattern is not found.
  const gpt = Number(data.recording_duration_min);
  data.recording_duration_min =
    durationFromText(pdfText) ?? (Number.isFinite(gpt) && gpt > 0 ? gpt : null);

  return data;
}

// Matches the report's "3.2 h (191 min)" and returns the minutes.
function durationFromText(text: string): number | null {
  const m = text.match(/(\d+(?:\.\d+)?)\s*h\s*\(\s*(\d+)\s*min\s*\)/i);
  return m ? parseInt(m[2], 10) : null;
}
