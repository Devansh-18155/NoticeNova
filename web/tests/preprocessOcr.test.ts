import { describe, expect, it } from "vitest";
import { OCR_MAX_DIM_PX, OCR_MIN_WIDTH_PX } from "@/lib/constants";
import { computeUpscaledDimensions, convertRgbaToGrayscale } from "@/lib/preprocessOcr";

describe("preprocessOcr", () => {
  it("upscales small cropped notices to at least OCR_MIN_WIDTH_PX without exceeding cap", () => {
    const small = computeUpscaledDimensions(400, 300);
    expect(small.width).toBeGreaterThanOrEqual(OCR_MIN_WIDTH_PX);
    expect(small.scale).toBe(4);

    const medium = computeUpscaledDimensions(1000, 700);
    expect(medium.width).toBe(2000);
    expect(medium.height).toBe(1400);
    expect(medium.scale).toBe(2);

    const huge = computeUpscaledDimensions(3200, 2400);
    expect(huge.width).toBe(3200);
    expect(huge.scale).toBe(1);
    expect(huge.width).toBeLessThanOrEqual(3200);

    const tall = computeUpscaledDimensions(900, 2000);
    expect(Math.max(tall.width, tall.height)).toBeLessThanOrEqual(OCR_MAX_DIM_PX);
  });

  it("converts RGB pixels cleanly to luminance grayscale preserving alpha", () => {
    // Pure red, green, blue pixels
    const rgba = new Uint8ClampedArray([
      255, 0, 0, 255,
      0, 255, 0, 200,
      0, 0, 255, 128,
    ]);
    const gray = convertRgbaToGrayscale(rgba);

    // Pixel 0: 0.299 * 255 = 76
    expect(gray[0]).toBe(76);
    expect(gray[1]).toBe(76);
    expect(gray[2]).toBe(76);
    expect(gray[3]).toBe(255);

    // Pixel 1: 0.587 * 255 = 150
    expect(gray[4]).toBe(150);
    expect(gray[5]).toBe(150);
    expect(gray[6]).toBe(150);
    expect(gray[7]).toBe(200);

    // Pixel 2: 0.114 * 255 = 29
    expect(gray[8]).toBe(29);
    expect(gray[9]).toBe(29);
    expect(gray[10]).toBe(29);
    expect(gray[11]).toBe(128);
  });
});
