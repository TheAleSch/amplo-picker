import { fireEvent, render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { GradientPicker } from "../../fill-picker";
import { DEFAULT_LINEAR } from "../../lib/gradient";

describe("<GradientPicker.AnglePad>", () => {
  it("returns null for radial gradients", () => {
    render(
      <GradientPicker.Root defaultValue={{ type: "radial", shape: "circle", center: { x: 0.5, y: 0.5 }, size: "farthest-corner", interp: "oklch", stops: [{ color: { l: 0, c: 0, h: 0, alpha: 1 }, position: 0 }, { color: { l: 1, c: 0, h: 0, alpha: 1 }, position: 1 }] }}>
        <GradientPicker.AnglePad data-testid="pad" />
      </GradientPicker.Root>,
    );
    expect(screen.queryByTestId("pad")).toBeNull();
  });

  it("exposes a slider role with the current angle for linear gradients", () => {
    render(
      <GradientPicker.Root defaultValue={{ type: "linear", angle: 45, interp: "oklch", stops: [{ color: { l: 0, c: 0, h: 0, alpha: 1 }, position: 0 }, { color: { l: 1, c: 0, h: 0, alpha: 1 }, position: 1 }] }}>
        <GradientPicker.AnglePad />
      </GradientPicker.Root>,
    );
    const slider = screen.getByRole("slider", { name: /angle/i });
    expect(slider).toHaveAttribute("aria-valuenow", "45");
  });

  it.each([
    ["middle", 1, 4],
    ["right", 2, 2],
  ])("ignores a %s-button drag", (_name, button, buttons) => {
    const onValueChange = vi.fn();
    render(
      <GradientPicker.Root defaultValue={DEFAULT_LINEAR} onValueChange={onValueChange}>
        <GradientPicker.AnglePad />
      </GradientPicker.Root>,
    );
    const pad = screen.getByRole("slider", { name: /angle/i });
    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 30, clientY: 5, button, buttons });
    fireEvent.pointerMove(pad, { pointerId: 1, clientX: 5, clientY: 30, buttons });
    expect(onValueChange).not.toHaveBeenCalled();
  });

  // End wrapped 360 back to 0, making it a duplicate of Home.
  it("End goes to the last degree, Home to the first", () => {
    render(
      <GradientPicker.Root defaultValue={DEFAULT_LINEAR}>
        <GradientPicker.AnglePad />
      </GradientPicker.Root>,
    );
    const pad = screen.getByRole("slider", { name: /angle/i });
    fireEvent.keyDown(pad, { key: "End" });
    expect(pad).toHaveAttribute("aria-valuenow", "359");
    fireEvent.keyDown(pad, { key: "Home" });
    expect(pad).toHaveAttribute("aria-valuenow", "0");
  });
});
