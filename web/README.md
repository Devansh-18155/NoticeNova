# NoticeSaathi (Next.js Web App)

NoticeSaathi helps small shop owners in India understand GST notices, shop licence letters, and electricity bills in plain **English** or **Hindi**.

---

## Architecture

```text
Browser (Client-only privacy & OCR)
  ├── 1. File Validation (JPG/PNG/PDF, <= 5 MB, <= 3 PDF pages) + Photo Brightness/Blur Check
  ├── 2. Independent Text Extraction:
  │      ├── Digital PDF text via pdfjs-dist (local worker /public/pdf.worker.min.mjs)
  │      └── Scanned images & empty/garbled PDF pages -> Upscale + Grayscale -> tesseract.js (eng / eng+hin)
  ├── 3. Mask Aadhaar, PAN, GSTIN & Account Numbers before UI display
  └── 4. With explicit consent: Canvas JPEG compression (< 4 MB payload) -> POST /api/explain
           │
           ▼
Next.js App Router Server (/api/explain)
  ├── Same-origin check, sliding-window IP rate limit, 4 MB body limit, consentAccepted=true check
  ├── Google Gemini (@google/genai, GEMINI_MODEL from .env.local) reads original document independently
  ├── Structured Zod schema returns language-independent YYYY-MM-DD dates, integer days, numeric amounts & source lines
  └── Logs only timing & status metadata (zero document text, images, or API keys)
           │
           ▼
Browser Verification, Deadlines & Exports
  ├── Cross-check every AI date, response period & amount against its cited source line in OCR text
  ├── Calculate deadlines in code (notice_date + response_period.days labeled as Assumption; never defaults to today)
  └── Exports: English PDF (jsPDF) or Hindi Print-to-PDF, Copy Summary, and .ics ONLY for confirmed future deadlines
```

---

## Local Setup

1. **Install dependencies**
   ```bash
   cd web
   npm install
   ```
2. **Configure environment secrets**
   ```bash
   cp .env.example .env.local
   ```
   Edit `web/.env.local` and set your real `GEMINI_API_KEY` and `GEMINI_MODEL` (e.g. `gemini-3.5-flash-lite`). Never commit `.env.local`.

3. **Run locally**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

4. **Tests, Lint, Build & Sample Evaluation**
   ```bash
   npm test              # Vitest unit & route tests
   npm run lint          # ESLint
   npm run build         # TypeScript + Next.js production build
   npm run eval:samples  # Offline extraction check on web/samples/expected_results.csv
   npm run eval:samples:live  # Live Gemini evaluation (uses web/.env.local)
   ```

---

## Privacy Limits & API Protection

- **What happens to documents:** Validation, PDF text extraction, Tesseract OCR, PII masking, verification, and deadline math run in browser memory (`never stored in localStorage or a database`). When the user ticks consent and clicks **Explain Notice**, the **unmasked** compressed file is sent through `/api/explain` to Google Gemini so Gemini can read all details directly.
- **Zero text logging:** `/api/explain` logs only operational metadata (`event`, `language`, `model`, `attachmentCount`, `durationMs`, `errorCode`, `statusCode`).
- **ID masking:** Aadhaar, PAN, GSTIN, and labeled bank account numbers are masked across OCR text, summaries, action steps, source lines, `.ics` reminders, Copy Summary, and PDF reports.
- **Abuse protections & what still isn't protected:**
  - `/api/explain` enforces `consentAccepted === true`, a same-origin header check, a `4 MB` payload limit, max `3` attachments, and an in-memory sliding-window per-IP rate limiter (`10` req/min, `30` req/hr).
  - **Honest gap:** In serverless deployments (such as Vercel), in-memory rate limits reset across cold starts and separate server instances, and `x-forwarded-for` can be bypassed across rotating IPs. For a hard public spending cap before wide sharing, add Google AI Studio / Cloud budget caps, distributed rate limiting (e.g., Upstash Redis), or user authentication.

---

## Known Limitations

- **Informational only:** Output is not legal or tax advice. Users should verify details against the original notice and relevant government portal (or consult an accountant).
- **Legal start date assumption:** Adding response days (such as `within 15 days`) to the notice issue date is labeled an assumption; the legal deadline may depend on when the notice was served.
- **Hindi PDF export:** `jsPDF` standard fonts garble Devanagari glyphs (`नोटिस` etc.), so Hindi reports use browser **Print-to-PDF** (`Save as PDF`) for native font shaping.
- **OCR limits:** Heavily skewed, handwritten, shadowed, or low-resolution scans reduce OCR accuracy (`eng` reads English codes like `GSTR-3B` cleaner and faster than `eng+hin`; use the recognition-language toggle for Hindi documents).
- **Testing scope:** Automated checks cover unit tests (Vitest), TypeScript/Next.js production builds, ESLint, `/api/explain` HTTP integration calls on sample PDFs, and Node `tesseract.js` OCR checks; interactive Chrome click-through and mobile device hardware testing were not run automatically here because Chrome remote debugging was unavailable.

---

## Vercel Deployment Steps (Manual Approval Required Before Deploying)

1. Push the repository to GitHub (`web/.env.local` is ignored by `.gitignore`).
2. In **Vercel Dashboard → Add New Project**, import your GitHub repository.
3. Set **Root Directory** to `web` (Framework Preset: `Next.js`).
4. Add Environment Variables in Vercel Project Settings (**Production** & **Preview**):
   - `GEMINI_API_KEY` = your Gemini API key
   - `GEMINI_MODEL` = `gemini-3.5-flash-lite`
5. Click **Deploy**, then test all 3 sample notices + Hindi mode on the deployed URL.
