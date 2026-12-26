import * as React from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Root } from "@/registry/new-york/ui/fill-picker/parts/root";
import type { OklchColor } from "@/registry/new-york/ui/fill-picker/lib/types";
import { Hue } from "./hue";
import { Lightness } from "./lightness";
import { Alpha } from "./alpha";

// See hue.test.tsx: edge alignment hides the thumb until rects are non-zero.
const originalRect = HTMLElement.prototype.getBoundingClientRect;
beforeAll(() => {
  HTMLElement.prototype.getBoundingClientRect = function () {
    return {
      x: 0, y: 0, top: 0, left: 0, right: 200, bottom: 12,
      width: 200, height: 12,
      toJSON() { return {}; },
    } as DOMRect;
  };
});
afterAll(() => {
  HTMLElement.prototype.getBoundingClientRect = originalRect;
});

// Same contract as the classic parts: the consumer's handler runs first and
// `preventDefault()` vetoes ours. Base UI handles presses on the Control and
// keys on the thumb input, both *below* Slider.Root: a handler left on the
// root ran too late to veto a press and never saw arrow keys at all (Base UI
// stops their propagation).
type Part = React.ComponentType<React.HTMLAttributes<HTMLDivElement>>;

const START: OklchColor = { l: 0.5, c: 0.1, h: 120, alpha: 0.5 };

async function setup(Component: Part, props: React.HTMLAttributes<HTMLDivElement>) {
  const onValueChange = vi.fn<(c: OklchColor) => void>();
  render(
    <Root defaultValue={START} defaultFormat="oklch" onValueChange={onValueChange}>
      <Component data-testid="part" {...props} />
    </Root>,
  );
  await act(async () => {});
  const root = screen.getByTestId("part");
  const control = root.firstElementChild as HTMLElement;
  control.setPointerCapture = () => {};
  return { root, control, input: screen.getByRole("slider"), onValueChange };
}

describe.each<[string, Part]>([
  ["Hue", Hue],
  ["Lightness", Lightness],
  ["Alpha", Alpha],
])("fill-picker-base <%s> consumer props", (_name, Component) => {
  it("calls a consumer onPointerDown and still drags", async () => {
    const onPointerDown = vi.fn();
    const { control, onValueChange } = await setup(Component, { onPointerDown });
    fireEvent.pointerDown(control, { clientX: 30, clientY: 6, pointerId: 1, buttons: 1 });
    expect(onPointerDown).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    fireEvent.pointerMove(document, { clientX: 150, clientY: 6, pointerId: 1, buttons: 1 });
    fireEvent.pointerMove(document, { clientX: 160, clientY: 6, pointerId: 1, buttons: 1 });
    fireEvent.pointerMove(document, { clientX: 170, clientY: 6, pointerId: 1, buttons: 1 });
    expect(onValueChange.mock.calls.length).toBeGreaterThan(1);
    fireEvent.pointerUp(document, { pointerId: 1 });
  });

  it("calls a consumer onKeyDown and still steps", async () => {
    const onKeyDown = vi.fn();
    const { input, onValueChange } = await setup(Component, { onKeyDown });
    fireEvent.keyDown(input, { key: "ArrowRight" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });

  it("skips its own handling when the consumer prevents default", async () => {
    const { control, input, onValueChange } = await setup(Component, {
      onPointerDown: (e) => e.preventDefault(),
      onKeyDown: (e) => e.preventDefault(),
    });
    fireEvent.pointerDown(control, { clientX: 30, clientY: 6, pointerId: 1, buttons: 1 });
    fireEvent.keyDown(input, { key: "ArrowRight" });
    expect(onValueChange).not.toHaveBeenCalled();
  });

  // Base UI ignores non-primary buttons, but its document listeners outlive a
  // canceled drag, so the press must not count as the one they follow.
  it("ignores a right-button press after an interrupted drag", async () => {
    const { control, onValueChange } = await setup(Component, {});
    const mouse = (clientX: number, button: number, buttons: number) => ({
      clientX, clientY: 6, pointerId: 1, pointerType: "mouse", button, buttons,
    });
    fireEvent.pointerDown(control, mouse(30, 0, 1));
    fireEvent.pointerCancel(control, { pointerId: 1, pointerType: "mouse" });
    onValueChange.mockClear();
    fireEvent.pointerDown(control, mouse(30, 2, 2));
    fireEvent.pointerMove(document, mouse(150, -1, 2));
    expect(onValueChange).not.toHaveBeenCalled();
  });

  // Base UI starts touch drags from its own native `touchstart` listener,
  // which knows nothing about the pointerdown the consumer prevented.
  describe("touch", () => {
    const touch = (target: Node, type: string, clientX: number, identifier = 1) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      const point = { identifier, clientX, clientY: 6 };
      Object.assign(event, { changedTouches: [point], touches: [point] });
      act(() => void target.dispatchEvent(event));
    };
    const swipe = (target: HTMLElement, afterPointerDown?: () => void) => {
      fireEvent.pointerDown(target, {
        clientX: 30, clientY: 6, pointerId: 1, pointerType: "touch", buttons: 1,
      });
      afterPointerDown?.();
      touch(target, "touchstart", 30);
      touch(document, "touchmove", 150);
      touch(document, "touchmove", 170);
      touch(document, "touchend", 170);
      fireEvent.pointerUp(document, { pointerId: 1, pointerType: "touch" });
    };

    it.each(["control", "thumb input"])(
      "a prevented pointerdown on the %s stops the drag",
      async (where) => {
        const { control, input, onValueChange } = await setup(Component, {
          onPointerDown: (e) => e.preventDefault(),
        });
        swipe(where === "control" ? control : input);
        expect(onValueChange).not.toHaveBeenCalled();
      },
    );

    it("vetoes one press only", async () => {
      let veto = true;
      const { control, onValueChange } = await setup(Component, {
        onPointerDown: (e) => {
          if (veto) e.preventDefault();
        },
      });
      swipe(control);
      expect(onValueChange).not.toHaveBeenCalled();
      veto = false;
      // The pointerdown alone changes the value. Only the touch events after
      // it show that the veto is gone.
      swipe(control, () => onValueChange.mockClear());
      expect(onValueChange).toHaveBeenCalled();
    });

    // The stubbed rects make the thumb as wide as the track, which leaves two
    // values: the minimum left of x = 100 and the maximum right of it. Moves
    // below cross that line so each one is a change.
    //
    // Base UI never hears about a cancel: its document listeners outlive the
    // drag and would follow the next finger, vetoed or not. Either cancel event
    // must do on its own: with both sent, one listener hides the other's loss.
    it.each([
      ["pointercancel", ["pointercancel"]],
      ["touchcancel", ["touchcancel"]],
      ["both cancels", ["pointercancel", "touchcancel"]],
    ])("vetoes the touch after a drag interrupted by %s", async (_cancel, cancels) => {
      let veto = false;
      const { control, onValueChange } = await setup(Component, {
        onPointerDown: (e) => {
          if (veto) e.preventDefault();
        },
      });
      const press = (pointerId: number) =>
        fireEvent.pointerDown(control, {
          clientX: 30, clientY: 6, pointerId, pointerType: "touch", buttons: 1,
        });
      press(1);
      touch(control, "touchstart", 30);
      touch(document, "touchmove", 150);
      if (cancels.includes("pointercancel"))
        fireEvent.pointerCancel(control, { pointerId: 1, pointerType: "touch" });
      if (cancels.includes("touchcancel")) touch(control, "touchcancel", 150);
      onValueChange.mockClear();

      veto = true;
      press(2);
      touch(control, "touchstart", 30);
      touch(document, "touchmove", 60);
      fireEvent.pointerMove(document, {
        clientX: 170, clientY: 6, pointerId: 2, pointerType: "touch", buttons: 1,
      });
      expect(onValueChange).not.toHaveBeenCalled();
      touch(document, "touchend", 170);
      fireEvent.pointerUp(document, { pointerId: 2, pointerType: "touch" });

      veto = false;
      press(3);
      touch(control, "touchstart", 30);
      onValueChange.mockClear();
      touch(document, "touchmove", 150);
      expect(onValueChange).toHaveBeenCalledTimes(1);
    });

    it("a vetoed second finger leaves the first one's drag alone", async () => {
      let veto = false;
      const { control, onValueChange } = await setup(Component, {
        onPointerDown: (e) => {
          if (veto) e.preventDefault();
        },
      });
      const at = (pointerId: number, clientX: number) => ({
        clientX, clientY: 6, pointerId, pointerType: "touch", buttons: 1,
      });
      fireEvent.pointerDown(control, at(1, 30));
      touch(control, "touchstart", 30, 1);
      veto = true;
      fireEvent.pointerDown(control, at(2, 60));
      touch(control, "touchstart", 60, 2);
      onValueChange.mockClear();
      fireEvent.pointerMove(document, at(2, 170));
      touch(document, "touchmove", 170, 2);
      expect(onValueChange).not.toHaveBeenCalled();
      fireEvent.pointerMove(document, at(1, 150));
      touch(document, "touchmove", 30, 1);
      expect(onValueChange).toHaveBeenCalledTimes(2);

      // Base UI ends its drag on any finger's release, so the vetoed one's
      // must not reach it. The rest of the page still hears about it.
      const onPointerUp = vi.fn();
      document.body.addEventListener("pointerup", onPointerUp, { once: true });
      fireEvent.pointerUp(control, { pointerId: 2, pointerType: "touch" });
      touch(control, "touchend", 170, 2);
      expect(onPointerUp).toHaveBeenCalledTimes(1);
      onValueChange.mockClear();
      fireEvent.pointerMove(document, at(1, 150));
      touch(document, "touchmove", 30, 1);
      expect(onValueChange).toHaveBeenCalledTimes(2);

      // The first finger's own release does end it.
      fireEvent.pointerUp(control, { pointerId: 1, pointerType: "touch" });
      touch(control, "touchend", 30, 1);
      onValueChange.mockClear();
      fireEvent.pointerMove(document, at(1, 150));
      touch(document, "touchmove", 150, 1);
      expect(onValueChange).not.toHaveBeenCalled();
    });

    it("the finger that took over a drag keeps it when the first one lifts", async () => {
      const { control, onValueChange } = await setup(Component, {});
      const at = (pointerId: number, clientX: number) => ({
        clientX, clientY: 6, pointerId, pointerType: "touch", buttons: 1,
      });
      fireEvent.pointerDown(control, at(1, 30));
      touch(control, "touchstart", 30, 1);
      fireEvent.pointerDown(control, at(2, 30));
      touch(control, "touchstart", 30, 2);
      fireEvent.pointerUp(control, { pointerId: 1, pointerType: "touch" });
      touch(control, "touchend", 30, 1);
      onValueChange.mockClear();
      fireEvent.pointerMove(document, at(2, 150));
      touch(document, "touchmove", 30, 2);
      expect(onValueChange).toHaveBeenCalledTimes(2);
    });

    it("lets other document listeners hear a finger that never touched it lift", async () => {
      const { control } = await setup(Component, {});
      fireEvent.pointerDown(control, {
        clientX: 30, clientY: 6, pointerId: 1, pointerType: "touch", buttons: 1,
      });
      // Finger 2 was never on this slider: its release belongs to others.
      const late = vi.fn();
      document.addEventListener("pointerup", late);
      fireEvent.pointerUp(document.body, { pointerId: 2, pointerType: "touch" });
      document.removeEventListener("pointerup", late);
      expect(late).toHaveBeenCalledTimes(1);
    });

    it("drags without a consumer handler", async () => {
      const { control, onValueChange } = await setup(Component, {});
      // No pointerdown: proves the touch path alone moves the value.
      touch(control, "touchstart", 30);
      touch(document, "touchmove", 150);
      touch(document, "touchend", 150);
      expect(onValueChange).toHaveBeenCalledTimes(2);
    });
  });

  it("applies consumer style and keeps the track gradient", async () => {
    const { root } = await setup(Component, { style: { width: 200 } });
    expect(root.style.width).toBe("200px");
    expect(root.innerHTML).toContain("linear-gradient(to right,");
  });
});
