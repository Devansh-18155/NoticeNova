import { describe, expect, it } from "vitest";
import { analyzeRgbaImageQuality } from "@/lib/quality";

function makeSolidBuffer(width: number, height: number, value: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    buf[o] = value;
    buf[o + 1] = value;
    buf[o + 2] = value;
    buf[o + 3] = 255;
  }
  return buf;
}

function makeSharpTextLikeBuffer(width: number, height: number): Uint8ClampedArray {
  // White paper background with crisp dark alternating horizontal text bars
  const buf = makeSolidBuffer(width, height, 235);
  for (let y = 4; y < height - 4; y += 6) {
    for (let x = 8; x < width - 8; x += 2) {
      const idx = (y * width + x) * 4;
      buf[idx] = 20;
      buf[idx + 1] = 20;
      buf[idx + 2] = 20;
    }
  }
  return buf;
}

describe("analyzeRgbaImageQuality (Canvas thresholds)", () => {
  it("flags dark underexposed frames", () => {
    const dark = makeSharpTextLikeBuffer(64, 64);
    for (let i = 0; i < dark.length; i += 4) {
      dark[i] = Math.min(35, dark[i]);
      dark[i + 1] = Math.min(35, dark[i + 1]);
      dark[i + 2] = Math.min(35, dark[i + 2]);
    }
    const res = analyzeRgbaImageQuality(dark, 64, 64);
    expect(res.isTooDark).toBe(true);
    expect(res.isOk).toBe(false);
    expect(res.brightness).toBeLessThan(60);
  });

  it("flags blurry low-contrast images", () => {
    // Smooth gradient has high brightness but near-zero Laplacian variance
    const width = 64;
    const height = 64;
    const blurry = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const val = 170 + Math.round((x / width) * 20);
        const o = (y * width + x) * 4;
        blurry[o] = val;
        blurry[o + 1] = val;
        blurry[o + 2] = val;
        blurry[o + 3] = 255;
      }
    }
    const res = analyzeRgbaImageQuality(blurry, width, height);
    expect(res.isTooDark).toBe(false);
    expect(res.isBlurry).toBe(true);
    expect(res.isOk).toBe(false);
  });

  it("passes bright sharp document frames", () => {
    const sharp = makeSharpTextLikeBuffer(64, 64);
    const res = analyzeRgbaImageQuality(sharp, 64, 64);
    expect(res.isTooDark).toBe(false);
    expect(res.isBlurry).toBe(false);
    expect(res.isOk).toBe(true);
  });
});
