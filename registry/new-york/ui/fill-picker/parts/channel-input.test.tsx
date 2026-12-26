import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Root } from "./root";
import { ChannelInput } from "./channel-input";
import { CssInput } from "./css-input";

describe("ChannelInput (classic) numeric field", () => {
  // Typing past a channel's range commits the clamped value; when that value
  // is already current, the display string doesn't change, so the draft used
  // to keep showing the out-of-range text ("999") instead of the real value.
  it("resyncs the draft after a clamped commit that leaves the value unchanged", () => {
    render(
      <Root defaultValue="rgb(255 0 0)" defaultFormat="rgb">
        <ChannelInput showFormat={false} />
      </Root>,
    );
    const r = screen.getByLabelText("R");
    expect(r).toHaveValue("255");
    fireEvent.change(r, { target: { value: "999" } });
    fireEvent.keyDown(r, { key: "Enter" });
    expect(r).toHaveValue("255");
  });
});

// Blur used to commit the displayed string even when nothing was typed, so
// merely tabbing through a field rewrote the color: a P3 color shown as hex
// was replaced by its clipped sRGB hex, and numeric fields wrote back their
// rounded display value. Each fired onValueChange.
describe("ChannelInput (classic) blur without edits", () => {
  it("hex field: focus + blur leaves an out-of-sRGB color untouched", () => {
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

  it("numeric field: focus + blur does not write back the rounded value", () => {
    const onValueChange = vi.fn();
    render(
      <Root
        defaultValue="oklch(0.123456 0.0987654 123.456789)"
        defaultFormat="oklch"
        onValueChange={onValueChange}
      >
        <ChannelInput showFormat={false} />
      </Root>,
    );
    for (const field of screen.getAllByRole("textbox")) {
      fireEvent.focus(field);
      fireEvent.blur(field);
    }
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("numeric field: a typed edit still commits on blur", () => {
    const onValueChange = vi.fn();
    render(
      <Root defaultValue="rgb(255 0 0)" defaultFormat="rgb" onValueChange={onValueChange}>
        <ChannelInput showFormat={false} />
      </Root>,
    );
    const g = screen.getByLabelText("G");
    fireEvent.change(g, { target: { value: "128" } });
    fireEvent.blur(g);
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });
});

describe("CssInput blur without edits", () => {
  it("focus + blur leaves an out-of-sRGB color untouched", () => {
    const onValueChange = vi.fn();
    render(
      <Root
        defaultValue="color(display-p3 0 1 0)"
        defaultFormat="hex"
        onValueChange={onValueChange}
      >
        <CssInput />
      </Root>,
    );
    const input = screen.getByLabelText("Color value");
    fireEvent.focus(input);
    fireEvent.blur(input);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("a typed edit still commits on blur", () => {
    const onValueChange = vi.fn();
    render(
      <Root defaultValue="#ff0000" defaultFormat="hex" onValueChange={onValueChange}>
        <CssInput />
      </Root>,
    );
    const input = screen.getByLabelText("Color value");
    fireEvent.change(input, { target: { value: "#00ff00" } });
    fireEvent.blur(input);
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });
});
