import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { Root } from "./root";
import { Area, type AreaMode } from "./area";
import { findMaxChroma } from "../lib/color";
import type { Gamut } from "../lib/types";

vi.mock("../lib/color", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/color")>();
  return { ...actual, findMaxChroma: vi.fn(actual.findMaxChroma) };
});

const RESOLUTION = 8;

// The warning lines are only computed once a 2D context exists.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    (() => ({
      createImageData: (w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
      }),
      putImageData: () => {},
    })) as never,
  );
  vi.mocked(findMaxChroma).mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

function linesFor(mode: AreaMode, gamut: Gamut, hue: number): string[] {
  const { container } = render(
    <Root defaultValue={{ l: 0.65, c: 0.1, h: hue, alpha: 1 }}>
      <Area mode={mode} gamut={gamut} resolution={RESOLUTION} />
    </Root>,
  );
  // Each line is stroked twice (dark halo + light core) with the same `d`.
  return [...container.querySelectorAll("svg g path:first-child")].map(
    (p) => p.getAttribute("d")!,
  );
}

describe("Area warning lines", () => {
  // Recorded from the per-sample implementation, before the lookup table:
  // the optimization must not move a single point.
  it.each<[AreaMode, Gamut, number]>([
    ["oklch-cl", "p3", 30],
    ["oklch-cl", "rec2020", 30],
    ["oklch-cl", "rec2020", 145.5],
    ["oklch-hc", "p3", 30],
    ["oklch-hc", "rec2020", 30],
    ["hsv-sv", "p3", 145.5],
    ["hsv-sv", "rec2020", 30],
  ])("%s in %s at hue %d keeps its geometry", (mode, gamut, hue) => {
    const lines = linesFor(mode, gamut, hue);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines).toMatchSnapshot();
  });

  // Max chroma varies along one axis only, so 129 lookups cover the 129×129
  // grid, and both rec2020 lines share them. The per-sample version ran
  // ~33 000 bisections on every tick of a hue drag.
  it.each<AreaMode>(["oklch-cl", "oklch-hc"])(
    "looks max chroma up once per grid line in %s",
    (mode) => {
      linesFor(mode, "rec2020", 30);
      // One table for the lines, one for the gradient, and a handful for the
      // bead position and value text of each render.
      expect(vi.mocked(findMaxChroma).mock.calls.length).toBeLessThanOrEqual(
        129 + RESOLUTION + 10,
      );
    },
  );
});
