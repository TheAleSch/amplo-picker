import * as React from "react";
import { expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Root } from "./root";
import { RepeatingToggle } from "./repeating-toggle";
import { DEFAULT_LINEAR, type Gradient } from "../../lib/gradient";

// Radix projects install their own `ui/toggle`, whose `onPressedChange` gets
// the pressed state and nothing else.
vi.mock("@/components/ui/toggle", () => ({
  Toggle: ({
    pressed,
    onPressedChange,
    children,
  }: {
    pressed: boolean;
    onPressedChange: (pressed: boolean) => void;
    children: React.ReactNode;
  }) => <button onClick={() => onPressedChange(!pressed)}>{children}</button>,
}));

it("RepeatingToggle toggles on a Radix toggle, which passes no details", () => {
  const onValueChange = vi.fn<(g: Gradient) => void>();
  render(
    <Root defaultValue={DEFAULT_LINEAR} onValueChange={onValueChange}>
      <RepeatingToggle />
    </Root>,
  );
  fireEvent.click(screen.getByRole("button"));
  expect(onValueChange.mock.calls[0][0].repeating).toBe(true);
});
