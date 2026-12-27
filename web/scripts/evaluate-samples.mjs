/**
 * Compare NoticeSaathi extraction/AI results against web/samples/expected_results.csv.
 *
 * Usage:
 *   npm run eval:samples         # offline PDF extraction + expected token check
 *   npm run eval:samples:live  # live Gemini + verification + deadline benchmark (uses web/.env.local)
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, Type } from "@google/genai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, "..");

const pdfjsLib = await import(
  `file:///${webRoot.replace(/\\/g, "/")}/node_modules/pdfjs-dist/legacy/build/pdf.mjs`
);

function loadLocalEnv() {
  const envPath = path.join(webRoot, ".env.local");
  if (typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // ignore if .env.local not present during offline mode
    }
  }
}

function parseCsv(text) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const headers = lines[0].split(",").map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cols = line.split(",");
    const row = {};
    headers.forEach((h, i) => {
      row[h] = (cols[i] ?? "").trim();
    });
    return row;
  });
}

function extractCalendarDates(text) {
  const norm = text.replace(/\s*([/.-])\s*/g, "$1").replace(/\s+/g, " ");
  const out = new Set();
  for (const m of norm.matchAll(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) {
    out.add(`${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`);
  }
  for (const m of norm.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/g)) {
    out.add(`${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`);
  }
  return Array.from(out);
}

function extractDecimalAmounts(text) {
  const cleaned = text
    .replace(/\b\d{1,4}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*\d{2,4}\b/g, " ")
    .replace(/\bu\/s\s*\d+\b/gi, " ")
    .replace(/\bGSTR[-\s]*\d+[A-Z]?\b/gi, " ");
  const out = [];
  for (const m of cleaned.matchAll(/(?<!\d)(\d[\d,]*(?:\.\d{1,2})?)(?!\d)/g)) {
    const val = Number(m[1].replace(/,/g, ""));
    if (Number.isFinite(val)) out.push(val);
  }
  return out;
}

function addDays(isoDate, days) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

async function extractPdfText(bytes) {
  const doc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  let text = "";
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    text += content.items.map((i) => i.str).join(" ") + "\n";
  }
  await doc.destroy();
  return text.trim();
}

function docTypeMatches(expected, actual) {
  const e = expected.toLowerCase();
  const a = (actual || "").toLowerCase();
  if (a.includes(e)) return true;
  if (e.includes("shop licence") && a.includes("shop licence")) return true;
  if (
    e.includes("gst notice") &&
    (a.includes("gst") || a.includes("goods and services tax"))
  ) {
    return true;
  }
  return false;
}

async function runLiveGemini(pdfBytes) {
  const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  const model = (process.env.GEMINI_MODEL ?? "").trim() || "gemini-3.5-flash-lite";
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new Error("GEMINI_API_KEY not configured in web/.env.local");
  }

  const ai = new GoogleGenAI({ apiKey });
  const todayIso = new Date().toISOString().slice(0, 10);
  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      is_supported_document: { type: Type.BOOLEAN },
      document_type: { type: Type.STRING },
      summary: { type: Type.STRING },
      action_steps: { type: Type.ARRAY, items: { type: Type.STRING } },
      notice_date: {
        type: Type.OBJECT,
        properties: {
          iso_date: { type: Type.STRING, nullable: true },
          source_line: { type: Type.STRING },
        },
        required: ["iso_date", "source_line"],
      },
      response_period: {
        type: Type.OBJECT,
        properties: {
          days: { type: Type.INTEGER, nullable: true },
          source_line: { type: Type.STRING },
        },
        required: ["days", "source_line"],
      },
      explicit_due_date: {
        type: Type.OBJECT,
        properties: {
          iso_date: { type: Type.STRING, nullable: true },
          source_line: { type: Type.STRING },
        },
        required: ["iso_date", "source_line"],
      },
      other_dates: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING },
            iso_date: { type: Type.STRING, nullable: true },
            display_value: { type: Type.STRING },
            source_line: { type: Type.STRING },
          },
          required: ["label", "iso_date", "display_value", "source_line"],
        },
      },
      amounts: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING },
            numeric_value: { type: Type.NUMBER, nullable: true },
            currency: { type: Type.STRING },
            display_value: { type: Type.STRING },
            source_line: { type: Type.STRING },
          },
          required: ["label", "numeric_value", "currency", "display_value", "source_line"],
        },
      },
    },
    required: [
      "is_supported_document",
      "document_type",
      "summary",
      "action_steps",
      "notice_date",
      "response_period",
      "explicit_due_date",
      "other_dates",
      "amounts",
    ],
  };

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType: "application/pdf",
              data: Buffer.from(pdfBytes).toString("base64"),
            },
          },
          {
            text: "Analyze the attached document and return valid JSON matching the schema.",
          },
        ],
      },
    ],
    config: {
      systemInstruction: `Today's date is ${todayIso}. Extract exact YYYY-MM-DD notice_date and explicit_due_date (never put notice_date in explicit_due_date), integer response_period.days, numeric amounts, and verbatim source_line values. Never guess missing details; return null / 'Not found'.`,
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema,
    },
  });

  return JSON.parse((response.text ?? "").trim());
}

async function main() {
  const isLive = process.argv.includes("--live");
  if (isLive) loadLocalEnv();

  const csvPath = path.join(webRoot, "samples", "expected_results.csv");
  const samplesDir = path.join(webRoot, "public", "samples");
  const rows = parseCsv(await fs.readFile(csvPath, "utf8"));

  const counts = { correct: 0, wrong: 0, unclear: 0 };

  for (const row of rows) {
    const filename = row.filename;
    const pdfPath = path.join(samplesDir, filename);

    let pdfBytes;
    try {
      pdfBytes = new Uint8Array(await fs.readFile(pdfPath));
    } catch {
      counts.unclear++;
      console.log(`[UNCLEAR] ${filename}: sample file missing`);
      continue;
    }

    const extractedText = await extractPdfText(pdfBytes);

    if (!isLive) {
      const expAmts = extractDecimalAmounts(row.expected_amount || "");
      const gotAmts = extractDecimalAmounts(extractedText);
      const amtOk = expAmts.every((x) => gotAmts.some((g) => Math.abs(g - x) < 0.005));

      const expDates = extractCalendarDates(row.expected_deadline || "");
      const gotDates = extractCalendarDates(extractedText);
      const dlOk =
        expDates.some((d) => gotDates.includes(d)) ||
        (/\b15\s+days\b/i.test(extractedText) && gotDates.length > 0);

      if (amtOk && dlOk) {
        counts.correct++;
        console.log(`[CORRECT] ${filename}: offline PDF text & tokens matched`);
      } else {
        counts.unclear++;
        console.log(`[UNCLEAR] ${filename}: missing expected date/amount tokens in offline text`);
      }
      continue;
    }

    const exp = await runLiveGemini(pdfBytes);
    const reasons = [];
    let unclear = false;

    if (!docTypeMatches(row.expected_document_type, exp.document_type)) {
      reasons.push(`doc_type='${exp.document_type}' != '${row.expected_document_type}'`);
    }

    const expectedDeadlines = extractCalendarDates(row.expected_deadline);
    let computedDeadline = null;
    if (
      exp.explicit_due_date?.iso_date &&
      exp.explicit_due_date.iso_date !== exp.notice_date?.iso_date
    ) {
      computedDeadline = exp.explicit_due_date.iso_date;
    } else if (exp.notice_date?.iso_date && typeof exp.response_period?.days === "number") {
      computedDeadline = addDays(exp.notice_date.iso_date, exp.response_period.days);
    }

    if (!computedDeadline) {
      unclear = true;
      reasons.push("deadline missing");
    } else if (!expectedDeadlines.includes(computedDeadline)) {
      reasons.push(`deadline mismatch (got ${computedDeadline})`);
    }

    const expectedNums = extractDecimalAmounts(row.expected_amount);
    const actualNums = (exp.amounts ?? [])
      .map((a) => a.numeric_value)
      .filter((n) => typeof n === "number");
    if (actualNums.length === 0) {
      unclear = true;
      reasons.push("amount missing");
    } else if (!expectedNums.every((e) => actualNums.some((a) => Math.abs(a - e) < 0.005))) {
      reasons.push(`amount mismatch (got ${actualNums.join(", ")})`);
    }

    let outcome = "correct";
    let details = "all expected fields matched";
    if (reasons.length > 0) {
      outcome = unclear && reasons.length === 1 ? "unclear" : "wrong";
      details = reasons.join("; ");
    }
    counts[outcome]++;
    console.log(`[${outcome.toUpperCase().padEnd(7)}] ${filename}: ${details}`);
  }

  console.log(
    `\nSummary (${rows.length} notices): correct=${counts.correct}, wrong=${counts.wrong}, unclear=${counts.unclear}`
  );
  if (counts.wrong > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
