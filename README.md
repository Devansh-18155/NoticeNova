# NoticeSaathi

**Every notice, made simple. / हर नोटिस, आसान भाषा में।**

NoticeSaathi helps small shop owners in India understand GST notices, shop licence letters and electricity bills. Upload a photo or PDF to get a plain explanation in Hindi or English, with action steps, dates, amounts and the source lines behind them.

> NoticeSaathi is for information only. It is not legal or tax advice. Always check the original document.

**Live demo:** _add your Vercel link_
**Demo video:** _add link_

<!-- Add a screenshot: ![NoticeSaathi](docs/screenshot.png) -->

## Features

- Upload JPG, PNG or PDF (up to 5 MB and 3 pages)
- OCR in the browser for English and Hindi
- AI explanation and action checklist
- Dates and amounts checked against the extracted text
- Deadlines calculated in code, with a warning when they have passed
- PDF summary marked Verified or Unverified
- Calendar reminder (`.ics`) for a confirmed future deadline
- Sample mode with fake notices

## How it works

```text
Upload → OCR (browser) ─────────────┐
   └──→ /api/explain → Gemini → Zod ┴→ Verify → Deadline → Results
```

The AI reads the image and OCR reads it separately. The app then compares the two. A match lowers the risk of error but does not guarantee the result is right.

## Tech stack

Next.js (App Router), TypeScript, Tailwind CSS, Tesseract.js, PDF.js, Google Gemini, Zod and Vitest.

## Run locally

```bash
git clone <your-repo-url>
cd <repo-folder>/web
npm install
cp .env.example .env.local   # Windows: copy .env.example .env.local
npm run dev
```

Add these to `.env.local`:

```text
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
```

Open http://localhost:3000.

```bash
npm test
npm run build
```

## Deploy on Vercel

1. Import the repository.
2. Set **Root Directory** to `web`.
3. Add `GEMINI_API_KEY` and `GEMINI_MODEL` as environment variables.
4. Deploy.

## Privacy

- **The original, unmasked image or file is sent to Google Gemini** after you give consent.
- Aadhaar, PAN, GSTIN and account numbers are masked in displayed text only. Masking relies on pattern matching and may miss some.
- Hide sensitive details before uploading. Use fake or anonymised notices for testing.

## Known limitations

- OCR can misread blurry, tilted or handwritten documents.
- A calculated deadline assumes counting starts on the notice date. The legal start date may differ.
- The AI can make mistakes even when dates match.
- In-memory request limits are not a reliable cost cap on serverless hosting.

## Test results

| Notices tested | Correct | Wrong | Unclear |
|---|---|---|---|
| _not yet measured_ | - | - | - |

## Project structure

- `web/`: the current Next.js app
- Root `app.py` and `src/`: the earlier Streamlit prototype

## Author

_Your name, GitHub and contact_
