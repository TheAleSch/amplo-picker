import { describe, it, expect } from "vitest";
import { useState } from "react";
import { renderHook, act } from "@testing-library/react";
import { useFillPicker } from "./use-fill-picker";
import { DEFAULT_LINEAR, type ColorFill, type Fill } from "../lib/gradient";

describe("useFillPicker", () => {
  it("defaults to color mode with a black color", () => {
    const { result } = renderHook(() => useFillPicker({}));
    expect(result.current.mode).toBe("color");
    expect(result.current.fill.kind).toBe("color");
  });

  it("setMode 'gradient' switches to a default linear gradient", () => {
    const { result } = renderHook(() => useFillPicker({}));
    act(() => result.current.setMode("gradient"));
    expect(result.current.mode).toBe("gradient");
    expect(result.current.fill.kind).toBe("gradient");
  });

  it("setMode 'color' restores the last color when switching back", () => {
    const { result } = renderHook(() =>
      useFillPicker({
        defaultValue: { kind: "color", color: { l: 0.5, c: 0.1, h: 200, alpha: 1 } },
      }),
    );
    act(() => result.current.setMode("gradient"));
    act(() => result.current.setMode("color"));
    expect(result.current.fill.kind).toBe("color");
    expect((result.current.fill as { kind: "color"; color: { l: number } }).color.l).toBe(0.5);
  });

  it("emits onValueChange with the formatted CSS", () => {
    let lastCss = "";
    const { result } = renderHook(() =>
      useFillPicker({
        onValueChange: (_f, css) => {
          lastCss = css;
        },
      }),
    );
    act(() => result.current.setFill({ kind: "gradient", gradient: DEFAULT_LINEAR }));
    expect(lastCss).toContain("linear-gradient");
  });
});

describe("useFillPicker (2026-07-12 audit T-7)", () => {
  it("emits the exact formatted CSS for a gradient fill", () => {
    let lastCss = "";
    const { result } = renderHook(() =>
      useFillPicker({
        onValueChange: (_f, css) => {
          lastCss = css;
        },
      }),
    );
    act(() =>
      result.current.setFill({ kind: "gradient", gradient: DEFAULT_LINEAR }),
    );
    expect(lastCss).toBe(
      "linear-gradient(in oklch 90deg, oklch(1 0 0) 0%, oklch(0 0 0) 100%)",
    );
  });

  it("controlled mode: value prop drives the fill, setFill only emits", () => {
    const red = { kind: "color" as const, color: { l: 0.6, c: 0.2, h: 30, alpha: 1 } };
    const blue = { kind: "color" as const, color: { l: 0.6, c: 0.2, h: 240, alpha: 1 } };
    let emitted: unknown = null;
    const { result, rerender } = renderHook(
      ({ value }: { value: typeof red }) =>
        useFillPicker({ value, onValueChange: (f) => (emitted = f) }),
      { initialProps: { value: red } },
    );
    expect(result.current.fill).toEqual(red);
    // setFill on a controlled hook must not mutate displayed state...
    act(() => result.current.setFill(blue));
    expect(emitted).toEqual(blue);
    expect(result.current.fill).toEqual(red);
    // ...until the parent passes the new value back down.
    rerender({ value: blue });
    expect(result.current.fill).toEqual(blue);
  });
});

describe("useFillPicker initial mode", () => {
  it("seeds a gradient fill when defaultMode is gradient and no value is given", () => {
    const { result } = renderHook(() => useFillPicker({ defaultMode: "gradient" }));
    expect(result.current.mode).toBe("gradient");
    expect(result.current.fill.kind).toBe("gradient");
  });
});

// With a controlled `value` but no `mode` prop, mode lived in internal state
// seeded once from the first value. A parent that loaded or undid from a
// color fill to a gradient fill left mode on "color": the color pane showed
// black, and the first drag overwrote the gradient with a color.
describe("controlled value with uncontrolled mode", () => {
  const color = { kind: "color" as const, color: { l: 0.6, c: 0.2, h: 30, alpha: 1 } };
  const gradient = { kind: "gradient" as const, gradient: DEFAULT_LINEAR };

  it("mode follows value.kind when the parent switches the fill kind", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: typeof color | typeof gradient }) =>
        useFillPicker({ value }),
      { initialProps: { value: color as typeof color | typeof gradient } },
    );
    expect(result.current.mode).toBe("color");
    rerender({ value: gradient });
    expect(result.current.mode).toBe("gradient");
    rerender({ value: color });
    expect(result.current.mode).toBe("color");
  });

  it("ignores defaultMode", () => {
    const { result } = renderHook(() =>
      useFillPicker({ value: color, defaultMode: "gradient" }),
    );
    expect(result.current.mode).toBe("color");
  });

  it("setMode emits onModeChange even if the parent keeps its fill", () => {
    const modes: string[] = [];
    const { result } = renderHook(() =>
      useFillPicker({ value: color, onModeChange: (m) => modes.push(m) }),
    );
    act(() => result.current.setMode("gradient"));
    expect(modes).toEqual(["gradient"]);
    expect(result.current.mode).toBe("color");
  });

  it("an explicit mode prop still wins", () => {
    const { result } = renderHook(() =>
      useFillPicker({ value: gradient, mode: "color" }),
    );
    expect(result.current.mode).toBe("color");
  });
});

// setMode restores the last fill of the other kind. That memory was updated
// only after a render, so fills set earlier in the same event were missed.
describe("setMode restores fills set in the same event", () => {
  const before: Fill = { kind: "color", color: { l: 0.6, c: 0.2, h: 30, alpha: 1 } };
  const x: Fill = { kind: "color", color: { l: 0.4, c: 0.1, h: 240, alpha: 1 } };
  const y: Fill = { kind: "gradient", gradient: { ...DEFAULT_LINEAR, angle: 10 } };

  const controlled = (answer: (fill: Fill) => Fill) => () =>
    renderHook(() => {
      const [value, setValue] = useState<Fill>(before);
      return useFillPicker({ value, onValueChange: (f) => setValue(answer(f)) });
    });
  const setups = {
    uncontrolled: () => renderHook(() => useFillPicker({ defaultValue: before })),
    controlled: controlled((f) => f),
    "controlled, stores a copy": controlled((f) => ({ ...f })),
  };

  for (const [name, setup] of Object.entries(setups)) {
    it(`restores the color after a round trip (${name})`, () => {
      const { result } = setup();
      act(() => {
        result.current.setFill(x);
        result.current.setMode("gradient");
        result.current.setMode("color");
      });
      expect(result.current.fill).toEqual(x);
    });

    it(`restores the color in a later event (${name})`, () => {
      const { result } = setup();
      act(() => {
        result.current.setFill(x);
        result.current.setMode("gradient");
      });
      expect(result.current.mode).toBe("gradient");
      act(() => result.current.setMode("color"));
      expect(result.current.fill).toEqual(x);
    });
  }

  for (const name of ["uncontrolled", "controlled"] as const) {
    it(`remembers a gradient when the event ends on the starting color (${name})`, () => {
      const { result } = setups[name]();
      act(() => {
        result.current.setFill(y);
        result.current.setMode("color");
      });
      expect(result.current.fill).toEqual(before);
      act(() => result.current.setMode("gradient"));
      expect(result.current.fill).toEqual(y);
    });
  }

  it("forgets fills the parent rejected", () => {
    const emitted: Fill[] = [];
    const { result } = renderHook(() =>
      useFillPicker({ value: before, onValueChange: (f) => emitted.push(f) }),
    );
    act(() => result.current.setFill(y));
    act(() => result.current.setFill(x));
    act(() => result.current.setMode("gradient"));
    act(() => result.current.setMode("color"));
    expect(emitted.slice(2)).toEqual([
      { kind: "gradient", gradient: DEFAULT_LINEAR },
      before,
    ]);
  });
});

// Each event's fills used to be remembered as one unit, so accepting any of
// them also restored the ones the parent had refused.
describe("a parent that accepts only some of an event's fills", () => {
  const before: Fill = { kind: "color", color: { l: 0.6, c: 0.2, h: 30, alpha: 1 } };
  const x: Fill = { kind: "color", color: { l: 0.4, c: 0.1, h: 240, alpha: 1 } };
  const y: Fill = { kind: "gradient", gradient: { ...DEFAULT_LINEAR, angle: 10 } };
  const defaultGradient: Fill = { kind: "gradient", gradient: DEFAULT_LINEAR };

  /** `answer` returns the fill to store, or null to ignore the change. */
  const setup = (answer: (fill: Fill) => Fill | null) => {
    const emitted: Fill[] = [];
    const hook = renderHook(() => {
      const [value, setValue] = useState<Fill>(before);
      return useFillPicker({
        value,
        onValueChange: (f) => {
          emitted.push(f);
          const next = answer(f);
          if (next) setValue(next);
        },
      });
    });
    return { ...hook, emitted };
  };

  const answers: Record<string, (fill: Fill) => Fill | null> = {
    "stores the color": (f) => (f.kind === "color" ? f : null),
    "stores a copy of the color": (f) => (f.kind === "color" ? { ...f } : null),
    "stores a rewritten color": (f) =>
      f.kind === "color" ? { ...f, color: { ...f.color, l: 0.45 } } : null,
  };
  for (const [name, answer] of Object.entries(answers)) {
    it(`forgets a refused gradient set after an accepted color (${name})`, () => {
      const { result, emitted } = setup(answer);
      act(() => {
        result.current.setFill(x);
        result.current.setFill(y);
      });
      expect(result.current.fill).toEqual(answer(x));
      act(() => result.current.setMode("gradient"));
      expect(emitted.at(-1)).toEqual(defaultGradient);
    });
  }

  it("keeps a gradient accepted before the refused fill", () => {
    const refused: Fill = { kind: "gradient", gradient: { ...DEFAULT_LINEAR, angle: 77 } };
    const { result, emitted } = setup((f) => (f === refused ? null : { ...f }));
    act(() => {
      result.current.setFill(y);
      result.current.setFill(x);
      result.current.setFill(refused);
    });
    expect(result.current.fill).toEqual(x);
    act(() => result.current.setMode("gradient"));
    expect(emitted.at(-1)).toEqual(y);
  });

  it("forgets every fill when the parent answers with a copy of its own", () => {
    const { result, emitted } = setup(() => ({ ...before }));
    act(() => {
      result.current.setFill(y);
      result.current.setFill(x);
    });
    expect(result.current.fill).toEqual(before);
    act(() => result.current.setMode("gradient"));
    expect(emitted.at(-1)).toEqual(defaultGradient);
  });

  it("keeps what came before the accepted fill, not before a later refused one", () => {
    const refusedGradient: Fill = { kind: "gradient", gradient: { ...DEFAULT_LINEAR, angle: 77 } };
    const refusedColor: Fill = { kind: "color", color: { l: 0.9, c: 0.05, h: 100, alpha: 1 } };
    const { result, emitted } = setup((f) =>
      f === refusedGradient || f === refusedColor ? null : f,
    );
    act(() => {
      result.current.setFill(y);
      result.current.setFill(x);
      result.current.setFill(refusedGradient);
      result.current.setFill(refusedColor);
    });
    expect(result.current.fill).toBe(x);
    act(() => result.current.setMode("gradient"));
    expect(emitted.at(-1)).toEqual(y);
  });

  it("keeps a gradient accepted before a color the parent rewrites", () => {
    const { result, emitted } = setup((f) =>
      f.kind === "color" ? { ...f, color: { ...f.color, l: 0.45 } } : f,
    );
    act(() => {
      result.current.setFill(y);
      result.current.setFill(x);
    });
    expect(result.current.fill).toMatchObject({ color: { l: 0.45 } });
    act(() => result.current.setMode("gradient"));
    expect(emitted.at(-1)).toEqual(y);
  });
});

// Fills used to be compared by their CSS, which leaves out stop ids and rounds
// channels: a refused fill could pass for the one still showing.
describe("a refused fill whose CSS equals the current fill's", () => {
  const withIds = (...ids: string[]): Fill => ({
    kind: "gradient",
    gradient: {
      ...DEFAULT_LINEAR,
      stops: DEFAULT_LINEAR.stops.map((s, i) => ({ ...s, id: ids[i] })),
    },
  });
  const color: ColorFill = { kind: "color", color: { l: 0.6, c: 0.2, h: 30, alpha: 1 } };
  const defaultColor: Fill = { kind: "color", color: { l: 0, c: 0, h: 0, alpha: 1 } };

  const setup = (value: Fill) => {
    const emitted: Fill[] = [];
    const hook = renderHook(() =>
      useFillPicker({ value, onValueChange: (f) => emitted.push(f) }),
    );
    return { ...hook, emitted };
  };

  it("does not vouch for a color when only the stop ids differ", () => {
    const { result, emitted } = setup(withIds("a", "b"));
    act(() => {
      result.current.setFill(color);
      result.current.setFill(withIds("c", "d"));
    });
    act(() => result.current.setMode("color"));
    expect(emitted.at(-1)).toEqual(defaultColor);
  });

  it("does not vouch for a gradient when a channel differs below CSS precision", () => {
    const { result, emitted } = setup(color);
    act(() => {
      result.current.setFill(withIds("a", "b"));
      result.current.setFill({
        kind: "color",
        color: { ...color.color, l: color.color.l + 1e-9 },
      });
    });
    act(() => result.current.setMode("gradient"));
    expect(emitted.at(-1)).toEqual({ kind: "gradient", gradient: DEFAULT_LINEAR });
  });
});

// A copy is still recognized when it only differs in how it leaves out an
// optional field (a JSON round trip drops keys set to undefined).
it("useFillPicker matches a copy that drops undefined fields", () => {
  const first: Fill = { kind: "color", color: { l: 0.6, c: 0.2, h: 30, alpha: 1 } };
  const picked: Fill = { kind: "color", color: { l: 0.4, c: 0.1, h: 240, alpha: 1 } };
  const accepted: Fill = {
    kind: "gradient",
    gradient: {
      ...DEFAULT_LINEAR,
      stops: DEFAULT_LINEAR.stops.map((s) => ({ ...s, hint: undefined })),
    },
  };
  const refused: Fill = { kind: "gradient", gradient: { ...DEFAULT_LINEAR, angle: 77 } };
  const emitted: Fill[] = [];
  const { result } = renderHook(() => {
    const [value, setValue] = useState<Fill>(first);
    return useFillPicker({
      value,
      onValueChange: (f) => {
        emitted.push(f);
        if (f === accepted) setValue(JSON.parse(JSON.stringify(f)));
      },
    });
  });
  act(() => {
    result.current.setFill(accepted);
    result.current.setFill(picked);
    result.current.setFill(refused);
  });
  expect(result.current.mode).toBe("gradient");
  act(() => result.current.setMode("color"));
  expect(emitted.at(-1)).toEqual(first);
});
