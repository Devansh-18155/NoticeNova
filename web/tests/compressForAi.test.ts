import { describe, expect, it } from "vitest";
import {
  computeAiResizeDimensions,
  uint8ArrayToBase64,
} from "@/lib/compressForAi";

describe("compressForAi helpers", () => {
  it("keeps smaller images unscaled and shrinks oversized images proportionally", () => {
    expect(computeAiResizeDimensions(1200, 900)).toEqual({
      width: 1200,
      height: 900,
      scaled: false,
    });
    expect(computeAiResizeDimensions(4000, 3000)).toEqual({
      width: 2000,
      height: 1500,
      scaled: true,
    });
  });

  it("encodes large Uint8Array buffers cleanly to base64", () => {
    const buf = new Uint8Array(75_000).fill(65); // 'A'
    const encoded = uint8ArrayToBase64(buf);
    expect(encoded.length).toBe(100_000);
  });
});
