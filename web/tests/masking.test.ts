import { describe, expect, it } from "vitest";
import { maskSensitiveData } from "@/lib/masking";

describe("maskSensitiveData", () => {
  it("masks GSTIN without leaking embedded PAN or flagging standalone PAN twice", () => {
    const res = maskSensitiveData("GSTIN: 27AABCU9603R1ZM | Notice Date: 26/08/2020");
    expect(res.maskedText).toContain("27**********1ZM");
    expect(res.maskedText).not.toContain("AABCU9603R");
    expect(res.maskedText).toContain("26/08/2020");
    expect(res.detectedTypes).toEqual(["GSTIN"]);
  });

  it("masks standalone PAN, Aadhaar, and English/Hindi bank account numbers", () => {
    const input = [
      "PAN: ABCDE1234F",
      "Aadhaar: 1234 5678 9012",
      "Account No: 987654321012",
      "खाता संख्या: 112233445566",
      "Payable Amount: Rs. 12,500",
    ].join("\n");

    const res = maskSensitiveData(input);
    expect(res.maskedText).not.toContain("ABCDE1234F");
    expect(res.maskedText).toContain("XXXXXX234F");
    expect(res.maskedText).not.toContain("1234 5678 9012");
    expect(res.maskedText).toContain("XXXX-XXXX-9012");
    expect(res.maskedText).not.toContain("987654321012");
    expect(res.maskedText).not.toContain("112233445566");
    expect(res.maskedText).toContain("Rs. 12,500");
    expect(res.detectedTypes).toEqual(
      expect.arrayContaining(["PAN", "Aadhaar", "Account Number"])
    );
  });
});
