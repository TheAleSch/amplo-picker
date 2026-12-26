import { describe, it, expect } from "vitest";
import { useState } from "react";
import { renderHook, act } from "@testing-library/react";
import { useColorPicker } from "./use-color-picker";
import type { ColorFormat, OklchColor } from "../lib/types";

describe("useColorPicker", () => {
  it("initializes from defaultValue string", () => {
    const { result } = renderHook(() =>
      useColorPicker({ defaultValue: "#ff0000", defaultFormat: "hex" }),
    );
    expect(result.current.color.l).toBeGreaterThan(0.5);
    expect(result.current.color.alpha).toBe(1);
    expect(result.current.formatted).toMatch(/^#FF0000/i);
  });

  it("falls back to opaque black when no defaultValue", () => {
    const { result } = renderHook(() => useColorPicker({}));
    expect(result.current.color.l).toBeLessThan(0.1);
  });

  it("setColor accepts string and updates state", () => {
    const { result } = renderHook(() => useColorPicker({ defaultValue: "#000" }));
    act(() => {
      result.current.setColor("oklch(0.7 0.15 30)");
    });
    expect(result.current.color.l).toBeCloseTo(0.7, 2);
    expect(result.current.color.h).toBeCloseTo(30, 1);
  });

  it("treats a NaN hue on an object value as 0 instead of freezing", () => {
    // Culori-style achromatic objects carry h: NaN. Before the fix, the NaN
    // survived coerce, every later write produced a NaN hue, and
    // commitColor silently dropped it — the picker stopped responding.
    const gray: OklchColor = { l: 0.5, c: 0, h: NaN, alpha: 1 };
    const { result } = renderHook(() =>
      useColorPicker({ defaultValue: gray, defaultFormat: "oklch" }),
    );
    expect(result.current.color.h).toBe(0);
    expect(result.current.formatted).not.toMatch(/NaN/);
    act(() => result.current.setComponent("l", 0.7));
    expect(result.current.color.l).toBeCloseTo(0.7, 6);
    act(() => result.current.setComponent("c", 0.1));
    expect(result.current.color.c).toBeCloseTo(0.1, 6);
  });

  it("setComponent clamps to valid ranges", () => {
    const { result } = renderHook(() => useColorPicker({ defaultValue: "oklch(0.5 0.1 100)" }));
    act(() => result.current.setComponent("l", 2));
    expect(result.current.color.l).toBe(1);
    act(() => result.current.setComponent("l", -1));
    expect(result.current.color.l).toBe(0);
    act(() => result.current.setComponent("alpha", 1.5));
    expect(result.current.color.alpha).toBe(1);
    act(() => result.current.setComponent("h", 720));
    expect(result.current.color.h).toBe(0); // wraps modulo 360
  });

  it("adjustComponent applies delta with wrap for hue", () => {
    const { result } = renderHook(() => useColorPicker({ defaultValue: "oklch(0.5 0.1 350)" }));
    act(() => result.current.adjustComponent("h", 20));
    expect(result.current.color.h).toBeCloseTo(10, 1);
  });

  it("setFromString returns false for garbage and preserves state", () => {
    const { result } = renderHook(() => useColorPicker({ defaultValue: "#ff0000" }));
    const before = result.current.color.l;
    let ok = true;
    act(() => {
      ok = result.current.setFromString("not a color");
    });
    expect(ok).toBe(false);
    expect(result.current.color.l).toBe(before);
  });

  it("format change updates `formatted` output without changing canonical color", () => {
    const { result } = renderHook(() => useColorPicker({ defaultValue: "#ff0000", defaultFormat: "hex" }));
    const lBefore = result.current.color.l;
    act(() => result.current.setFormat("oklch"));
    expect(result.current.color.l).toBeCloseTo(lBefore, 6);
    expect(result.current.formatted).toMatch(/^oklch\(/);
  });

  it("computes gamut info for OOG OKLCH input", () => {
    const { result } = renderHook(() =>
      useColorPicker({ defaultValue: "oklch(0.7 0.4 30)" })
    );
    expect(result.current.gamut.inSrgb).toBe(false);
  });

  it("computes WCAG contrast against backgroundColor", () => {
    const { result } = renderHook(() =>
      useColorPicker({ defaultValue: "#fff", backgroundColor: "#000" })
    );
    expect(result.current.contrast.wcag).toBeCloseTo(21, 0);
    expect(result.current.contrast.wcagLevel.aaaNormal).toBe(true);
  });

  it("exposes formatStrings record with all formats", () => {
    const { result } = renderHook(() => useColorPicker({ defaultValue: "oklch(0.7 0.18 30)" }));
    const fs = result.current.formatStrings;
    expect(Object.keys(fs).sort()).toEqual(
      ["hex", "hsb", "hsl", "oklab", "oklch", "p3", "rgb"].sort(),
    );
    expect(fs.oklch).toMatch(/^oklch\(/);
    expect(fs.hex).toMatch(/^#/);
  });

  it("onValueChange receives canonical color, active formatted, and full formats record", () => {
    let captured: {
      color: OklchColor;
      formatted: string;
      formats: Record<ColorFormat, string>;
    } | null = null;
    const { result } = renderHook(() =>
      useColorPicker({
        defaultValue: "#000",
        defaultFormat: "hex",
        onValueChange: (color, formatted, formats) => {
          captured = { color, formatted, formats };
        },
      }),
    );
    act(() => result.current.setColor("oklch(0.7 0.15 30)"));
    expect(captured).not.toBeNull();
    expect(captured!.color.h).toBeCloseTo(30, 1);
    expect(captured!.formatted).toMatch(/^#/); // active = hex
    expect(captured!.formats.oklch).toMatch(/^oklch\(/);
    expect(captured!.formats.hex).toMatch(/^#/);
  });

  it("preserves hue across achromatic round-trips in controlled mode (chroma → 0)", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string }) => useColorPicker({ value }),
      { initialProps: { value: "oklch(0.7 0.18 240)" } },
    );
    expect(result.current.color.h).toBeCloseTo(240, 1);
    // Round-trip through a gray hex: would normally collapse hue to 0.
    rerender({ value: "#808080" });
    expect(result.current.color.h).toBeCloseTo(240, 1);
  });

  it("preserves hue when controlled value goes to pure black or white", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string }) => useColorPicker({ value }),
      { initialProps: { value: "oklch(0.6 0.2 120)" } },
    );
    expect(result.current.color.h).toBeCloseTo(120, 1);
    rerender({ value: "#000000" });
    expect(result.current.color.h).toBeCloseTo(120, 1);
    rerender({ value: "#ffffff" });
    expect(result.current.color.h).toBeCloseTo(120, 1);
  });

  it("object-controlled mode: setColor with achromatic OklchColor preserves the hue caller passes", () => {
    const captured: OklchColor[] = [];
    const { result, rerender } = renderHook(
      ({ value }: { value: OklchColor }) =>
        useColorPicker({ value, onValueChange: (c) => captured.push(c) }),
      { initialProps: { value: { l: 0.7, c: 0.18, h: 240, alpha: 1 } } },
    );
    // Simulate the area-drag pattern: spread color, change l/c only.
    act(() => {
      result.current.setColor({ ...result.current.color, c: 0.001, l: 0.5 });
    });
    const emitted = captured.at(-1);
    expect(emitted?.h).toBeCloseTo(240, 1); // hue from spread, untouched
    expect(emitted).toBeDefined();
    rerender({ value: emitted! });
    expect(result.current.color.h).toBeCloseTo(240, 1);
  });

  it("uncontrolled: setFromString to gray keeps last chromatic hue", () => {
    const { result } = renderHook(() =>
      useColorPicker({ defaultValue: "oklch(0.7 0.18 240)" }),
    );
    act(() => {
      result.current.setFromString("#808080");
    });
    // Re-saturating from the parsed gray must stay in the blue family, not
    // snap to red — the parse defaulted h to 0.
    act(() => {
      result.current.setComponent("c", 0.15);
    });
    expect(result.current.color.h).toBeCloseTo(240, 1);
  });

  it("uncontrolled: string setColor to gray keeps last chromatic hue", () => {
    const { result } = renderHook(() =>
      useColorPicker({ defaultValue: "oklch(0.7 0.18 240)" }),
    );
    act(() => {
      result.current.setColor("#808080");
    });
    expect(result.current.color.h).toBeCloseTo(240, 1);
  });

  it("string-controlled: authored OKLCH hue on an achromatic color wins over the remembered hue", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string }) => useColorPicker({ value }),
      { initialProps: { value: "oklch(0.7 0.18 240)" } },
    );
    // OKLCH can encode hue at zero chroma — the string authored 90, so the
    // hue substitution must not overwrite it with the prior 240.
    rerender({ value: "oklch(0.5 0 90)" });
    expect(result.current.color.h).toBeCloseTo(90, 1);
    // Same for black with an authored hue.
    rerender({ value: "oklch(0 0 180)" });
    expect(result.current.color.h).toBeCloseTo(180, 1);
  });

  it("controlled mode: value prop overrides internal state", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string }) => useColorPicker({ value }),
      { initialProps: { value: "#000" } }
    );
    expect(result.current.color.l).toBeLessThan(0.1);
    rerender({ value: "#fff" });
    expect(result.current.color.l).toBeCloseTo(1, 1);
  });
});

describe("setFormat gamut clamp (2026-07-12 audit T-2)", () => {
  it("clamps out-of-gamut state into the new format's gamut, pinning hue", () => {
    const { result } = renderHook(() =>
      useColorPicker({ defaultValue: "oklch(0.7 0.4 30)", defaultFormat: "oklch" }),
    );
    expect(result.current.gamut.inSrgb).toBe(false);
    const hueBefore = result.current.color.h;
    act(() => result.current.setFormat("hex"));
    expect(result.current.gamut.inSrgb).toBe(true);
    // Chroma is the only lossy axis: hue must survive the clamp exactly.
    expect(result.current.color.h).toBeCloseTo(hueBefore, 6);
    expect(result.current.color.c).toBeLessThan(0.4);
  });

  it("does not touch state when already inside the new gamut", () => {
    const { result } = renderHook(() =>
      useColorPicker({ defaultValue: "#336699", defaultFormat: "hex" }),
    );
    const before = result.current.color;
    act(() => result.current.setFormat("rgb"));
    expect(result.current.color).toEqual(before);
  });
});

// T-2/T-3 (2026-07-25 adversarial review): the `isControlledStringInput` gate
// on hue substitution was only ever tested from the string-controlled side,
// and the HUE_EPS achromatic threshold was never probed at its boundary.
// Dropping the gate — which would silently revert explicit hue writes on
// achromatic colors — kept the whole suite green.
describe("hue substitution is gated to string-controlled input", () => {
  it("honours an explicit hue write on an uncontrolled achromatic color", () => {
    const { result } = renderHook(() =>
      // Exactly achromatic: c === 0, so isAchromatic() is true and the
      // remembered hue would win if the gate were dropped.
      useColorPicker({ defaultValue: { l: 0.5, c: 0, h: 0, alpha: 1 } }),
    );
    act(() => result.current.setComponent("h", 200));
    expect(result.current.color.h).toBe(200);
  });

  it("honours an explicit hue write on uncontrolled black and white", () => {
    for (const l of [0, 1]) {
      const { result } = renderHook(() =>
        useColorPicker({ defaultValue: { l, c: 0, h: 0, alpha: 1 } }),
      );
      act(() => result.current.setComponent("h", 137));
      expect(result.current.color.h).toBe(137);
    }
  });

  it("honours an explicit hue write on an object-controlled achromatic color", () => {
    let current = { l: 0.5, c: 0, h: 0, alpha: 1 };
    const { result, rerender } = renderHook(() =>
      useColorPicker({
        value: current,
        onValueChange: (c) => {
          current = c;
        },
      }),
    );
    act(() => result.current.setComponent("h", 200));
    rerender();
    expect(result.current.color.h).toBe(200);
  });

  it("still restores the remembered hue for a string-controlled achromatic value", () => {
    // The behavior the gate exists to protect — kept green alongside the
    // cases above so a fix to one can't silently undo the other.
    const { result, rerender } = renderHook(
      ({ value }: { value: string }) => useColorPicker({ value }),
      { initialProps: { value: "oklch(0.6 0.2 275)" } },
    );
    expect(result.current.color.h).toBeCloseTo(275, 0);
    rerender({ value: "#000" });
    expect(result.current.color.h).toBeCloseTo(275, 0);
  });
});

describe("achromatic threshold (HUE_EPS) boundary", () => {
  // HUE_EPS is 1e-4 with inclusive comparisons (`<=` / `>=`). It is observable
  // through whether `lastGoodHueRef` updates: an achromatic color must NOT
  // overwrite the remembered hue. So drive an intermediate color that sits
  // exactly at the threshold, then land on a hue-less string (hex gray) and
  // read back which hue was restored.
  const REMEMBERED = 275;
  const INTERMEDIATE_HUE = 10;

  const hueAfterPassingThrough = (intermediate: OklchColor) => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string | OklchColor }) => useColorPicker({ value }),
      {
        initialProps: {
          value: { l: 0.6, c: 0.2, h: REMEMBERED, alpha: 1 } as
            | string
            | OklchColor,
        },
      },
    );
    rerender({ value: intermediate });
    // Hex gray parses with no hue, so the substitution path runs and reveals
    // whichever hue the ref is currently holding.
    rerender({ value: "#808080" });
    return result.current.color.h;
  };

  it("treats chroma exactly at the epsilon as achromatic", () => {
    expect(
      hueAfterPassingThrough({
        l: 0.5,
        c: 1e-4,
        h: INTERMEDIATE_HUE,
        alpha: 1,
      }),
    ).toBeCloseTo(REMEMBERED, 0);
  });

  it("treats lightness at either epsilon edge as achromatic", () => {
    expect(
      hueAfterPassingThrough({ l: 1e-4, c: 0.2, h: INTERMEDIATE_HUE, alpha: 1 }),
    ).toBeCloseTo(REMEMBERED, 0);
    expect(
      hueAfterPassingThrough({
        l: 1 - 1e-4,
        c: 0.2,
        h: INTERMEDIATE_HUE,
        alpha: 1,
      }),
    ).toBeCloseTo(REMEMBERED, 0);
  });

  it("treats chroma above the epsilon as chromatic, updating the remembered hue", () => {
    expect(
      hueAfterPassingThrough({
        l: 0.5,
        c: 0.01,
        h: INTERMEDIATE_HUE,
        alpha: 1,
      }),
    ).toBeCloseTo(INTERMEDIATE_HUE, 0);
  });
});

describe("non-finite component values are ignored", () => {
  it("setComponent / adjustComponent never store NaN or Infinity", () => {
    const captured: OklchColor[] = [];
    const { result } = renderHook(() =>
      useColorPicker({
        defaultValue: "oklch(0.6 0.12 200 / 0.8)",
        onValueChange: (c) => captured.push(c),
      }),
    );
    const before = result.current.color;
    for (const key of ["l", "c", "h", "alpha"] as const) {
      for (const bad of [NaN, Infinity, -Infinity]) {
        act(() => result.current.setComponent(key, bad));
        act(() => result.current.adjustComponent(key, bad));
      }
    }
    expect(result.current.color).toEqual(before);
    for (const c of captured) expect(c).toEqual(before);
  });
});

describe("object values are hue-normalized", () => {
  it("wraps an out-of-range hue on a controlled object value", () => {
    const { result } = renderHook(() =>
      useColorPicker({ value: { l: 0.5, c: 0.1, h: 720, alpha: 1 } }),
    );
    expect(result.current.color.h).toBeCloseTo(0, 6);
  });

  it("wraps an out-of-range hue on an object defaultValue", () => {
    const { result } = renderHook(() =>
      useColorPicker({ defaultValue: { l: 0.5, c: 0.1, h: -30, alpha: 1 } }),
    );
    expect(result.current.color.h).toBeCloseTo(330, 6);
  });
});

// culori reports a gray's hue as missing (NaN). Such an object used to be
// dropped whole by the non-finite guard, so setColor did nothing.
describe("setColor normalizes an object's hue", () => {
  const start: OklchColor = { l: 0.6, c: 0.1, h: 240, alpha: 1 };

  it("substitutes the remembered hue for a missing one", () => {
    const { result } = renderHook(() => useColorPicker({ defaultValue: start }));
    act(() => result.current.setColor({ l: 0.5, c: 0, h: NaN, alpha: 1 }));
    expect(result.current.color).toEqual({ l: 0.5, c: 0, h: 240, alpha: 1 });
  });

  it("uses the hue of a color set earlier in the same event", () => {
    const { result } = renderHook(() => useColorPicker({ defaultValue: start }));
    act(() => {
      result.current.setColor({ ...start, h: 30 });
      result.current.setColor({ l: 0.5, c: 0, h: NaN, alpha: 1 });
    });
    expect(result.current.color).toEqual({ l: 0.5, c: 0, h: 30, alpha: 1 });
  });

  it("wraps an out-of-range hue", () => {
    const { result } = renderHook(() => useColorPicker({ defaultValue: start }));
    act(() => result.current.setColor({ ...start, h: -30 }));
    expect(result.current.color.h).toBe(330);
  });

  it("still ignores a color with another non-finite channel", () => {
    const { result } = renderHook(() => useColorPicker({ defaultValue: start }));
    act(() => result.current.setColor({ ...start, l: NaN }));
    expect(result.current.color).toEqual(start);
  });
});

// Only chromatic colors used to update the remembered hue, so one picked on
// black or gray (the Hue slider) was lost to the next color without a hue.
describe("a hue set on an achromatic color is remembered", () => {
  const black: OklchColor = { l: 0, c: 0, h: 0, alpha: 1 };
  const setups = {
    uncontrolled: () =>
      renderHook(() => useColorPicker({ defaultValue: black })),
    "object-controlled": () =>
      renderHook(() => {
        const [value, setValue] = useState(black);
        return useColorPicker({ value, onValueChange: (c) => setValue(c) });
      }),
    "string-controlled": () =>
      renderHook(() => {
        const [value, setValue] = useState("oklch(0 0 0)");
        return useColorPicker({
          value,
          format: "oklch",
          onValueChange: (_c, formatted) => setValue(formatted),
        });
      }),
  };
  const grays: Record<string, string | OklchColor> = {
    "a gray string": "#808080",
    "an object without a hue": { l: 0.5, c: 0, h: NaN, alpha: 1 },
  };

  for (const [mode, setup] of Object.entries(setups)) {
    for (const [name, gray] of Object.entries(grays)) {
      it(`survives ${name} in a later event (${mode})`, () => {
        const { result } = setup();
        act(() => result.current.setComponent("h", 200));
        act(() => result.current.setColor(gray));
        act(() => result.current.setComponent("c", 0.1));
        expect(result.current.color).toMatchObject({ c: 0.1, h: 200 });
      });

      it(`survives ${name} in the same event (${mode})`, () => {
        const { result } = setup();
        act(() => {
          result.current.setComponent("h", 200);
          result.current.setColor(gray);
        });
        expect(result.current.color.h).toBe(200);
      });
    }

    it(`an explicit hue of 0 on a gray object wins, and is remembered (${mode})`, () => {
      const { result } = setup();
      act(() => result.current.setColor({ l: 0.6, c: 0.1, h: 240, alpha: 1 }));
      act(() => result.current.setColor({ l: 0.5, c: 0, h: 0, alpha: 1 }));
      expect(result.current.color.h).toBe(0);
      act(() => result.current.setColor("#808080"));
      expect(result.current.color.h).toBe(0);
    });
  }

  it("is forgotten when the parent rejects it", () => {
    const emitted: OklchColor[] = [];
    const { result } = renderHook(() =>
      useColorPicker({ value: black, onValueChange: (c) => emitted.push(c) }),
    );
    act(() => result.current.setComponent("h", 200));
    act(() => result.current.setColor("#808080"));
    expect(emitted.map((c) => c.h)).toEqual([200, 0]);
  });
});

// The remembered hue was seeded from `defaultValue` only, so a controlled
// picker that mounted on a gray object started from hue 0.
describe("a picker that mounts on a gray keeps its hue", () => {
  const gray: OklchColor = { l: 0.5, c: 0, h: 90, alpha: 1 };
  const setups = {
    "defaultValue object": { defaultValue: gray },
    "value object": { value: gray },
    "value string": { value: "oklch(0.5 0 90)" },
  };
  for (const [name, props] of Object.entries(setups)) {
    it(`emits it with a gray string (${name})`, () => {
      const emitted: OklchColor[] = [];
      const { result } = renderHook(() =>
        useColorPicker({ ...props, onValueChange: (c) => emitted.push(c) }),
      );
      act(() => result.current.setColor("#333333"));
      expect(emitted.map((c) => c.h)).toEqual([90]);
    });
  }

  it("shows it when the parent then passes a gray string", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string | OklchColor }) => useColorPicker({ value }),
      { initialProps: { value: gray as string | OklchColor } },
    );
    rerender({ value: "#333333" });
    expect(result.current.color.h).toBe(90);
  });
});

// The setters remembered a gray's hue only when it came back exactly as
// emitted by the event's last setter.
describe("the setters remember the hue of the gray the parent settled on", () => {
  const gray: OklchColor = { l: 0.5, c: 0, h: 0, alpha: 1 };

  /** `answer` returns the color to store, or null to ignore the change. */
  const setup = (
    initial: OklchColor,
    answer: (c: OklchColor) => OklchColor | null,
  ) => {
    const emitted: OklchColor[] = [];
    const hook = renderHook(() => {
      const [value, setValue] = useState(initial);
      return useColorPicker({
        value,
        onValueChange: (c) => {
          emitted.push(c);
          const next = answer(c);
          if (next) setValue(next);
        },
      });
    });
    return { ...hook, emitted };
  };

  it("when the parent rounds it", () => {
    const { result, emitted } = setup(gray, (c) => ({ ...c, h: Math.round(c.h) }));
    act(() => result.current.setComponent("h", 200.25));
    expect(result.current.color.h).toBe(200);
    act(() => result.current.setColor("#808080"));
    expect(emitted.at(-1)?.h).toBe(200);
  });

  it("when the parent refuses the event's later change", () => {
    const { result, emitted } = setup(gray, (c) => (c.h === 90 ? null : c));
    act(() => {
      result.current.setComponent("h", 200);
      result.current.setComponent("h", 90);
    });
    expect(result.current.color.h).toBe(200);
    act(() => result.current.setColor("#808080"));
    expect(emitted.at(-1)?.h).toBe(200);
  });

  it("but not the 0 that stands in for a missing hue", () => {
    const { result, emitted } = setup({ l: 0.6, c: 0.1, h: 240, alpha: 1 }, (c) =>
      c.c === 0 ? { ...c, h: NaN } : c,
    );
    act(() => result.current.setComponent("c", 0));
    act(() => result.current.setColor("#808080"));
    expect(emitted.at(-1)?.h).toBe(240);
  });

  it("and a gray string from the parent shows a hue it accepted", () => {
    let store: (value: string | OklchColor) => void = () => {};
    const { result } = renderHook(() => {
      const [value, setValue] = useState<string | OklchColor>(gray);
      store = setValue;
      return useColorPicker({ value, onValueChange: (c) => setValue(c) });
    });
    act(() => result.current.setComponent("h", 200));
    act(() => store("#808080"));
    expect(result.current.color.h).toBe(200);
  });

  it("without changing the hue a gray string from the parent shows", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: string | OklchColor }) => useColorPicker({ value }),
      {
        initialProps: {
          value: { l: 0.6, c: 0.2, h: 275, alpha: 1 } as string | OklchColor,
        },
      },
    );
    rerender({ value: { ...gray, h: 10 } });
    // Reconciles again on the same gray, with nothing emitted in between.
    act(() => result.current.setFormat("hex"));
    rerender({ value: "#808080" });
    expect(result.current.color.h).toBe(275);
  });
});

// A gray edit without a hue is emitted with the hue already showing, so the
// hue alone can't tell a refused edit from an accepted one.
describe("a gray string from the parent after a gray edit", () => {
  const setup = (answer: (c: OklchColor, value: OklchColor) => OklchColor) => {
    let store: (value: string | OklchColor) => void = () => {};
    const hook = renderHook(() => {
      const [value, setValue] = useState<string | OklchColor>({
        l: 0.6, c: 0.1, h: 120, alpha: 1,
      });
      store = setValue;
      return useColorPicker({
        value,
        onValueChange: (c) => setValue(answer(c, value as OklchColor)),
      });
    });
    // Shown, but not remembered for gray strings: nobody picked this hue.
    act(() => store({ l: 0.5, c: 0, h: 10, alpha: 1 }));
    act(() => hook.result.current.setColor("#888888"));
    const { l } = hook.result.current.color;
    act(() => store("#777777"));
    return { l, h: hook.result.current.color.h };
  };

  it("shows the earlier hue when the parent ignored the edit", () => {
    expect(setup((_c, value) => value)).toEqual({ l: 0.5, h: 120 });
  });

  it("shows the earlier hue when the parent answered with a copy of its value", () => {
    expect(setup((_c, value) => ({ ...value }))).toEqual({ l: 0.5, h: 120 });
  });

  it("shows the edit's hue when the parent accepted it", () => {
    expect(setup((c) => c).h).toBe(10);
  });

  it("shows the edit's hue when the parent rounded its lightness", () => {
    expect(setup((c) => ({ ...c, l: 0.6 }))).toEqual({ l: 0.6, h: 10 });
  });
});

// The missing hue is shown as 0, so picking 0 emits the color already showing.
describe("a gray string from the parent after hue 0 is picked on a hueless gray", () => {
  const hueless: OklchColor = { l: 0.5, c: 0, h: NaN, alpha: 1 };
  /** The parent answers the event's first change and ignores the second. */
  const setup = (answer: (c: OklchColor) => OklchColor) => {
    let store: (value: string | OklchColor) => void = () => {};
    let left = 1;
    const { result } = renderHook(() => {
      const [value, setValue] = useState<string | OklchColor>({
        l: 0.6, c: 0.1, h: 120, alpha: 1,
      });
      store = setValue;
      return useColorPicker({
        value,
        onValueChange: (c) => {
          if (left-- > 0) setValue(answer(c));
        },
      });
    });
    act(() => store(hueless));
    act(() => {
      result.current.setComponent("h", 0);
      result.current.setComponent("alpha", 0.6);
    });
    expect(result.current.color).toEqual({ ...hueless, h: 0 });
    act(() => store("#777777"));
    return result.current.color.h;
  };

  it("shows 0 when the parent accepted the hue", () => {
    expect(setup((c) => c)).toBe(0);
  });

  it("shows the earlier hue when a copy of the hueless gray refused it", () => {
    expect(setup(() => ({ ...hueless }))).toBe(120);
  });
});

describe("string-controlled echo of `formatted`", () => {
  // The common controlled pattern: the parent stores the `formatted` string
  // and feeds it straight back as `value`. Each echo must settle — a format
  // whose output re-parses to a slightly different string would creep.
  it("settles after one echo in every format and keeps the hue through gray", () => {
    for (const format of ["hex", "rgb", "hsl", "hsb", "oklch", "oklab", "p3"] as const) {
      let value = "oklch(0.62 0.11 212.7)";
      const { result, rerender } = renderHook(() =>
        useColorPicker({
          value,
          format,
          onValueChange: (_c, formatted) => {
            value = formatted;
          },
        }),
      );
      act(() => result.current.setComponent("l", 0.55));
      rerender();
      const first = result.current.formatted;
      expect(value, format).toBe(first);
      act(() => result.current.setColor(result.current.formatted));
      rerender();
      expect(result.current.formatted, format).toBe(first);

      // Desaturate to gray through the echo: the remembered hue must survive.
      const hueBefore = result.current.color.h;
      act(() => result.current.setComponent("c", 0));
      rerender();
      expect(result.current.color.c, format).toBeLessThan(1e-3);
      expect(result.current.color.h, format).toBeCloseTo(hueBefore, 0);
    }
  });
});

// Setters used to read `color` from the render closure, so a second call in
// the same event started from the pre-event color and discarded the first.
describe("setters chained in one event build on each other", () => {
  const start: OklchColor = { l: 0.5, c: 0.05, h: 100, alpha: 1 };

  /** Parent that stores whatever it is given, uncontrolled or controlled. */
  const setups = {
    uncontrolled: () =>
      renderHook(() => useColorPicker({ defaultValue: start })),
    "object-controlled": () =>
      renderHook(() => {
        const [value, setValue] = useState(start);
        return useColorPicker({ value, onValueChange: (c) => setValue(c) });
      }),
    "string-controlled": () =>
      renderHook(() => {
        const [value, setValue] = useState("oklch(0.5 0.05 100)");
        return useColorPicker({
          value,
          format: "oklch",
          onValueChange: (_c, formatted) => setValue(formatted),
        });
      }),
  };

  for (const [mode, setup] of Object.entries(setups)) {
    it(`keeps every setComponent (${mode})`, () => {
      const { result } = setup();
      act(() => {
        result.current.setComponent("l", 0.7);
        result.current.setComponent("c", 0.1);
      });
      expect(result.current.color.l).toBeCloseTo(0.7, 6);
      expect(result.current.color.c).toBeCloseTo(0.1, 6);
      expect(result.current.color.h).toBeCloseTo(100, 6);
    });

    it(`applies every adjustComponent delta (${mode})`, () => {
      const { result } = setup();
      act(() => {
        result.current.adjustComponent("l", 0.1);
        result.current.adjustComponent("l", 0.1);
      });
      expect(result.current.color.l).toBeCloseTo(0.7, 6);
    });

    it(`builds on a preceding setColor (${mode})`, () => {
      const { result } = setup();
      act(() => {
        result.current.setColor({ l: 0.6, c: 0.1, h: 240, alpha: 1 });
        result.current.setComponent("alpha", 0.5);
      });
      expect(result.current.color.h).toBeCloseTo(240, 6);
      expect(result.current.color.alpha).toBeCloseTo(0.5, 6);
    });

    it(`keeps the hue of a color set just before a gray string (${mode})`, () => {
      const { result } = setup();
      act(() => {
        result.current.setColor({ l: 0.6, c: 0.1, h: 240, alpha: 1 });
        result.current.setColor("#808080");
      });
      expect(result.current.color.h).toBeCloseTo(240, 6);
    });

    it(`remembers a hue through several achromatic strings (${mode})`, () => {
      const { result } = setup();
      act(() => {
        result.current.setColor({ l: 0.6, c: 0.1, h: 240, alpha: 1 });
        result.current.setColor("black");
        result.current.setColor("white");
      });
      expect(result.current.color).toMatchObject({ l: 1, h: 240 });
      // The hue must outlive the event, not only the batch.
      act(() => result.current.setColor("#808080"));
      expect(result.current.color.h).toBeCloseTo(240, 6);
    });
  }

  it("setFormat clamps the color set just before it", () => {
    const { result } = renderHook(() =>
      useColorPicker({ defaultValue: start, defaultFormat: "oklch" }),
    );
    act(() => {
      result.current.setColor({ l: 0.7, c: 0.4, h: 30, alpha: 1 });
      result.current.setFormat("hex");
    });
    expect(result.current.gamut.inSrgb).toBe(true);
    expect(result.current.color.h).toBeCloseTo(30, 6);
  });

  it("forgets a hue the parent rejected", () => {
    const emitted: OklchColor[] = [];
    const { result } = renderHook(() =>
      useColorPicker({ value: start, onValueChange: (c) => emitted.push(c) }),
    );
    act(() => result.current.setColor({ l: 0.6, c: 0.1, h: 240, alpha: 1 }));
    act(() => {
      result.current.setColor("black");
      result.current.setColor("white");
    });
    expect(emitted.map((c) => c.h)).toEqual([240, 100, 100]);
  });

  it("emits in the format set just before the change", () => {
    const formatted: string[] = [];
    const { result } = renderHook(() =>
      useColorPicker({
        defaultValue: start,
        defaultFormat: "oklch",
        onValueChange: (_c, f) => formatted.push(f),
      }),
    );
    act(() => {
      result.current.setFormat("hex");
      result.current.setComponent("l", 0.6);
    });
    expect(formatted).toEqual([result.current.formatStrings.hex]);
  });

  it("emits in the controlled format again after the parent rejects a format", () => {
    const formatted: string[] = [];
    const { result } = renderHook(() =>
      useColorPicker({
        defaultValue: start,
        format: "oklch",
        onValueChange: (_c, f) => formatted.push(f),
      }),
    );
    act(() => result.current.setFormat("hex"));
    act(() => result.current.setComponent("l", 0.6));
    expect(formatted).toEqual([result.current.formatStrings.oklch]);
  });

  it("starts from the controlled value again after the parent rejects a change", () => {
    for (const value of [start, "oklch(0.5 0.05 100)"]) {
      const emitted: OklchColor[] = [];
      const { result } = renderHook(() =>
        useColorPicker({ value, onValueChange: (c) => emitted.push(c) }),
      );
      act(() => result.current.setComponent("l", 0.9));
      act(() => result.current.setComponent("c", 0.1));
      expect(emitted[1].l).toBeCloseTo(0.5, 6);
      expect(emitted[1].c).toBeCloseTo(0.1, 6);
    }
  });
});
