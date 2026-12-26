import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { Root } from "./root";
import { Area } from "./area";

// A canvas hands back the context it was first asked for and ignores the
// options of every later `getContext` call. The stub reproduces that, since
// it is exactly what pinned the area to sRGB after hydration.
const contexts = new WeakMap<HTMLCanvasElement, { colorSpace: string; paints: number }>();

function stubGetContext(
  this: HTMLCanvasElement,
  _type: string,
  opts?: CanvasRenderingContext2DSettings,
) {
  let state = contexts.get(this);
  if (!state) {
    state = { colorSpace: opts?.colorSpace ?? "srgb", paints: 0 };
    contexts.set(this, state);
  }
  const ctx = state;
  return {
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
    }),
    putImageData: () => {
      ctx.paints++;
    },
  };
}

describe("Area canvas color space", () => {
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      stubGetContext as never,
    );
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({
          matches: query === "(color-gamut: p3)",
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const ui = (
    <Root defaultValue="oklch(0.7 0.18 120)">
      <Area resolution={8} />
    </Root>
  );

  it("paints in display-p3 after hydrating server markup on a P3 display", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    container.innerHTML = renderToString(ui);
    render(ui, { container, hydrate: true });

    const state = contexts.get(container.querySelector("canvas")!);
    expect(state?.colorSpace).toBe("display-p3");
    expect(state?.paints).toBeGreaterThan(0);
  });
});
