import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import PlaygroundPage from "./page";

describe("playground switches", () => {
  it("names every switch after its visible knob label", () => {
    render(<PlaygroundPage />);
    const switches = screen.getAllByRole("switch");
    expect(switches).toHaveLength(7);
    for (const el of switches) expect(el).toHaveAccessibleName();

    const softProof = screen.getByRole("switch", { name: "softProof" });
    const before = softProof.getAttribute("aria-checked");
    fireEvent.click(softProof);
    expect(softProof.getAttribute("aria-checked")).not.toBe(before);
  });
});
