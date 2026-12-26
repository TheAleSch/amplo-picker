import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Root } from "./root";
import { Area } from "./area";
import { Hue } from "./hue";
import { Lightness } from "./lightness";
import { Chroma } from "./chroma";
import { Alpha } from "./alpha";
import type { OklchColor } from "../lib/types";

// Consumer props were spread after the internal ones, so an `onPointerDown`
// (analytics, focus bookkeeping…) silently disabled dragging and any `style`
// wiped the track gradient.
type Part = React.ComponentType<React.HTMLAttributes<HTMLDivElement>>;

const START: OklchColor = { l: 0.5, c: 0.1, h: 120, alpha: 0.5 };

function setup(Component: Part, props: React.HTMLAttributes<HTMLDivElement>) {
  const onValueChange = vi.fn<(c: OklchColor) => void>();
  render(
    <Root defaultValue={START} defaultFormat="oklch" onValueChange={onValueChange}>
      <Component data-testid="part" {...props} />
    </Root>,
  );
  const el = screen.getByTestId("part");
  el.getBoundingClientRect = () =>
    ({
      x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100,
      toJSON() { return {}; },
    }) as DOMRect;
  el.setPointerCapture = () => {};
  el.releasePointerCapture = () => {};
  return { el, onValueChange };
}

const parts: [string, Part][] = [
  ["Area", Area],
  ["Hue", Hue],
  ["Lightness", Lightness],
  ["Chroma", Chroma],
  ["Alpha", Alpha],
];

describe.each(parts)("<%s> composes consumer handlers", (_name, Component) => {
  it("calls a consumer onPointerDown and still drags", () => {
    const onPointerDown = vi.fn();
    const { el, onValueChange } = setup(Component, { onPointerDown });
    fireEvent.pointerDown(el, { clientX: 30, clientY: 30, pointerId: 1, buttons: 1 });
    expect(onPointerDown).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    fireEvent.pointerMove(el, { clientX: 150, clientY: 60, pointerId: 1, buttons: 1 });
    expect(onValueChange).toHaveBeenCalledTimes(2);
  });

  it("calls a consumer onKeyDown and still steps", () => {
    const onKeyDown = vi.fn();
    const { el, onValueChange } = setup(Component, { onKeyDown });
    fireEvent.keyDown(el, { key: "ArrowRight" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });

  it("skips its own handling when the consumer prevents default", () => {
    const { el, onValueChange } = setup(Component, {
      onPointerDown: (e) => e.preventDefault(),
      onKeyDown: (e) => e.preventDefault(),
    });
    fireEvent.pointerDown(el, { clientX: 30, clientY: 30, pointerId: 1, buttons: 1 });
    fireEvent.pointerMove(el, { clientX: 150, clientY: 60, pointerId: 1, buttons: 1 });
    fireEvent.keyDown(el, { key: "ArrowRight" });
    expect(onValueChange).not.toHaveBeenCalled();
  });
});

describe.each(parts.filter(([name]) => !["Area", "Alpha"].includes(name)))(
  "<%s> merges consumer style",
  (_name, Component) => {
    it("applies consumer keys and keeps the track gradient", () => {
      const { el } = setup(Component, { style: { width: 200, opacity: 0.5 } });
      expect(el.style.width).toBe("200px");
      expect(el.style.opacity).toBe("0.5");
      expect(el.getAttribute("style")).toContain("linear-gradient(to right, oklch(");
    });

    it.each<React.CSSProperties>([
      { background: "red" },
      { backgroundImage: "none" },
    ])("does not let %o replace the gradient", (style) => {
      const { el } = setup(Component, { style });
      expect(el.getAttribute("style")).toContain("linear-gradient(to right, oklch(");
    });
  },
);
