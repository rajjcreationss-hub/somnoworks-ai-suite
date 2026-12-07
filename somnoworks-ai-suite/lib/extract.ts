import OpenAI from "openai";
import { SleepStudyData } from "@/types";

const EXTRACTION_PROMPT = `
You are extracting data from a Somnoworks Sleep Apnea Monitoring Report.
Return ONLY a valid JSON object with these exact keys.
If a value is not present in the report, use null.

IMPORTANT NOTES:
- Patient First Name and Last Name fields may be BLANK. If blank, return null.
- AHI: use the total AHI value shown in the header (e.g. "AHI: 1.3 times/hour").
- For 4% desaturation column values: if the report shows "--" or "0", return null.
- Heart Rate Mean: use the TOTAL column value from "Mean PR(bpm)" row (last number).
- O2 Mean: use the TOTAL column value from "Mean SpO2(%)" row (last number).
- T90/T85: if shown as "--", return null. If shown as "0min (0%)" return "0".
- HBI (Hypoxic Burden Index): Total column value. If 0 return "0", if "--" return null.
- BMI: numeric only, no units (e.g. "36" not "36kg/m2").
- Sleep Efficiency: return as percentage string e.g. "97%".
- Study Date: format as MM/DD/YYYY.
- DOB: format as MM/DD/YYYY.

{
  "patient_first_name": null,
  "patient_last_name": null,
  "dob": "",
  "gender": "",
  "height": "",
  "weight": "",
  "bmi": "",
  "study_date": "",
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
  return JSON.parse(raw) as SleepStudyData;
}
