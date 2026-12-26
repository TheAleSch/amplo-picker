import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Root } from "@/registry/new-york/ui/fill-picker/parts/root";
import type { ColorFormat } from "@/registry/new-york/ui/fill-picker/lib/types";
import { ChannelInput } from "./channel-input";

// Blur used to commit the displayed hex even when nothing was typed, so
// tabbing through the field clipped a P3 color to sRGB.
describe("ChannelInput (Base UI) hex field blur without edits", () => {
  it("focus + blur leaves an out-of-sRGB color untouched", () => {
    const onValueChange = vi.fn();
    render(
      <Root
        defaultValue="color(display-p3 0 1 0)"
        defaultFormat="hex"
        onValueChange={onValueChange}
      >
        <ChannelInput showFormat={false} />
      </Root>,
    );
    const hex = screen.getByLabelText("Hex value");
    fireEvent.focus(hex);
    fireEvent.blur(hex);
    fireEvent.keyDown(hex, { key: "Enter" });
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("a typed edit still commits on blur", () => {
    const onValueChange = vi.fn();
    render(
      <Root defaultValue="#ff0000" defaultFormat="hex" onValueChange={onValueChange}>
        <ChannelInput showFormat={false} />
      </Root>,
    );
    const hex = screen.getByLabelText("Hex value");
    fireEvent.change(hex, { target: { value: "#00ff00" } });
    fireEvent.blur(hex);
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });
});

// NumberField re-parses its text on blur and reports a change when the result
// differs from `value`. Channel values are therefore rounded to the displayed
// precision (lib/channels.ts); without that, tabbing through a field would
// replace the precise color with the rounded one.
describe("ChannelInput (Base UI) numeric field blur without edits", () => {
  it.each<ColorFormat>(["rgb", "hsl", "hsb", "oklch", "oklab", "p3"])(
    "focus + blur on every %s field emits nothing",
    (format) => {
      const onValueChange = vi.fn();
      render(
        <Root
          defaultValue="oklch(0.612345 0.0987654 123.456789 / 0.777777)"
          defaultFormat={format}
          onValueChange={onValueChange}
        >
          <ChannelInput showFormat={false} />
        </Root>,
      );
      const fields = screen.getAllByRole("textbox");
      expect(fields.length).toBeGreaterThanOrEqual(3);
      for (const field of fields) {
        fireEvent.focus(field);
        fireEvent.blur(field);
      }
      expect(onValueChange).not.toHaveBeenCalled();
    },
  );
});
