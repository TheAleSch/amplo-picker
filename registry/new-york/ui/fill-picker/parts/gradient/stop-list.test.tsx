import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Root } from "./root";
import { StopList } from "./stop-list";
import { parseColor } from "../../lib/color";
import { DEFAULT_LINEAR, type Gradient } from "../../lib/gradient";

// A-4 (2026-07-12 audit): the stop list had no arrow navigation, and
// deleting the focused row dropped focus to <body>.
describe("StopList keyboard navigation", () => {
  const ui = (
    <Root>
      <StopList showAddStop={false} />
    </Root>
  );

  it("moves focus and selection with ArrowUp/ArrowDown", () => {
    render(ui);
    const rows = screen.getAllByRole("row");
    expect(rows.length).toBe(2);
    act(() => rows[0].focus());
    fireEvent.keyDown(rows[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[1]);
    expect(rows[1]).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(rows[1], { key: "ArrowUp" });
    expect(document.activeElement).toBe(rows[0]);
    expect(rows[0]).toHaveAttribute("aria-selected", "true");
  });

  it("does not delete the stop when Backspace is pressed inside the color text field", () => {
    render(ui);
    const colorFields = screen.getAllByLabelText("Stop color value");
    act(() => colorFields[0].focus());
    fireEvent.keyDown(colorFields[0], { key: "Backspace" });
    expect(screen.getAllByRole("row").length).toBe(2);
  });

  it("keeps focus inside the list after deleting the focused stop", () => {
    render(ui);
    const rows = screen.getAllByRole("row");
    act(() => rows[0].focus());
    fireEvent.keyDown(rows[0], { key: "Delete" });
    const remaining = screen.getAllByRole("row");
    expect(remaining.length).toBe(1);
    expect(document.activeElement).toBe(remaining[0]);
  });
});

describe("StopList inputs", () => {
  it("Escape in the stop color field reverts instead of committing the typed value", () => {
    const onValueChange = vi.fn();
    render(
      <Root onValueChange={onValueChange}>
        <StopList showAddStop={false} />
      </Root>,
    );
    const field = screen.getAllByLabelText("Stop color value")[0];
    const before = (field as HTMLInputElement).value;
    act(() => field.focus());
    fireEvent.change(field, { target: { value: "#ff0000" } });
    fireEvent.keyDown(field, { key: "Escape" });
    expect(onValueChange).not.toHaveBeenCalled();
    expect(field).toHaveValue(before);
  });

  it("stop position keeps a draft until Enter, then commits", () => {
    const onValueChange = vi.fn();
    render(
      <Root onValueChange={onValueChange}>
        <StopList showAddStop={false} />
      </Root>,
    );
    const pos = screen.getAllByLabelText("Stop position")
      .filter((el) => el.tagName === "INPUT")[1];
    fireEvent.change(pos, { target: { value: "" } });
    expect(pos).toHaveValue("");
    fireEvent.change(pos, { target: { value: "62.5" } });
    expect(onValueChange).not.toHaveBeenCalled();
    fireEvent.keyDown(pos, { key: "Enter" });
    expect(onValueChange).toHaveBeenCalledTimes(1);
    const g = onValueChange.mock.calls[0][0];
    expect(g.stops.map((st: { position: number }) => st.position)).toContain(0.625);
  });
});

// Blur used to commit the stop's color text even when nothing was typed, so
// tabbing through the list clipped a P3 stop to its sRGB hex.
describe("StopList color field blur without edits", () => {
  const p3Gradient: Gradient = {
    ...DEFAULT_LINEAR,
    stops: [
      { color: parseColor("color(display-p3 0 1 0)")!, position: 0 },
      { color: parseColor("#000")!, position: 1 },
    ],
  };

  it("focus + blur leaves an out-of-sRGB stop untouched", () => {
    const onValueChange = vi.fn();
    render(
      <Root defaultValue={p3Gradient} onValueChange={onValueChange}>
        <StopList showAddStop={false} />
      </Root>,
    );
    const field = screen.getAllByLabelText("Stop color value")[0];
    act(() => field.focus());
    act(() => field.blur());
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("a typed edit still commits on blur", () => {
    const onValueChange = vi.fn();
    render(
      <Root defaultValue={p3Gradient} onValueChange={onValueChange}>
        <StopList showAddStop={false} />
      </Root>,
    );
    const field = screen.getAllByLabelText("Stop color value")[0];
    act(() => field.focus());
    fireEvent.change(field, { target: { value: "#ff0000" } });
    act(() => field.blur());
    expect(onValueChange).toHaveBeenCalledTimes(1);
  });
});

// Rows were role="option", whose children are presentational to assistive
// tech: the swatch, inputs and remove button were unreachable. The Add
// button also sat directly in the listbox, which may only own options.
describe("StopList semantics", () => {
  it("exposes every row control through a gridcell", () => {
    render(
      <Root>
        <StopList />
      </Root>,
    );
    const grid = screen.getByRole("grid", { name: "Gradient stops" });
    for (const el of grid.children) expect(el).toHaveAttribute("role", "row");
    for (const row of within(grid).getAllByRole("row")) {
      for (const el of row.children) expect(el).toHaveAttribute("role", "gridcell");
      const controls = row.querySelectorAll("button, input");
      expect(controls).toHaveLength(4);
      for (const control of controls)
        expect(control.closest('[role="gridcell"]')).not.toBeNull();
    }
  });

  it("keeps the Add button in the stop list but outside the grid", () => {
    render(
      <Root>
        <StopList />
      </Root>,
    );
    const add = screen.getByRole("button", { name: "Add stop" });
    expect(add.closest('[data-slot="gradient-stop-list"]')).not.toBeNull();
    expect(screen.getByRole("grid")).not.toContainElement(add);
    fireEvent.click(add);
    expect(screen.getAllByRole("row")).toHaveLength(3);
  });

  it("names the grid, not the wrapper, from a consumer's aria-label", () => {
    render(
      <Root>
        <StopList aria-label="Fade stops" />
      </Root>,
    );
    expect(screen.getByRole("grid", { name: "Fade stops" })).toBeInTheDocument();
    expect(screen.getAllByLabelText("Fade stops")).toHaveLength(1);
  });

  it("the remove button moves focus to a neighboring row", () => {
    render(
      <Root>
        <StopList />
      </Root>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: "Remove stop" })[1]);
    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(1);
    expect(document.activeElement).toBe(rows[0]);
  });
});

// A controlled parent that doesn't pass the edit back has rejected it. The
// stop reverted but its text field kept the typed value: `formatted` never
// changed, so the resync effect had nothing to react to.
describe("StopList color field stays on the parent's value", () => {
  const field = () =>
    screen.getAllByLabelText("Stop color value")[0] as HTMLInputElement;

  it.each<[string, () => void]>([
    ["blur", () => act(() => field().blur())],
    ["Enter", () => void fireEvent.keyDown(field(), { key: "Enter" })],
  ])("drops a rejected edit on %s", (_name, commit) => {
    const onValueChange = vi.fn();
    render(
      <Root value={DEFAULT_LINEAR} onValueChange={onValueChange}>
        <StopList showAddStop={false} />
      </Root>,
    );
    const before = field().value;
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: "#00ff00" } });
    commit();
    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(field()).toHaveValue(before);
  });

  it("shows the accepted value in the stop's own format", () => {
    render(
      <Root defaultValue={DEFAULT_LINEAR} defaultStopColorFormat="hex">
        <StopList showAddStop={false} />
      </Root>,
    );
    act(() => field().focus());
    fireEvent.change(field(), { target: { value: "lime" } });
    act(() => field().blur());
    expect(field()).toHaveValue("#00FF00");
  });

  it("picks up an external change that landed while the field was focused", () => {
    const at = (color: string): Gradient => ({
      ...DEFAULT_LINEAR,
      stops: [
        { color: parseColor(color)!, position: 0 },
        { color: parseColor("#000")!, position: 1 },
      ],
    });
    const view = (g: Gradient) => (
      <Root value={g} defaultStopColorFormat="hex">
        <StopList showAddStop={false} />
      </Root>
    );
    const { rerender } = render(view(at("#ff0000")));
    act(() => field().focus());
    rerender(view(at("#0000ff")));
    act(() => field().blur());
    expect(field()).toHaveValue("#0000FF");
  });
});
