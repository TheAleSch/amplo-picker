import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ColorFormat, OklchColor } from "./types";

// Count culori's gamut mapping: it bisects chroma, so it dominates the cost
// of formatting an out-of-gamut color on every drag frame.
const counts = vi.hoisted(() => ({ built: 0, mapped: 0 }));
vi.mock("culori", async (importOriginal) => {
  const culori = await importOriginal<typeof import("culori")>();
  return {
    ...culori,
    toGamut: (...args: Parameters<typeof culori.toGamut>) => {
      counts.built++;
      const mapper = culori.toGamut(...args);
      return (color: Parameters<typeof mapper>[0]) => {
        counts.mapped++;
        return mapper(color);
      };
    },
  };
});

import { formatAll, formatColor } from "./color";
import { useColorPicker } from "../hooks/use-color-picker";

// Recorded before the mapping was shared between formats.
const EXPECTED: Array<[OklchColor, Record<ColorFormat, string>]> = [
  [
    { l: 0.7, c: 0.4, h: 30, alpha: 1 },
    {
      hex: "#FF5843",
      rgb: "rgb(255, 88, 67)",
      hsl: "hsl(6.57 100% 63.22%)",
      hsb: "color(--hsv 6.57 0.7356 1)",
      oklch: "oklch(0.7 0.4 30)",
      oklab: "oklab(0.7 0.3464 0.2)",
      p3: "color(display-p3 1 0.285 0.1926)",
    },
  ],
  [
    { l: 0.85, c: 0.35, h: 145, alpha: 0.5 },
    {
      hex: "#00FC1280",
      rgb: "rgba(0, 252, 18, 0.5)",
      hsl: "hsl(124.25 100% 49.42% / 0.5)",
      hsb: "color(--hsv 124.25 1 0.9885 / 0.5)",
      oklch: "oklch(0.85 0.35 145 / 0.5)",
      oklab: "oklab(0.85 -0.2867 0.2008 / 0.5)",
      p3: "color(display-p3 0.2196 0.9923 0.13 / 0.5)",
    },
  ],
  [
    { l: 0.45, c: 0.38, h: 264, alpha: 1 },
    {
      hex: "#0500FF",
      rgb: "rgb(5, 0, 255)",
      hsl: "hsl(241.16 100% 50%)",
      hsb: "color(--hsv 241.16 1 1)",
      oklch: "oklch(0.45 0.38 264)",
      oklab: "oklab(0.45 -0.0397 -0.3779)",
      p3: "color(display-p3 0 0 1)",
    },
  ],
  [
    { l: 0.98, c: 0.2, h: 100, alpha: 1 },
    {
      hex: "#FFFB8B",
      rgb: "rgb(255, 251, 139)",
      hsl: "hsl(57.87 100% 77.19%)",
      hsb: "color(--hsv 57.87 0.4562 1)",
      oklch: "oklch(0.98 0.2 100)",
      oklab: "oklab(0.98 -0.0347 0.197)",
      p3: "color(display-p3 1 0.9864 0.5869)",
    },
  ],
];

describe("formatAll on out-of-gamut colors", () => {
  beforeEach(() => {
    counts.built = 0;
    counts.mapped = 0;
  });

  it("output is unchanged and matches formatColor per format", () => {
    for (const [color, expected] of EXPECTED) {
      expect(formatAll(color)).toEqual(expected);
      for (const [format, css] of Object.entries(expected)) {
        expect(formatColor(color, format as ColorFormat)).toBe(css);
      }
    }
  });

  it("maps once per gamut and builds no mapper per call", () => {
    formatAll({ l: 0.71, c: 0.4, h: 31, alpha: 1 });
    expect(counts).toEqual({ built: 0, mapped: 2 }); // sRGB + P3
  });

  it("reuses the last result for an equal color, without sharing the record", () => {
    const color = { l: 0.72, c: 0.4, h: 32, alpha: 1 };
    const first = formatAll(color);
    const { hex } = first;
    first.hex = "mutated by the consumer";
    counts.mapped = 0;
    expect(formatAll({ ...color }).hex).toBe(hex);
    expect(counts.mapped).toBe(0);
    // Any channel differing is a different color.
    expect(formatAll({ ...color, alpha: 0.5 }).hex).not.toBe(hex);
  });

  it("formats a committed color once across emit and render", () => {
    const { result } = renderHook(() =>
      useColorPicker({
        defaultValue: "oklch(0.5 0 0)",
        onValueChange: () => {},
      }),
    );
    counts.mapped = 0;
    act(() => result.current.setColor({ l: 0.73, c: 0.4, h: 33, alpha: 1 }));
    expect(result.current.formatStrings.oklch).toBe("oklch(0.73 0.4 33)");
    expect(counts.mapped).toBe(2);
  });
});
