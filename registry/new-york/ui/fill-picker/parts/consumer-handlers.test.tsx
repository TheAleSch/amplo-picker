import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ContrastReadout as BaseContrastReadout } from "@/registry/new-york/ui/fill-picker-base/parts/contrast-readout";
import { Root } from "./root";
import { ContrastReadout } from "./contrast-readout";
import { CssInput } from "./css-input";
import { EyeDropper } from "./eye-dropper";
import { Root as FillRoot } from "./fill/root";
import { Tab, Tabs } from "./fill/tabs";

// Same bug the sliders and gradient parts had: `{...rest}` came after the
// internal handler, so an analytics `onClick` on a Tab disabled mode
// switching, an `onBlur` on CssInput disabled committing, and so on.
const veto = (e: React.SyntheticEvent) => e.preventDefault();

describe("<CssInput> composes consumer handlers", () => {
  function setup(props: React.ComponentProps<typeof CssInput>) {
    const onValueChange = vi.fn();
    render(
      <Root defaultValue="#ff0000" defaultFormat="hex" onValueChange={onValueChange}>
        <CssInput {...props} />
      </Root>,
    );
    const input = screen.getByLabelText("Color value");
    fireEvent.change(input, { target: { value: "#00ff00" } });
    return { input, onValueChange };
  }

  it("calls onBlur and onKeyDown and still commits", () => {
    const onBlur = vi.fn();
    const onKeyDown = vi.fn();
    const { input, onValueChange } = setup({ onBlur, onKeyDown });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    fireEvent.change(input, { target: { value: "#0000ff" } });
    fireEvent.blur(input);
    expect(onBlur).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledTimes(2);
  });

  it("skips the commit when the consumer prevents default", () => {
    const { input, onValueChange } = setup({ onKeyDown: veto });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onValueChange).not.toHaveBeenCalled();
  });
});

describe("<EyeDropper> composes a consumer onClick", () => {
  const open = vi.fn(() => Promise.resolve({ sRGBHex: "#00ff00" }));
  afterEach(() => {
    vi.unstubAllGlobals();
    open.mockClear();
  });

  async function click(onClick: React.MouseEventHandler) {
    vi.stubGlobal("EyeDropper", class { open = open; });
    render(
      <Root defaultValue="#ff0000">
        <EyeDropper onClick={onClick} />
      </Root>,
    );
    await act(async () => void fireEvent.click(screen.getByRole("button")));
  }

  it("calls it and still opens the picker", async () => {
    const onClick = vi.fn();
    await click(onClick);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("stays closed when the consumer prevents default", async () => {
    await click(veto);
    expect(open).not.toHaveBeenCalled();
  });
});

describe.each([
  ["Radix", ContrastReadout],
  ["Base UI", BaseContrastReadout],
])("<ContrastReadout> (%s) composes a consumer onClick", (_name, Readout) => {
  function click(onClick: React.MouseEventHandler) {
    render(
      <Root defaultValue="#000000" backgroundColor="#ffffff">
        <Readout metrics={["wcag", "apca"]} onClick={onClick} />
      </Root>,
    );
    const button = screen.getByRole("button");
    fireEvent.click(button);
    return button.getAttribute("aria-label");
  }

  it("calls it and still cycles the metric", () => {
    const onClick = vi.fn();
    expect(click(onClick)).toMatch(/^Contrast: APCA/);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("keeps the metric when the consumer prevents default", () => {
    expect(click(veto)).toMatch(/^Contrast: WCAG/);
  });
});

describe("fill <Tabs> and <Tab> compose consumer handlers", () => {
  function setup(
    tabs: React.HTMLAttributes<HTMLDivElement>,
    tab: React.ButtonHTMLAttributes<HTMLButtonElement>,
  ) {
    render(
      <FillRoot defaultMode="color">
        <Tabs {...tabs}>
          <Tab mode="color">Solid</Tab>
          <Tab mode="gradient" {...tab}>Gradient</Tab>
        </Tabs>
      </FillRoot>,
    );
    return {
      solid: screen.getByRole("tab", { name: "Solid" }),
      gradient: screen.getByRole("tab", { name: "Gradient" }),
    };
  }

  it("calls a Tab onClick and still switches", () => {
    const onClick = vi.fn();
    const { gradient } = setup({}, { onClick });
    fireEvent.click(gradient);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(gradient).toHaveAttribute("aria-selected", "true");
  });

  it("calls a Tabs onKeyDown and still moves", () => {
    const onKeyDown = vi.fn();
    const { solid, gradient } = setup({ onKeyDown }, {});
    act(() => solid.focus());
    fireEvent.keyDown(solid, { key: "ArrowRight" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(gradient).toHaveAttribute("aria-selected", "true");
  });

  it("stays on the current mode when the consumer prevents default", () => {
    const { solid, gradient } = setup({ onKeyDown: veto }, { onClick: veto });
    fireEvent.click(gradient);
    act(() => solid.focus());
    fireEvent.keyDown(solid, { key: "ArrowRight" });
    expect(solid).toHaveAttribute("aria-selected", "true");
  });
});
