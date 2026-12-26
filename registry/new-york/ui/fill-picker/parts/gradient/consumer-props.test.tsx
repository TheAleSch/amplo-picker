import * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Root } from "./root";
import { AnglePad } from "./angle-pad";
import { Bar } from "./bar";
import { CssInput } from "./css-input";
import { PositionPad } from "./position-pad";
import { RepeatingToggle } from "./repeating-toggle";
import { ReverseStops } from "./reverse-stops";
import {
  DEFAULT_LINEAR,
  DEFAULT_RADIAL,
  type Gradient,
} from "../../lib/gradient";

// Consumer props were spread after the internal ones, so an `onKeyDown`
// silently disabled the arrow keys and any `style` dropped the inline size
// (the Bar collapsed to zero height). Same contract as the color parts: the
// consumer's handler runs first and `preventDefault()` skips ours.
type DivPart = React.ComponentType<React.HTMLAttributes<HTMLDivElement>>;

const rect = () =>
  ({
    x: 0, y: 0, left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100,
    toJSON() { return {}; },
  }) as DOMRect;

function setup(ui: React.ReactElement, defaultValue: Gradient = DEFAULT_LINEAR) {
  const onValueChange = vi.fn<(g: Gradient) => void>();
  render(
    <Root defaultValue={defaultValue} onValueChange={onValueChange}>
      {ui}
    </Root>,
  );
  return onValueChange;
}

function surface(el: HTMLElement) {
  el.getBoundingClientRect = rect;
  el.setPointerCapture = () => {};
  el.releasePointerCapture = () => {};
  return el;
}

const bar = () =>
  document.querySelector<HTMLElement>('[data-slot="gradient-bar"]')!;

// [name, part, gradient, element taking presses, element taking keys]
const parts: [string, DivPart, Gradient, () => HTMLElement, () => HTMLElement][] = [
  [
    "Bar",
    Bar,
    DEFAULT_LINEAR,
    () => bar().firstElementChild as HTMLElement,
    () => screen.getAllByRole("slider")[0],
  ],
  [
    "AnglePad",
    AnglePad,
    DEFAULT_LINEAR,
    () => screen.getByTestId("part"),
    () => screen.getByTestId("part"),
  ],
  [
    "PositionPad",
    PositionPad,
    DEFAULT_RADIAL,
    () => screen.getByTestId("part"),
    () => screen.getByTestId("part"),
  ],
];

describe.each(parts)(
  "<%s> composes consumer handlers",
  (_name, Part, gradient, pressTarget, keyTarget) => {
    it("runs the consumer's handlers and its own", () => {
      const onPointerDown = vi.fn();
      const onKeyDown = vi.fn();
      const onValueChange = setup(
        <Part data-testid="part" onPointerDown={onPointerDown} onKeyDown={onKeyDown} />,
        gradient,
      );
      fireEvent.keyDown(keyTarget(), { key: "ArrowRight" });
      expect(onKeyDown).toHaveBeenCalledTimes(1);
      expect(onValueChange).toHaveBeenCalledTimes(1);
      fireEvent.pointerDown(surface(pressTarget()), {
        clientX: 30, clientY: 30, pointerId: 1, buttons: 1,
      });
      expect(onPointerDown).toHaveBeenCalledTimes(1);
      expect(onValueChange).toHaveBeenCalledTimes(2);
    });

    it("skips its own handling when the consumer prevents default", () => {
      const onValueChange = setup(
        <Part
          data-testid="part"
          onPointerDown={(e) => e.preventDefault()}
          onKeyDown={(e) => e.preventDefault()}
        />,
        gradient,
      );
      fireEvent.keyDown(keyTarget(), { key: "ArrowRight" });
      fireEvent.pointerDown(surface(pressTarget()), {
        clientX: 30, clientY: 30, pointerId: 1, buttons: 1,
      });
      expect(onValueChange).not.toHaveBeenCalled();
    });
  },
);

describe("<Bar> stop handles", () => {
  it("show the consumer a press on a stop and let it veto the drag", () => {
    const onPointerDown = vi.fn((e: React.PointerEvent) => e.preventDefault());
    const onValueChange = setup(<Bar onPointerDown={onPointerDown} />);
    const handle = screen.getAllByRole("slider")[0];
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: 8, clientY: 8, buttons: 1 });
    fireEvent.pointerMove(document, { pointerId: 1, clientX: 100, clientY: 8, buttons: 1 });
    expect(onPointerDown).toHaveBeenCalledTimes(1);
    expect(onValueChange).not.toHaveBeenCalled();
  });
});

describe("gradient parts merge consumer style", () => {
  it.each<[string, React.ReactElement, Gradient, () => HTMLElement, string[]]>([
    ["Bar", <Bar key="b" style={{ marginTop: 8 }} />, DEFAULT_LINEAR, bar, ["height"]],
    [
      "AnglePad",
      <AnglePad key="a" data-testid="part" style={{ marginTop: 8 }} />,
      DEFAULT_LINEAR,
      () => screen.getByTestId("part"),
      ["width", "height"],
    ],
    [
      "PositionPad",
      <PositionPad key="p" data-testid="part" style={{ marginTop: 8 }} />,
      DEFAULT_RADIAL,
      () => screen.getByTestId("part"),
      ["width", "height"],
    ],
  ])("%s keeps its own size", (_name, ui, gradient, target, sizes) => {
    setup(ui, gradient);
    expect(target().style.marginTop).toBe("8px");
    for (const key of sizes)
      expect(target().style.getPropertyValue(key)).toMatch(/^\d+px$/);
  });

  it("lets the consumer set the size, but not unset it", () => {
    setup(
      <>
        <Bar style={{ height: 20 }} />
        <AnglePad data-testid="part" style={{ width: undefined, height: 50 }} />
      </>,
    );
    expect(bar().style.height).toBe("20px");
    expect(screen.getByTestId("part").style.width).toBe("32px");
    expect(screen.getByTestId("part").style.height).toBe("50px");
  });
});

describe("<CssInput> composes consumer handlers", () => {
  const CSS = "linear-gradient(90deg, #f00 0%, #00f 100%)";
  const input = () => screen.getByLabelText("Gradient CSS");

  it("still commits with consumer onChange / onBlur / onKeyDown", () => {
    const onChange = vi.fn();
    const onBlur = vi.fn();
    const onKeyDown = vi.fn();
    const onValueChange = setup(
      <CssInput onChange={onChange} onBlur={onBlur} onKeyDown={onKeyDown} />,
    );
    fireEvent.change(input(), { target: { value: CSS } });
    expect(input()).toHaveValue(CSS);
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onValueChange).toHaveBeenCalledTimes(1);
    fireEvent.change(input(), { target: { value: CSS.replace("90", "45") } });
    fireEvent.blur(input());
    expect(onValueChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onKeyDown).toHaveBeenCalledTimes(1);
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it("lets the consumer veto a commit", () => {
    const onValueChange = setup(<CssInput onKeyDown={(e) => e.preventDefault()} />);
    fireEvent.change(input(), { target: { value: CSS } });
    fireEvent.keyDown(input(), { key: "Enter" });
    expect(onValueChange).not.toHaveBeenCalled();
  });
});

describe("gradient buttons compose consumer handlers", () => {
  it("ReverseStops still reverses, unless vetoed", () => {
    const onClick = vi.fn();
    const onValueChange = setup(
      <>
        <ReverseStops aria-label="observed" onClick={onClick} />
        <ReverseStops aria-label="vetoed" onClick={(e) => e.preventDefault()} />
      </>,
    );
    fireEvent.click(screen.getByLabelText("observed"));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByLabelText("vetoed"));
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });

  it("RepeatingToggle still toggles with a consumer onPressedChange", () => {
    const onPressedChange = vi.fn();
    const onValueChange = setup(
      <RepeatingToggle onPressedChange={onPressedChange} />,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onPressedChange).toHaveBeenCalledTimes(1);
    expect(onPressedChange.mock.calls[0][0]).toBe(true);
    expect(onValueChange.mock.calls[0][0].repeating).toBe(true);
  });

  it("RepeatingToggle skips the toggle when the consumer cancels the change", () => {
    const onValueChange = setup(
      <RepeatingToggle onPressedChange={(_, details) => details.cancel()} />,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("RepeatingToggle skips the toggle when the consumer prevents the click", () => {
    const onPressedChange = vi.fn();
    const onValueChange = setup(
      <RepeatingToggle
        onClick={(e) => e.preventDefault()}
        onPressedChange={onPressedChange}
      />,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onValueChange).not.toHaveBeenCalled();
    // The press never changed, as with a Radix toggle.
    expect(onPressedChange).not.toHaveBeenCalled();
  });
});
