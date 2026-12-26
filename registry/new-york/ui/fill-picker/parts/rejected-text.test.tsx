import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Root } from "./root";
import { ChannelInput } from "./channel-input";
import { CssInput } from "./css-input";

// A controlled parent that doesn't pass the edit back has rejected it. The
// text fields re-seed when the formatted color changes, which a rejection
// never does, so they kept showing the rejected text.
describe.each<[string, React.ReactElement, string]>([
  ["CssInput", <CssInput key="css" />, "Color value"],
  ["ChannelInput hex field", <ChannelInput key="hex" showFormat={false} />, "Hex value"],
])("%s with a parent that rejects the edit", (_name, ui, label) => {
  it.each<[string, (el: HTMLElement) => void]>([
    ["blur", (el) => void fireEvent.blur(el)],
    ["Enter", (el) => void fireEvent.keyDown(el, { key: "Enter" })],
  ])("returns to the parent's color on %s", (_commit, commit) => {
    const onValueChange = vi.fn();
    render(
      <Root value="#ff0000" format="hex" onValueChange={onValueChange}>
        {ui}
      </Root>,
    );
    const input = screen.getByLabelText(label);
    fireEvent.change(input, { target: { value: "#00ff00" } });
    commit(input);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue("#FF0000");
  });

  it("keeps unparseable text, marked invalid", () => {
    render(
      <Root value="#ff0000" format="hex">
        {ui}
      </Root>,
    );
    const input = screen.getByLabelText(label);
    fireEvent.change(input, { target: { value: "nope" } });
    fireEvent.blur(input);
    expect(input).toHaveValue("nope");
    expect(input).toHaveAttribute("aria-invalid", "true");
  });
});
