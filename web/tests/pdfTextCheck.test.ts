import { describe, expect, it } from "vitest";
import { assessDigitalPdfText, joinPdfTextItems } from "@/lib/pdfTextCheck";

describe("joinPdfTextItems", () => {
  it("groups items by Y coordinate so separate rows stay on separate lines", () => {
    const text = joinPdfTextItems([
      { str: "Reference No: ZA070820000129Z", transform: [1, 0, 0, 1, 50, 720] },
      { str: "Date: 26/08/2020", transform: [1, 0, 0, 1, 400, 700] },
    ]);
    expect(text).toBe("Reference No: ZA070820000129Z\nDate: 26/08/2020");
  });
});

describe("assessDigitalPdfText", () => {
  it("accepts clean English digital PDF text", () => {
    const res = assessDigitalPdfText(
      "Notice to return defaulter u/s 46 for not filing return GSTR-3B within 15 days."
    );
    expect(res).toEqual({ usable: true, reason: null });
  });

  it("accepts clean Hindi Devanagari PDF text", () => {
    const res = assessDigitalPdfText(
      "कार्यालय जिला अधिकारी: दुकान लाइसेंस नवीनीकरण सूचना, अंतिम तिथि 15 दिन के भीतर जमा करें।"
    );
    expect(res).toEqual({ usable: true, reason: null });
  });

  it("rejects empty/short text so scanner fallback triggers", () => {
    const res = assessDigitalPdfText("Page 1");
    expect(res.usable).toBe(false);
    expect(res.reason).toBe("too_short");
  });

  it("rejects Unicode replacement character mojibake and falls back to OCR", () => {
    const res = assessDigitalPdfText(
      "Notice Ref: \uFFFD\uFFFD\uFFFD\uFFFD\uFFFD Date: 26/08/2020 Amount: 12500"
    );
    expect(res.usable).toBe(false);
    expect(res.reason).toBe("replacement_chars");
  });

  it("rejects legacy non-Unicode KrutiDev-style Hindi garbled PDF text", () => {
    const res = assessDigitalPdfText(
      "dk;kZy; ftyk eftLVªsV ;g lwpuk fuf'pr frfFk ds Hkhrj tek djsaA"
    );
    expect(res.usable).toBe(false);
    expect(res.reason).toBe("garbled_symbols");
  });
});
