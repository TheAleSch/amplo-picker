import { describe, it, expect } from "vitest";
import { useState } from "react";
import { renderHook, act } from "@testing-library/react";
import { useGradientPicker } from "./use-gradient-picker";
import {
  DEFAULT_LINEAR,
  DEFAULT_RADIAL,
  type Gradient,
  type GradientStop,
  type LinearGradient,
  type RadialGradient,
} from "../lib/gradient";

describe("useGradientPicker", () => {
  it("defaults to a linear gradient when no value is provided", () => {
    const { result } = renderHook(() => useGradientPicker({}));
    expect(result.current.gradient.type).toBe("linear");
    expect(result.current.gradient.stops).toHaveLength(2);
    expect(result.current.selectedStopId).toBe(result.current.stops[0].id);
  });

  it("addStop inserts a stop at the requested position", () => {
    const { result } = renderHook(() => useGradientPicker({ defaultValue: DEFAULT_LINEAR }));
    act(() => {
      result.current.addStop(0.5, { l: 0.5, c: 0.1, h: 200, alpha: 1 });
    });
    expect(result.current.stops).toHaveLength(3);
    expect(result.current.stops[1].position).toBeCloseTo(0.5);
    expect(result.current.selectedStopId).toBe(result.current.stops[1].id);
  });

  it("removeStop removes by id and reselects a neighbor", () => {
    const { result } = renderHook(() => useGradientPicker({ defaultValue: DEFAULT_LINEAR }));
    const firstId = result.current.stops[0].id;
    act(() => {
      result.current.removeStop(firstId);
    });
    expect(result.current.stops).toHaveLength(1);
    expect(result.current.selectedStopId).toBe(result.current.stops[0].id);
  });

  it("removeStop is a no-op when only one stop remains", () => {
    const { result } = renderHook(() =>
      useGradientPicker({
        defaultValue: { ...DEFAULT_LINEAR, stops: [DEFAULT_LINEAR.stops[0]] },
      }),
    );
    const onlyId = result.current.stops[0].id;
    act(() => {
      result.current.removeStop(onlyId);
    });
    expect(result.current.stops).toHaveLength(1);
  });

  it("moveStop preserves selection by id (not by index)", () => {
    const { result } = renderHook(() => useGradientPicker({ defaultValue: DEFAULT_LINEAR }));
    const firstId = result.current.stops[0].id;
    act(() => {
      result.current.selectStop(firstId);
    });
    act(() => {
      result.current.moveStop(firstId, 1.0);
    });
    expect(result.current.selectedStopId).toBe(firstId);
    expect(result.current.stops[result.current.stops.length - 1].id).toBe(firstId);
  });

  it("setType switches type while preserving stops", () => {
    const { result } = renderHook(() => useGradientPicker({ defaultValue: DEFAULT_LINEAR }));
    const stopsBefore = result.current.stops.map((s) => s.position);
    act(() => {
      result.current.setType("radial");
    });
    expect(result.current.gradient.type).toBe("radial");
    expect(result.current.stops.map((s) => s.position)).toEqual(stopsBefore);
  });

  it("setType to conic preserves stops and uses default startAngle / center", () => {
    const { result } = renderHook(() => useGradientPicker({ defaultValue: DEFAULT_LINEAR }));
    act(() => {
      result.current.setType("conic");
    });
    expect(result.current.gradient.type).toBe("conic");
    expect((result.current.gradient as Extract<Gradient, { type: "conic" }>).startAngle).toBe(0);
  });

  it("reverseStops mirrors stop positions around 0.5 and keeps ids attached to colors", () => {
    const { result } = renderHook(() =>
      useGradientPicker({
        defaultValue: {
          ...DEFAULT_LINEAR,
          stops: [
            { color: { l: 1, c: 0, h: 0, alpha: 1 }, position: 0 },
            { color: { l: 0.5, c: 0.2, h: 200, alpha: 1 }, position: 0.3 },
            { color: { l: 0, c: 0, h: 0, alpha: 1 }, position: 1 },
          ],
        },
      }),
    );
    const ids = result.current.stops.map((s) => s.id);
    const colorsByOriginalId = new Map(
      result.current.stops.map((s) => [s.id, s.color]),
    );
    act(() => {
      result.current.reverseStops();
    });
    const positionsAfter = result.current.stops.map((s) => s.position);
    expect(positionsAfter).toEqual([0, 0.7, 1]);
    // Each original id still points at the same color it had.
    for (const s of result.current.stops) {
      expect(s.color).toEqual(colorsByOriginalId.get(s.id));
    }
    expect(new Set(result.current.stops.map((s) => s.id))).toEqual(new Set(ids));
  });

  describe("setRadialShape", () => {
    const asRadial = (g: Gradient) => g as RadialGradient;

    it("toggling ellipse → circle drops the ellipse `radii` override", () => {
      const { result } = renderHook(() =>
        useGradientPicker({ defaultValue: DEFAULT_RADIAL }),
      );
      // Start on ellipse with an explicit radii override (the picker's
      // ellipse path produces this state).
      act(() => {
        result.current.setRadialShape("ellipse");
        result.current.setRadii({ x: 0.6, y: 0.3 });
      });
      expect(asRadial(result.current.gradient).radii).toEqual({ x: 0.6, y: 0.3 });
      act(() => {
        result.current.setRadialShape("circle");
      });
      const g = asRadial(result.current.gradient);
      expect(g.shape).toBe("circle");
      // Critical: the ellipse override must not survive the shape flip,
      // otherwise emit falls into the `radii` branch and keeps drawing an
      // ellipse despite shape === "circle".
      expect(g.radii).toBeUndefined();
    });

    it("toggling circle → ellipse drops the circle `radiusPx` override", () => {
      const { result } = renderHook(() =>
        useGradientPicker({ defaultValue: DEFAULT_RADIAL }),
      );
      act(() => {
        result.current.setRadialShape("circle");
        result.current.setRadiusPx(120);
      });
      expect(asRadial(result.current.gradient).radiusPx).toBe(120);
      act(() => {
        result.current.setRadialShape("ellipse");
      });
      const g = asRadial(result.current.gradient);
      expect(g.shape).toBe("ellipse");
      expect(g.radiusPx).toBeUndefined();
    });

    it("toggling away and back restores the previous override per shape", () => {
      const { result } = renderHook(() =>
        useGradientPicker({ defaultValue: DEFAULT_RADIAL }),
      );
      act(() => {
        result.current.setRadialShape("ellipse");
        result.current.setRadii({ x: 0.6, y: 0.3 });
      });
      act(() => {
        result.current.setRadialShape("circle");
        result.current.setRadiusPx(80);
      });
      let g = asRadial(result.current.gradient);
      expect(g.shape).toBe("circle");
      expect(g.radiusPx).toBe(80);
      expect(g.radii).toBeUndefined();
      // Toggling back to ellipse must restore the prior ellipse radii (not
      // leave the user with a cleared override they can't recover from the
      // UI — the px input is hidden on ellipse).
      act(() => {
        result.current.setRadialShape("ellipse");
      });
      g = asRadial(result.current.gradient);
      expect(g.shape).toBe("ellipse");
      expect(g.radii).toEqual({ x: 0.6, y: 0.3 });
      expect(g.radiusPx).toBeUndefined();
      // And back to circle restores radiusPx.
      act(() => {
        result.current.setRadialShape("circle");
      });
      g = asRadial(result.current.gradient);
      expect(g.shape).toBe("circle");
      expect(g.radiusPx).toBe(80);
      expect(g.radii).toBeUndefined();
    });

    it("setCenter does not clear an explicit `radiusPx` (move-gradient flow)", () => {
      // Repro for: shape=circle, user types r=55%, then drags the gradient
      // by its center handle on the Area. After release, `r` was going
      // back to "auto" because something was clearing radiusPx.
      const { result } = renderHook(() =>
        useGradientPicker({ defaultValue: DEFAULT_RADIAL }),
      );
      act(() => {
        result.current.setRadialShape("circle");
        result.current.setRadiusPx(120);
      });
      expect(asRadial(result.current.gradient).radiusPx).toBe(120);
      act(() => {
        result.current.setCenter({ x: 0.6, y: 0.4 });
      });
      const g = asRadial(result.current.gradient);
      expect(g.center).toEqual({ x: 0.6, y: 0.4 });
      // Critical: moving the center must not erase the user's explicit
      // radius — that override lives independent of the center.
      expect(g.radiusPx).toBe(120);
    });

    it("setType to non-radial clears stashes so a later radial starts fresh", () => {
      const { result } = renderHook(() =>
        useGradientPicker({ defaultValue: DEFAULT_RADIAL }),
      );
      act(() => {
        result.current.setRadialShape("circle");
        result.current.setRadiusPx(200);
      });
      act(() => {
        result.current.setType("linear");
      });
      act(() => {
        result.current.setType("radial");
      });
      // Fresh radial defaults to ellipse with no overrides. Toggling to
      // circle should NOT pull the old 200px stash from before the type
      // round-trip.
      act(() => {
        result.current.setRadialShape("circle");
      });
      const g = asRadial(result.current.gradient);
      expect(g.shape).toBe("circle");
      expect(g.radiusPx).toBeUndefined();
    });

    // Regression: Shift-drag / Shift-keyboard on the radial-edge overlay
    // handle flips which setter the overlay calls (setRadiusPx vs setRadii),
    // but the shape field used to stay put — leaving e.g. {shape:"circle",
    // radii:{...}} where formatGradient emits an ellipse and the
    // RadiusInput (circle-only) shows stale data. The setters now enforce
    // their implied shape and stash the displaced value for round-trip.
    it("setRadii from shape=circle flips shape to ellipse and stashes radiusPx", () => {
      const { result } = renderHook(() =>
        useGradientPicker({ defaultValue: DEFAULT_RADIAL }),
      );
      act(() => {
        result.current.setRadialShape("circle");
        result.current.setRadiusPx(140);
      });
      // Simulate a Shift-drag on the overlay from a circle state.
      act(() => {
        result.current.setRadii({ x: 0.4, y: 0.7 });
      });
      let g = asRadial(result.current.gradient);
      expect(g.shape).toBe("ellipse");
      expect(g.radii).toEqual({ x: 0.4, y: 0.7 });
      expect(g.radiusPx).toBeUndefined();
      // Flipping back via the ShapeSwitcher must restore the user's
      // pre-Shift-drag circle radius (it was stashed during setRadii).
      act(() => {
        result.current.setRadialShape("circle");
      });
      g = asRadial(result.current.gradient);
      expect(g.shape).toBe("circle");
      expect(g.radiusPx).toBe(140);
    });

    it("setRadiusPx from shape=ellipse flips shape to circle and stashes radii", () => {
      const { result } = renderHook(() =>
        useGradientPicker({ defaultValue: DEFAULT_RADIAL }),
      );
      act(() => {
        result.current.setRadialShape("ellipse");
        result.current.setRadii({ x: 0.6, y: 0.2 });
      });
      // Simulate a Shift-drag on the overlay from an ellipse state.
      act(() => {
        result.current.setRadiusPx(90);
      });
      let g = asRadial(result.current.gradient);
      expect(g.shape).toBe("circle");
      expect(g.radiusPx).toBe(90);
      expect(g.radii).toBeUndefined();
      act(() => {
        result.current.setRadialShape("ellipse");
      });
      g = asRadial(result.current.gradient);
      expect(g.shape).toBe("ellipse");
      expect(g.radii).toEqual({ x: 0.6, y: 0.2 });
    });
  });

  it("onValueChange emits a clean Gradient (no internal ids)", () => {
    let emitted: Gradient | null = null;
    const { result } = renderHook(() =>
      useGradientPicker({
        defaultValue: DEFAULT_LINEAR,
        onValueChange: (g) => {
          emitted = g;
        },
      }),
    );
    act(() => {
      result.current.setAngle(45);
    });
    expect(emitted).not.toBeNull();
    expect((emitted as unknown as LinearGradient).angle).toBe(45);
    for (const s of (emitted as unknown as LinearGradient).stops) {
      expect((s as unknown as { id?: string }).id).toBeUndefined();
    }
  });
});

describe("setCenter clamps to the gradient box (2026-07-12 audit C-8)", () => {
  it("clamps out-of-box centers like setLinearStart/End do", () => {
    const { result } = renderHook(() =>
      useGradientPicker({ defaultValue: DEFAULT_RADIAL }),
    );
    act(() => {
      result.current.setCenter({ x: 1.7, y: -0.3 });
    });
    const g = result.current.gradient;
    expect(g.type).toBe("radial");
    if (g.type === "radial") {
      expect(g.center).toEqual({ x: 1, y: 0 });
    }
  });
});

describe("reverseStops midpoint hints (2026-07-12 audit T-4)", () => {
  it("re-attaches mirrored hints to the stop that follows in the new order", () => {
    const white = { l: 1, c: 0, h: 0, alpha: 1 };
    const black = { l: 0, c: 0, h: 0, alpha: 1 };
    const { result } = renderHook(() =>
      useGradientPicker({
        defaultValue: {
          ...DEFAULT_LINEAR,
          stops: [
            { color: white, position: 0 },
            // Hint at 10% belongs to the white→black segment, stored on the
            // following stop per the lib convention.
            { color: black, position: 1, hint: 0.1 },
          ],
        },
      }),
    );
    act(() => result.current.reverseStops());
    const stops = result.current.stops;
    // Order flipped: black now first, white last.
    expect(stops[0].color.l).toBe(0);
    expect(stops[1].color.l).toBe(1);
    // The mirrored hint (0.9) must live on the *following* stop of the
    // black→white segment — the white stop — or formatStops drops it.
    expect(stops[0].hint).toBeUndefined();
    expect(stops[1].hint).toBeCloseTo(0.9, 6);
  });
});

describe("reverseStops hard stops", () => {
  it("reverses the order of stops that share a position", () => {
    const red = { l: 0.6, c: 0.2, h: 30, alpha: 1 };
    const blue = { l: 0.5, c: 0.2, h: 260, alpha: 1 };
    const { result } = renderHook(() =>
      useGradientPicker({
        defaultValue: {
          ...DEFAULT_LINEAR,
          // Two hard-edged bands: red [0, .5], blue [.5, 1].
          stops: [
            { color: red, position: 0 },
            { color: red, position: 0.5 },
            { color: blue, position: 0.5 },
            { color: blue, position: 1 },
          ],
        },
      }),
    );
    act(() => result.current.reverseStops());
    const hues = result.current.stops.map((s) => s.color.h);
    const positions = result.current.stops.map((s) => s.position);
    expect(positions).toEqual([0, 0.5, 0.5, 1]);
    // Bands swap, still hard-edged: blue blue red red — not blue red blue red.
    expect(hues).toEqual([260, 260, 30, 30]);
  });
});

describe("removeStop unknown id (2026-07-12 audit T-5)", () => {
  it("is a no-op for an id that does not exist", () => {
    const { result } = renderHook(() =>
      useGradientPicker({ defaultValue: DEFAULT_LINEAR }),
    );
    const before = result.current.stops;
    act(() => result.current.removeStop("no-such-id"));
    expect(result.current.stops).toEqual(before);
  });
});

// I-2 (2026-07-25 adversarial review): attachIds — behind the initial seed,
// setGradient, and the controlled structural-mismatch sync — kept the caller's
// array order, while formatGradient emits in array order and CSS requires
// non-decreasing positions. An out-of-order (but type-legal) gradient emitted
// CSS the browser silently clamps into a flat ramp.
describe("stop ordering at the entry points", () => {
  const scrambled: Gradient = {
    ...DEFAULT_LINEAR,
    stops: [
      { position: 1, color: { l: 0.5, c: 0.2, h: 260, alpha: 1 } },
      { position: 0.25, color: { l: 0.7, c: 0.2, h: 120, alpha: 1 } },
      { position: 0, color: { l: 0.6, c: 0.2, h: 30, alpha: 1 } },
    ],
  };

  const positions = (stops: readonly { position: number }[]) =>
    stops.map((s) => s.position);

  const isNonDecreasing = (xs: number[]) =>
    xs.every((x, i) => i === 0 || xs[i - 1] <= x);

  it("sorts an out-of-order defaultValue", () => {
    const { result } = renderHook(() =>
      useGradientPicker({ defaultValue: scrambled }),
    );
    expect(positions(result.current.stops)).toEqual([0, 0.25, 1]);
  });

  it("sorts an out-of-order controlled value", () => {
    const { result } = renderHook(() =>
      useGradientPicker({ value: scrambled }),
    );
    expect(positions(result.current.stops)).toEqual([0, 0.25, 1]);
  });

  it("sorts an out-of-order setGradient", () => {
    const { result } = renderHook(() =>
      useGradientPicker({ defaultValue: DEFAULT_LINEAR }),
    );
    act(() => {
      result.current.setGradient(scrambled);
    });
    expect(positions(result.current.stops)).toEqual([0, 0.25, 1]);
  });

  it("emits CSS whose stop percentages never decrease", () => {
    const emitted: string[] = [];
    const { result } = renderHook(() =>
      useGradientPicker({
        defaultValue: DEFAULT_LINEAR,
        onValueChange: (_g, css) => emitted.push(css),
      }),
    );
    act(() => {
      result.current.setGradient(scrambled);
    });
    const css = emitted.at(-1)!;
    const percents = [...css.matchAll(/(-?[\d.]+)%/g)].map((m) =>
      Number(m[1]),
    );
    expect(percents.length).toBeGreaterThan(0);
    expect(isNonDecreasing(percents)).toBe(true);
  });

  it("selects the lowest-positioned stop, not the array-first one", () => {
    const { result } = renderHook(() =>
      useGradientPicker({ defaultValue: scrambled }),
    );
    expect(result.current.selectedStop?.position).toBe(0);
  });

  it("keeps ordering stable through a later color edit", () => {
    const { result } = renderHook(() =>
      useGradientPicker({ defaultValue: scrambled }),
    );
    const midId = result.current.stops[1].id;
    act(() => {
      result.current.setStopColor(midId, { l: 0.4, c: 0.1, h: 200, alpha: 1 });
    });
    expect(positions(result.current.stops)).toEqual([0, 0.25, 1]);
  });
});

// T-11 (2026-07-25 adversarial review): neither endpoint setter was ever
// called, so the clamp01 guards and the atan2 angle recomputation were
// unverified.
describe("setLinearStart / setLinearEnd", () => {
  it("clamps out-of-range coordinates into 0..1", () => {
    const { result } = renderHook(() =>
      useGradientPicker({ defaultValue: DEFAULT_LINEAR }),
    );
    act(() => {
      result.current.setLinearStart({ x: -3, y: 42 });
      result.current.setLinearEnd({ x: 1.5, y: -0.2 });
    });
    const g = result.current.gradient as LinearGradient;
    expect(g.start).toEqual({ x: 0, y: 1 });
    expect(g.end).toEqual({ x: 1, y: 0 });
  });

  it("recomputes the angle from the endpoint direction", () => {
    const { result } = renderHook(() =>
      useGradientPicker({ defaultValue: DEFAULT_LINEAR }),
    );
    act(() => {
      // Straight down the box: CSS 0deg points up, so down is 180deg.
      result.current.setLinearStart({ x: 0.5, y: 0 });
      result.current.setLinearEnd({ x: 0.5, y: 1 });
    });
    expect((result.current.gradient as LinearGradient).angle).toBeCloseTo(180, 3);

    act(() => {
      // Left-to-right is 90deg.
      result.current.setLinearStart({ x: 0, y: 0.5 });
      result.current.setLinearEnd({ x: 1, y: 0.5 });
    });
    expect((result.current.gradient as LinearGradient).angle).toBeCloseTo(90, 3);
  });

  it("clears the positioned override when passed undefined", () => {
    const { result } = renderHook(() =>
      useGradientPicker({ defaultValue: DEFAULT_LINEAR }),
    );
    act(() => {
      result.current.setLinearStart({ x: 0, y: 0 });
      result.current.setLinearEnd({ x: 1, y: 1 });
    });
    expect((result.current.gradient as LinearGradient).start).toBeDefined();
    act(() => {
      result.current.setLinearStart(undefined);
    });
    expect((result.current.gradient as LinearGradient).start).toBeUndefined();
  });
});

// R2-1 (2026-07-25 adversarial review, round 2): sorting stops on entry made
// the controlled structural-match compare a sorted prev against the caller's
// raw array order. A consumer holding stops in insertion order then failed the
// match on every update, minting fresh ids each time — which orphaned
// selectedStopId (selectedStop went null) and any per-stop color format.
describe("controlled sync keeps stop identity stable", () => {
  const unsorted: LinearGradient = {
    ...DEFAULT_LINEAR,
    stops: [
      { position: 0.7, color: { l: 0.5, c: 0.2, h: 260, alpha: 1 } },
      { position: 0.2, color: { l: 0.6, c: 0.2, h: 30, alpha: 1 } },
    ],
  };

  /** An update that touches nothing about the stops. */
  const unrelatedEdit = (g: LinearGradient): LinearGradient => ({
    ...g,
    interp: g.interp === "oklch" ? "oklab" : "oklch",
  });

  it("preserves ids across an unrelated update to an unsorted controlled value", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) => useGradientPicker({ value }),
      { initialProps: { value: unsorted } },
    );
    const before = result.current.stops.map((s) => s.id);
    rerender({ value: unrelatedEdit(unsorted) });
    expect(result.current.stops.map((s) => s.id)).toEqual(before);
  });

  it("keeps the selection resolvable across that update", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) => useGradientPicker({ value }),
      { initialProps: { value: unsorted } },
    );
    const selected = result.current.selectedStopId;
    rerender({ value: unrelatedEdit(unsorted) });
    expect(result.current.selectedStopId).toBe(selected);
    expect(result.current.selectedStop).not.toBeNull();
  });

  it("keeps per-stop color formats attached across that update", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) => useGradientPicker({ value }),
      { initialProps: { value: unsorted } },
    );
    const id = result.current.stops[0].id;
    act(() => {
      result.current.setStopColorFormat(id, "hsl");
    });
    rerender({ value: unrelatedEdit(unsorted) });
    expect(result.current.getStopColorFormat(id)).toBe("hsl");
  });

  it("still re-keys when the stop set genuinely changes shape", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) => useGradientPicker({ value }),
      { initialProps: { value: unsorted } },
    );
    const before = result.current.stops.map((s) => s.id);
    rerender({
      value: {
        ...unsorted,
        stops: [
          ...unsorted.stops,
          { position: 0.9, color: { l: 0.4, c: 0.1, h: 10, alpha: 1 } },
        ],
      },
    });
    expect(result.current.stops).toHaveLength(3);
    expect(result.current.stops.map((s) => s.id)).not.toEqual(before);
  });

  it("still sorts the stops it stores from an unsorted controlled value", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) => useGradientPicker({ value }),
      { initialProps: { value: unsorted } },
    );
    rerender({ value: unrelatedEdit(unsorted) });
    expect(result.current.stops.map((s) => s.position)).toEqual([0.2, 0.7]);
  });
});

// R3-1 (2026-07-25 adversarial review, round 3): documents — rather than
// asserts as desirable — how stops sharing a position behave on a controlled
// reorder *when the consumer supplies no ids*. Index is then the only
// disambiguator, so the colors move between the existing ids. Verified
// identical on the pre-review baseline (d2cba69~1), so this is long-standing
// behavior, not a consequence of sorting stops on entry. The opt-in fix is
// `GradientStop.id` — see "controlled stop identity" below.
describe("stop identity with duplicate positions", () => {
  const gray = { l: 0.9, c: 0, h: 0, alpha: 1 };
  const warm = { l: 0.6, c: 0.2, h: 30, alpha: 1 };
  const cool = { l: 0.5, c: 0.2, h: 260, alpha: 1 };

  const at = (stops: LinearGradient["stops"]): LinearGradient => ({
    ...DEFAULT_LINEAR,
    stops,
  });

  it("keeps ids by index when two coincident stops are swapped", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) => useGradientPicker({ value }),
      {
        initialProps: {
          value: at([
            { position: 0, color: gray },
            { position: 0.5, color: warm },
            { position: 0.5, color: cool },
          ]) as Gradient,
        },
      },
    );
    const ids = result.current.stops.map((s) => s.id);

    rerender({
      value: at([
        { position: 0, color: gray },
        { position: 0.5, color: cool },
        { position: 0.5, color: warm },
      ]) as Gradient,
    });

    // Ids are stable…
    expect(result.current.stops.map((s) => s.id)).toEqual(ids);
    // …and the colors moved between them, following array order.
    expect(result.current.stops[1].color.h).toBeCloseTo(cool.h, 0);
    expect(result.current.stops[2].color.h).toBeCloseTo(warm.h, 0);
  });

  it("does not drop or duplicate a stop when positions collide", () => {
    const { result } = renderHook(() =>
      useGradientPicker({
        value: at([
          { position: 0.5, color: warm },
          { position: 0.5, color: cool },
          { position: 0.5, color: gray },
        ]) as Gradient,
      }),
    );
    expect(result.current.stops).toHaveLength(3);
    expect(new Set(result.current.stops.map((s) => s.id)).size).toBe(3);
  });
});

// Opt-in stop identity: `GradientStop.id` lets a controlled consumer tell the
// picker which stop is which, so reconciliation follows identity instead of
// position+index. This closes R3-1 above — the duplicate-position reorder that
// index pairing cannot describe.
describe("controlled stop identity via GradientStop.id", () => {
  const warm = { l: 0.6, c: 0.2, h: 30, alpha: 1 };
  const cool = { l: 0.5, c: 0.2, h: 260, alpha: 1 };
  const gray = { l: 0.9, c: 0, h: 0, alpha: 1 };

  const withIds = (
    stops: Array<{ id: string; position: number; color: typeof warm }>,
  ): Gradient => ({ ...DEFAULT_LINEAR, stops }) as Gradient;

  it("adopts consumer ids instead of generating its own", () => {
    const { result } = renderHook(() =>
      useGradientPicker({
        value: withIds([
          { id: "a", position: 0, color: warm },
          { id: "b", position: 1, color: cool },
        ]),
      }),
    );
    expect(result.current.stops.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("follows the right stop through a duplicate-position reorder", () => {
    const first = withIds([
      { id: "top", position: 0, color: gray },
      { id: "warm", position: 0.5, color: warm },
      { id: "cool", position: 0.5, color: cool },
    ]);
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) => useGradientPicker({ value }),
      { initialProps: { value: first } },
    );

    // Swap the two coincident stops in the consumer's array.
    rerender({
      value: withIds([
        { id: "top", position: 0, color: gray },
        { id: "cool", position: 0.5, color: cool },
        { id: "warm", position: 0.5, color: warm },
      ]),
    });

    // Each id still carries its own color — the defect R3-1 documents for the
    // id-less path, where the colors swap between ids instead.
    const byId = Object.fromEntries(
      result.current.stops.map((s) => [s.id, Math.round(s.color.h)]),
    );
    expect(byId.warm).toBeCloseTo(30, 0);
    expect(byId.cool).toBeCloseTo(260, 0);
  });

  it("keeps selection and per-stop format attached to the same stop across a reorder", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) => useGradientPicker({ value }),
      {
        initialProps: {
          value: withIds([
            { id: "warm", position: 0.5, color: warm },
            { id: "cool", position: 0.5, color: cool },
          ]),
        },
      },
    );
    act(() => {
      result.current.selectStop("cool");
      result.current.setStopColorFormat("cool", "hsl");
    });

    rerender({
      value: withIds([
        { id: "cool", position: 0.5, color: cool },
        { id: "warm", position: 0.5, color: warm },
      ]),
    });

    expect(result.current.selectedStopId).toBe("cool");
    expect(result.current.selectedStop?.color.h).toBeCloseTo(260, 0);
    expect(result.current.getStopColorFormat("cool")).toBe("hsl");
  });

  it("falls back to a generated id when consumer ids collide", () => {
    const { result } = renderHook(() =>
      useGradientPicker({
        value: withIds([
          { id: "dup", position: 0, color: warm },
          { id: "dup", position: 1, color: cool },
        ]),
      }),
    );
    const ids = result.current.stops.map((s) => s.id);
    expect(new Set(ids).size).toBe(2);
    expect(ids[0]).toBe("dup");
  });

  it("re-keys when the incoming id set is genuinely different", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) => useGradientPicker({ value }),
      {
        initialProps: {
          value: withIds([
            { id: "a", position: 0, color: warm },
            { id: "b", position: 1, color: cool },
          ]),
        },
      },
    );
    rerender({
      value: withIds([
        { id: "x", position: 0, color: warm },
        { id: "y", position: 1, color: cool },
      ]),
    });
    expect(result.current.stops.map((s) => s.id)).toEqual(["x", "y"]);
  });

  it("leaves id-less gradients on the existing position+index path", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) => useGradientPicker({ value }),
      { initialProps: { value: DEFAULT_LINEAR } },
    );
    const before = result.current.stops.map((s) => s.id);
    const edited: LinearGradient = { ...DEFAULT_LINEAR, interp: "oklab" };
    rerender({ value: edited });
    expect(result.current.stops.map((s) => s.id)).toEqual(before);
  });
});

// The round-trip that makes ids actually useful: the picker echoes ids back
// through onValueChange, so the ordinary `onValueChange={g => setG(g)}` pattern
// keeps identity instead of losing the tags on the first update and silently
// falling back to position matching.
describe("stop ids round-trip through onValueChange", () => {
  const warm = { l: 0.6, c: 0.2, h: 30, alpha: 1 };
  const cool = { l: 0.5, c: 0.2, h: 260, alpha: 1 };

  const tagged: Gradient = {
    ...DEFAULT_LINEAR,
    stops: [
      { id: "warm", position: 0, color: warm },
      { id: "cool", position: 1, color: cool },
    ],
  } as Gradient;

  it("emits ids when the caller opted in", () => {
    const seen: Gradient[] = [];
    const { result } = renderHook(() =>
      useGradientPicker({ value: tagged, onValueChange: (g) => seen.push(g) }),
    );
    act(() => {
      result.current.setStopColor("warm", { ...warm, h: 90 });
    });
    expect(seen).toHaveLength(1);
    expect(seen[0].stops.map((s) => s.id)).toEqual(["warm", "cool"]);
  });

  it("omits ids entirely when the caller never opted in", () => {
    const seen: Gradient[] = [];
    const { result } = renderHook(() =>
      useGradientPicker({
        defaultValue: DEFAULT_LINEAR,
        onValueChange: (g) => seen.push(g),
      }),
    );
    act(() => {
      result.current.setStopColor(result.current.stops[0].id, {
        ...warm,
        h: 90,
      });
    });
    expect(seen).toHaveLength(1);
    for (const s of seen[0].stops) {
      expect(s).not.toHaveProperty("id");
    }
  });

  it("tags stops added inside the picker so the set never goes half-tagged", () => {
    const seen: Gradient[] = [];
    const { result } = renderHook(() =>
      useGradientPicker({ value: tagged, onValueChange: (g) => seen.push(g) }),
    );
    act(() => {
      result.current.addStop(0.5, { l: 0.7, c: 0.1, h: 150, alpha: 1 });
    });
    const emitted = seen.at(-1)!;
    expect(emitted.stops).toHaveLength(3);
    for (const s of emitted.stops) expect(typeof s.id).toBe("string");
    expect(new Set(emitted.stops.map((s) => s.id)).size).toBe(3);
  });

  it("survives a full store-what-was-emitted cycle", () => {
    // The pattern the echo exists for: whatever the picker emits becomes the
    // next `value`. Identity must hold across repeated cycles.
    let current: Gradient = tagged;
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) =>
        useGradientPicker({
          value,
          onValueChange: (g) => {
            current = g;
          },
        }),
      { initialProps: { value: current } },
    );

    for (const hue of [90, 200, 310]) {
      act(() => {
        result.current.setStopColor("warm", { ...warm, h: hue });
      });
      rerender({ value: current });
      expect(result.current.stops.map((s) => s.id)).toEqual(["warm", "cool"]);
      expect(
        result.current.stops.find((s) => s.id === "warm")!.color.h,
      ).toBeCloseTo(hue, 0);
    }
  });

  it("keeps identity through a reorder after a store-what-was-emitted cycle", () => {
    let current: Gradient = {
      ...DEFAULT_LINEAR,
      stops: [
        { id: "warm", position: 0.5, color: warm },
        { id: "cool", position: 0.5, color: cool },
      ],
    } as Gradient;
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) =>
        useGradientPicker({
          value,
          onValueChange: (g) => {
            current = g;
          },
        }),
      { initialProps: { value: current } },
    );
    act(() => {
      result.current.selectStop("cool");
    });
    act(() => {
      result.current.setStopColor("cool", { ...cool, h: 300 });
    });
    rerender({ value: current });

    // Now reorder the stored (id-bearing) stops, as an external edit would.
    rerender({
      value: { ...current, stops: [...current.stops].reverse() } as Gradient,
    });
    expect(result.current.selectedStopId).toBe("cool");
    expect(
      result.current.stops.find((s) => s.id === "cool")!.color.h,
    ).toBeCloseTo(300, 0);
  });
});

describe("controlled sync edge cases", () => {
  it("re-syncs when the parent restores a previously emitted object (undo/redo)", () => {
    let emitted: Gradient | null = null;
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) =>
        useGradientPicker({ value, onValueChange: (g) => (emitted = g) }),
      { initialProps: { value: DEFAULT_LINEAR as Gradient } },
    );
    act(() => result.current.setAngle(45));
    const e1 = emitted!;
    rerender({ value: e1 }); // echo
    rerender({ value: DEFAULT_LINEAR }); // undo
    expect((result.current.gradient as LinearGradient).angle).toBe(
      DEFAULT_LINEAR.angle,
    );
    rerender({ value: e1 }); // redo with the same retained object
    expect((result.current.gradient as LinearGradient).angle).toBe(45);
  });

  it("keeps a selection when an external update moves stop positions", () => {
    const base: LinearGradient = { ...DEFAULT_LINEAR };
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) => useGradientPicker({ value }),
      { initialProps: { value: base as Gradient } },
    );
    act(() => result.current.selectStop(result.current.stops[1].id));
    const moved: LinearGradient = {
      ...base,
      stops: [base.stops[0], { ...base.stops[1], position: 0.9 }],
    };
    rerender({ value: moved });
    expect(result.current.selectedStop).not.toBeNull();
    expect(result.current.selectedStop?.position).toBeCloseTo(0.9);
  });
});

// Generated ids come from a module counter (`s1`, `s2`, …). An id-tracked
// consumer persists those ids; after a reload the counter restarts, so the
// picker could mint an id the gradient already holds and two stops would
// share it — setStopColor / removeStop would then hit both.
describe("generated stop ids never collide", () => {
  const color = { l: 0.5, c: 0.1, h: 120, alpha: 1 };

  /**
   * The next 500 ids the counter will produce. It is shared by the whole file,
   * so a fixed range could already be behind it and never collide.
   */
  const upcomingIds = (): string[] => {
    const { result } = renderHook(() =>
      useGradientPicker({
        defaultValue: { ...DEFAULT_LINEAR, stops: [{ color, position: 0 }] },
      }),
    );
    const match = /^s(\d+)$/.exec(result.current.stops[0].id);
    if (!match) throw new Error("generated ids no longer look like `s<n>`");
    const latest = Number(match[1]);
    return Array.from({ length: 500 }, (_, i) => `s${latest + i + 1}`);
  };

  it("addStop skips ids already held by the gradient", () => {
    const persisted = upcomingIds();
    const { result } = renderHook(() =>
      useGradientPicker({
        defaultValue: {
          ...DEFAULT_LINEAR,
          stops: persisted.map((id, i) => ({
            id,
            color,
            position: i / (persisted.length - 1),
          })),
        },
      }),
    );
    let added = "";
    act(() => {
      added = result.current.addStop(0.5, color);
    });
    const ids = result.current.stops.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(persisted).not.toContain(added);
  });

  it("attachIds does not mint an id a later consumer stop already uses", () => {
    const persisted = upcomingIds();
    // First stop is untagged and gets a generated id; the rest carry
    // consumer ids covering the counter's next values.
    const { result } = renderHook(() =>
      useGradientPicker({
        defaultValue: {
          ...DEFAULT_LINEAR,
          stops: [
            { color, position: 0 },
            ...persisted.map((id, i) => ({
              id,
              color,
              position: (i + 1) / persisted.length,
            })),
          ],
        },
      }),
    );
    const ids = result.current.stops.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    // The generated id must dodge the consumer's ids, not the other way
    // round: every consumer stop keeps its own id. (Checking set membership
    // alone is not enough — a displaced id is re-minted as the *next*
    // counter value, so the set of ids can survive while each sits on the
    // wrong stop.)
    expect(ids.slice(1)).toEqual(persisted);
  });
});

// A controlled parent owns the gradient. When it ignores `onValueChange` it
// keeps passing the *same* object, so a sync keyed only on the `value`
// reference never fires and the picker would keep showing the rejected edit.
describe("controlled parent rejects or rewrites a change", () => {
  const color = { l: 0.5, c: 0.2, h: 260, alpha: 1 };

  const setup = (initial: Gradient = DEFAULT_LINEAR) => {
    const emitted: Gradient[] = [];
    const hook = renderHook(
      ({ value }: { value: Gradient }) =>
        useGradientPicker({ value, onValueChange: (g) => emitted.push(g) }),
      { initialProps: { value: initial } },
    );
    return { ...hook, emitted };
  };

  it("reverts setStopColor and moveStop, keeping ids and selection", () => {
    const { result, emitted } = setup();
    const ids = result.current.stops.map((s) => s.id);
    act(() => result.current.selectStop(ids[1]));

    act(() => result.current.setStopColor(ids[0], color));
    expect(emitted).toHaveLength(1);
    expect(result.current.gradient).toEqual(DEFAULT_LINEAR);

    act(() => result.current.moveStop(ids[0], 0.4));
    expect(emitted).toHaveLength(2);
    expect(result.current.gradient).toEqual(DEFAULT_LINEAR);
    expect(result.current.stops.map((s) => s.id)).toEqual(ids);
    expect(result.current.selectedStopId).toBe(ids[1]);
  });

  it("builds the next edit on the accepted value, not the rejected one", () => {
    const { result, emitted } = setup();
    const [first, second] = result.current.stops.map((s) => s.id);
    act(() => result.current.setStopColor(first, color));
    act(() => result.current.moveStop(second, 0.8));
    expect(emitted[1].stops[0].color).toEqual(DEFAULT_LINEAR.stops[0].color);
    expect(emitted[1].stops[1].position).toBe(0.8);
  });

  it("still chains setters called in one event", () => {
    const { result, emitted } = setup();
    const [first, second] = result.current.stops.map((s) => s.id);
    act(() => {
      result.current.setStopColor(first, color);
      result.current.moveStop(second, 0.8);
    });
    expect(emitted[1].stops[0].color).toEqual(color);
    expect(emitted[1].stops[1].position).toBe(0.8);
    expect(result.current.gradient).toEqual(DEFAULT_LINEAR);
  });

  it("restores the selection when addStop or removeStop is rejected", () => {
    const { result } = setup();
    const ids = result.current.stops.map((s) => s.id);
    act(() => {
      // The StopList "+" button pattern.
      const id = result.current.addStop(0.5, color);
      result.current.selectStop(id);
    });
    expect(result.current.stops.map((s) => s.id)).toEqual(ids);
    expect(result.current.selectedStopId).toBe(ids[0]);

    act(() => result.current.removeStop(ids[0]));
    expect(result.current.stops.map((s) => s.id)).toEqual(ids);
    expect(result.current.selectedStopId).toBe(ids[0]);
  });

  it("does not adopt the id tracking of a rejected setGradient", () => {
    const { result, emitted } = setup();
    act(() =>
      result.current.setGradient({
        ...DEFAULT_LINEAR,
        stops: DEFAULT_LINEAR.stops.map((s, i) => ({ ...s, id: `t${i}` })),
      }),
    );
    act(() => result.current.setAngle(10));
    expect(emitted[1].stops[0]).not.toHaveProperty("id");
  });

  it("treats a late echo as an external update, not as acceptance", () => {
    const { result, rerender, emitted } = setup();
    act(() => {
      result.current.addStop(0.5, color);
    });
    // Rejected: a render passed and `value` is unchanged.
    expect(result.current.stops).toHaveLength(2);
    rerender({ value: emitted[0] });
    // The value still applies, but it doesn't bring the edit's selection.
    expect(result.current.stops).toHaveLength(3);
    expect(result.current.selectedStop).toBe(result.current.stops[0]);
  });

  it("keeps the new stop's id and selection when the parent rewrites the change", () => {
    const { result } = renderHook(() => {
      const [value, setValue] = useState<Gradient>(DEFAULT_LINEAR);
      return useGradientPicker({
        value,
        onValueChange: (g) => setValue({ ...g, interp: "oklab" }),
      });
    });
    let id = "";
    act(() => {
      id = result.current.addStop(0.5, color);
    });
    expect(result.current.gradient.interp).toBe("oklab");
    expect(result.current.stops[1].id).toBe(id);
    expect(result.current.selectedStopId).toBe(id);
  });

  // Same positions (and ids, if any) as the accepted stops: only the content
  // tells the parent's copy of its old value from the replacement.
  describe("a replacement that only recolors the stops", () => {
    const tagged: Gradient = {
      ...DEFAULT_LINEAR,
      stops: DEFAULT_LINEAR.stops.map((s, i) => ({ ...s, id: `t${i}` })),
    };
    const replace = (initial: Gradient, accepts: boolean) => {
      const { result } = renderHook(() => {
        const [value, setValue] = useState<Gradient>(initial);
        return useGradientPicker({
          value,
          onValueChange: (g) => setValue(structuredClone(accepts ? g : value)),
        });
      });
      const ids = result.current.stops.map((s) => s.id);
      act(() => result.current.selectStop(ids[1]));
      act(() =>
        result.current.setGradient({
          ...initial,
          stops: initial.stops.map((s) => ({ ...s, color })),
        }),
      );
      return { picker: result.current, ids };
    };

    for (const [name, initial] of [
      ["without ids", DEFAULT_LINEAR],
      ["with ids", tagged],
    ] as const) {
      it(`keeps ids and selection when a copy refuses it (stops ${name})`, () => {
        const { picker, ids } = replace(initial, false);
        expect(picker.gradient).toEqual(initial);
        expect(picker.stops.map((s) => s.id)).toEqual(ids);
        expect(picker.selectedStopId).toBe(ids[1]);
      });

      it(`selects its first stop when a copy accepts it (stops ${name})`, () => {
        const { picker } = replace(initial, true);
        expect(picker.stops.map((s) => s.color)).toEqual([color, color]);
        expect(picker.selectedStopId).toBe(picker.stops[0].id);
      });
    }
  });

  // Apart from the ids, the replacement is the accepted gradient itself.
  describe("a replacement that only tags the stops", () => {
    const retag = (g: Gradient, ids: (string | undefined)[]): Gradient => ({
      ...g,
      stops: DEFAULT_LINEAR.stops.map((s, i) =>
        ids[i] ? { ...s, id: ids[i] } : s,
      ),
    });
    for (const [name, initialIds] of [
      ["untagged", []],
      ["partly tagged", ["a"]],
    ] as const) {
      it(`keeps ids and selection when a copy refuses it (stops ${name})`, () => {
        const initial = retag(DEFAULT_LINEAR, [...initialIds]);
        const { result } = renderHook(() => {
          const [value, setValue] = useState<Gradient>(initial);
          return useGradientPicker({
            value,
            onValueChange: () => setValue(structuredClone(initial)),
          });
        });
        const ids = result.current.stops.map((s) => s.id);
        act(() => result.current.selectStop(ids[1]));
        act(() => {
          result.current.setGradient(retag(DEFAULT_LINEAR, ["t0", "t1"]));
          result.current.addStop(0.5, color);
        });
        expect(result.current.stops.map((s) => s.id)).toEqual(ids);
        expect(result.current.selectedStopId).toBe(ids[1]);
      });
    }
  });

  it("keeps ids when an external update follows a rejected change", () => {
    const { result, rerender } = setup();
    const ids = result.current.stops.map((s) => s.id);
    act(() => {
      result.current.addStop(0.5, color);
    });
    rerender({ value: { ...DEFAULT_LINEAR, angle: 10 } });
    expect(result.current.stops.map((s) => s.id)).toEqual(ids);
    expect(result.current.selectedStopId).toBe(ids[0]);
  });
});

// A rejected change must leave nothing behind. The pending snapshot used to
// live until the next `value`, so an unrelated external update could match it
// and adopt the identity of an edit the parent had refused.
describe("a rejected change is dead once a render passes", () => {
  it("does not swap stop identity on a later unrelated update", () => {
    const { result, rerender } = renderHook(
      ({ value }: { value: Gradient }) => useGradientPicker({ value }),
      { initialProps: { value: DEFAULT_LINEAR as Gradient } },
    );
    const ids = result.current.stops.map((s) => s.id);
    act(() => result.current.setStopColorFormat(ids[0], "hsl"));

    // Mirrored two-stop positions are again [0, 1], so the rejected state
    // matches the next value just as well as the accepted one does.
    act(() => result.current.reverseStops());
    rerender({ value: { ...DEFAULT_LINEAR, angle: 10 } });

    expect(result.current.stops.map((s) => s.id)).toEqual(ids);
    expect(result.current.selectedStop?.color).toEqual(
      DEFAULT_LINEAR.stops[0].color,
    );
    expect(result.current.getStopColorFormat(result.current.stops[0].id)).toBe(
      "hsl",
    );
  });

  it("follows the change when the parent stores a copy", () => {
    const { result } = renderHook(() => {
      const [value, setValue] = useState<Gradient>(DEFAULT_LINEAR);
      return useGradientPicker({
        value,
        onValueChange: (g) => setValue({ ...g }),
      });
    });
    const ids = result.current.stops.map((s) => s.id);
    act(() => result.current.setStopColorFormat(ids[0], "hsl"));
    act(() => result.current.reverseStops());
    // The white stop moved to the end and took its id along.
    expect(result.current.stops.map((s) => s.id)).toEqual([...ids].reverse());
    expect(result.current.selectedStop?.color).toEqual(
      DEFAULT_LINEAR.stops[0].color,
    );
    expect(result.current.getStopColorFormat(result.current.stops[1].id)).toBe(
      "hsl",
    );
  });

  // Accepted cost of the case above: a value set in response to a change is
  // read as a rewrite of it, because untagged stops can't show otherwise.
  it("reads another value set in the same update as a rewrite of the change", () => {
    const { result } = renderHook(() => {
      const [value, setValue] = useState<Gradient>(DEFAULT_LINEAR);
      return useGradientPicker({
        value,
        // Refuses the reversal but changes the angle in the same update.
        onValueChange: () => setValue({ ...DEFAULT_LINEAR, angle: 10 }),
      });
    });
    const ids = result.current.stops.map((s) => s.id);
    act(() => result.current.reverseStops());
    // The value itself always wins; only the ids follow the refused edit.
    expect(result.current.gradient).toEqual({ ...DEFAULT_LINEAR, angle: 10 });
    expect(result.current.stops.map((s) => s.id)).toEqual([...ids].reverse());
  });

  it("follows the change when the parent echoes it", () => {
    const { result } = renderHook(() => {
      const [value, setValue] = useState<Gradient>(DEFAULT_LINEAR);
      return useGradientPicker({ value, onValueChange: setValue });
    });
    const ids = result.current.stops.map((s) => s.id);
    act(() => result.current.reverseStops());
    expect(result.current.stops.map((s) => s.id)).toEqual([...ids].reverse());
    expect(result.current.selectedStopId).toBe(ids[0]);
  });
});

// removeStop picks the next selection itself. A selectStop for the removed id
// in the same event (a row's click handler running after its delete button)
// used to overwrite that choice with an id the new stop set doesn't have.
describe("selecting a stop in the event that removes it", () => {
  const removeThenSelect = (picker: ReturnType<typeof useGradientPicker>) => {
    const id = picker.stops[0].id;
    picker.removeStop(id);
    picker.selectStop(id);
  };

  it("keeps the neighbor selected when a controlled parent accepts", () => {
    const { result } = renderHook(() => {
      const [value, setValue] = useState<Gradient>(DEFAULT_LINEAR);
      return useGradientPicker({ value, onValueChange: setValue });
    });
    act(() => removeThenSelect(result.current));
    expect(result.current.stops).toHaveLength(1);
    expect(result.current.selectedStop).toBe(result.current.stops[0]);
  });

  it("keeps the neighbor selected when uncontrolled", () => {
    const { result } = renderHook(() => useGradientPicker());
    act(() => removeThenSelect(result.current));
    expect(result.current.selectedStop).toBe(result.current.stops[0]);
  });

  it("selects the stop when a controlled parent rejects the removal", () => {
    const { result } = renderHook(() =>
      useGradientPicker({ value: DEFAULT_LINEAR }),
    );
    const id = result.current.stops[1].id;
    act(() => {
      result.current.removeStop(id);
      result.current.selectStop(id);
    });
    expect(result.current.stops).toHaveLength(2);
    expect(result.current.selectedStopId).toBe(id);
  });
});

// The per-shape radius stashes were refs written while computing an edit, so a
// rejected edit still wiped or overwrote them.
describe("rejected changes leave the radius stashes alone", () => {
  const circle: RadialGradient = {
    ...DEFAULT_RADIAL,
    shape: "circle",
    radiusPx: 75,
  };

  /** Controlled parent that can be told to refuse, or to store a copy. */
  const setup = (initial: Gradient, answer = (g: Gradient) => g) => {
    const parent = { accepts: true };
    const hook = renderHook(() => {
      const [value, setValue] = useState<Gradient>(initial);
      return useGradientPicker({
        value,
        onValueChange: (g) => {
          if (parent.accepts) setValue(answer(g));
        },
      });
    });
    const reject = (edit: () => void) => {
      parent.accepts = false;
      act(edit);
      parent.accepts = true;
    };
    return { ...hook, reject };
  };

  const rejectedEdits: Array<
    [string, (picker: ReturnType<typeof useGradientPicker>) => void]
  > = [
    ["setType", (p) => p.setType("linear")],
    ["setGradient", (p) => p.setGradient(DEFAULT_LINEAR)],
    ["setRadialSize", (p) => p.setRadialSize("closest-side")],
  ];
  for (const [name, edit] of rejectedEdits) {
    it(`keeps the circle radius after a rejected ${name}`, () => {
      const { result, reject } = setup(circle);
      act(() => result.current.setRadialShape("ellipse"));
      reject(() => edit(result.current));
      act(() => result.current.setRadialShape("circle"));
      expect(result.current.gradient).toMatchObject({
        shape: "circle",
        radiusPx: 75,
      });
    });
  }

  it("does not restore a radius that only a rejected edit had", () => {
    const { result, reject } = setup({ ...DEFAULT_RADIAL, shape: "ellipse" });
    reject(() => {
      result.current.setRadiusPx(40);
      result.current.setRadialShape("ellipse");
    });
    act(() => result.current.setRadialShape("circle"));
    expect(result.current.gradient).not.toHaveProperty("radiusPx");
  });

  it("keeps the stash when the parent stores a copy of the change", () => {
    const { result } = setup(circle, (g) => ({ ...g }));
    act(() => result.current.setRadialShape("ellipse"));
    act(() => result.current.setRadialShape("circle"));
    expect(result.current.gradient).toMatchObject({ radiusPx: 75 });
  });

  it("drops the stash when an accepted copy picks a size keyword", () => {
    const { result } = setup(circle, (g) => ({ ...g }));
    act(() => result.current.setRadialShape("ellipse"));
    act(() => result.current.setRadialSize("closest-side"));
    act(() => result.current.setRadialShape("circle"));
    expect(result.current.gradient).not.toHaveProperty("radiusPx");
  });

  // Stop identity can't tell these apart: the stops match the refused change
  // as well as the accepted gradient. The radial config can.
  for (const [name, edit] of rejectedEdits) {
    it(`keeps the circle radius when a copy of the old value refuses ${name}`, () => {
      const parent = { accepts: true };
      const { result } = renderHook(() => {
        const [value, setValue] = useState<Gradient>(circle);
        return useGradientPicker({
          value,
          onValueChange: (g) => setValue({ ...(parent.accepts ? g : value) }),
        });
      });
      act(() => result.current.setRadialShape("ellipse"));
      parent.accepts = false;
      act(() => edit(result.current));
      expect(result.current.gradient).toMatchObject({
        shape: "ellipse",
        size: circle.size,
      });
      parent.accepts = true;
      act(() => result.current.setRadialShape("circle"));
      expect(result.current.gradient).toMatchObject({ radiusPx: 75 });
    });
  }

  // The replacement has the accepted gradient's radial config but no stash, so
  // only the stops tell which of the two the parent's copy describes.
  const replacedStops: Record<string, (s: GradientStop) => GradientStop> = {
    positions: (s) => ({ ...s, position: s.position / 2 }),
    colors: (s) => ({ ...s, color: { ...s.color, l: s.color.l / 2 } }),
  };
  for (const [name, change] of Object.entries(replacedStops)) {
    it(`keeps the circle radius when a copy refuses a replacement with other stop ${name}`, () => {
      const parent = { accepts: true };
      const { result } = renderHook(() => {
        const [value, setValue] = useState<Gradient>(circle);
        return useGradientPicker({
          value,
          onValueChange: (g) =>
            setValue(parent.accepts ? g : structuredClone(value)),
        });
      });
      act(() => result.current.setRadialShape("ellipse"));
      const ellipse = result.current.gradient;
      parent.accepts = false;
      act(() => {
        result.current.setGradient({
          ...ellipse,
          stops: ellipse.stops.map(change),
        });
        result.current.setRadialSize("closest-side");
      });
      expect(result.current.gradient).toEqual(ellipse);
      parent.accepts = true;
      act(() => result.current.setRadialShape("circle"));
      expect(result.current.gradient).toMatchObject({ radiusPx: 75 });
    });
  }

  it("drops the stash when a copy accepts a replacement with other stops", () => {
    const { result } = setup(circle, (g) => structuredClone(g));
    act(() => result.current.setRadialShape("ellipse"));
    const ellipse = result.current.gradient;
    act(() =>
      result.current.setGradient({
        ...ellipse,
        stops: ellipse.stops.map(replacedStops.positions),
      }),
    );
    act(() => result.current.setRadialShape("circle"));
    expect(result.current.gradient).not.toHaveProperty("radiusPx");
  });

  it("keeps the circle radius when the parent takes the shape but not a new stop", () => {
    const { result } = setup(circle, (g) => ({ ...g, stops: circle.stops }));
    act(() => {
      result.current.addStop(0.5);
      result.current.setRadialShape("ellipse");
    });
    expect(result.current.stops).toHaveLength(circle.stops.length);
    act(() => result.current.setRadialShape("circle"));
    expect(result.current.gradient).toMatchObject({ radiusPx: 75 });
  });

  it("keeps the circle radius when the parent rounds the radii that replaced it", () => {
    const { result } = setup(circle, (g) =>
      g.type === "radial" && g.radii ? { ...g, radii: { x: 0.3, y: 0.3 } } : g,
    );
    act(() => result.current.setRadii({ x: 0.31, y: 0.29 }));
    act(() => result.current.setRadialShape("circle"));
    expect(result.current.gradient).toMatchObject({ radiusPx: 75 });
  });

  it("keeps the circle radius when the parent snaps stop positions", () => {
    const { result } = setup(circle, (g) => ({
      ...g,
      stops: g.stops.map((s) => ({
        ...s,
        position: Math.round(s.position * 10) / 10,
      })),
    }));
    act(() => result.current.setRadialShape("ellipse"));
    act(() => result.current.moveStop(result.current.stops[0].id, 0.113));
    expect(result.current.stops[0].position).toBe(0.1);
    act(() => result.current.setRadialShape("circle"));
    expect(result.current.gradient).toMatchObject({ radiusPx: 75 });
  });

  it("drops the stash when an external update brings different stops", () => {
    let load: (g: Gradient) => void = () => {};
    const { result } = renderHook(() => {
      const [value, setValue] = useState<Gradient>(circle);
      load = setValue;
      return useGradientPicker({ value, onValueChange: setValue });
    });
    act(() => result.current.setRadialShape("ellipse"));
    act(() =>
      load({
        ...DEFAULT_RADIAL,
        shape: "ellipse",
        stops: [...circle.stops, { ...circle.stops[1], position: 0.4 }],
      }),
    );
    act(() => result.current.setRadialShape("circle"));
    expect(result.current.gradient).not.toHaveProperty("radiusPx");
  });
});

// One event can emit several changes, and the parent can stop accepting partway.
// The stashes used to come from the last change even when it was refused.
describe("a parent that accepts only an event's first change", () => {
  const circle: RadialGradient = {
    ...DEFAULT_RADIAL,
    shape: "circle",
    radiusPx: 75,
  };

  /** Stores `answer(first)` and ignores the event's later changes. */
  const setup = (
    answer: (g: Gradient) => Gradient,
    initial: Gradient = circle,
  ) => {
    const parent = { left: 1 };
    const hook = renderHook(() => {
      const [value, setValue] = useState<Gradient>(initial);
      return useGradientPicker({
        value,
        onValueChange: (g) => {
          if (parent.left-- > 0) setValue(answer(g));
        },
      });
    });
    const backToCircle = () => {
      parent.left = 1;
      act(() => hook.result.current.setRadialShape("circle"));
      return hook.result.current.gradient;
    };
    return { ...hook, backToCircle };
  };

  const answers: Record<string, (g: Gradient) => Gradient> = {
    "the change": (g) => g,
    "a copy": (g) => ({ ...g }),
    "a copy with other stops": (g) => ({
      ...g,
      stops: g.stops.map((s) => ({ ...s, position: s.position / 2 })),
    }),
  };
  for (const [name, answer] of Object.entries(answers)) {
    it(`keeps the circle radius when a size keyword is refused (stores ${name})`, () => {
      const { result, backToCircle } = setup(answer);
      act(() => {
        result.current.setRadialShape("ellipse");
        result.current.setRadialSize("closest-side");
      });
      expect(result.current.gradient).toMatchObject({
        shape: "ellipse",
        size: circle.size,
      });
      expect(backToCircle()).toMatchObject({ radiusPx: 75 });
    });
  }

  it("tells an accepted change from a refused one with the same config", () => {
    const { result, backToCircle } = setup((g) => g);
    act(() => {
      result.current.setRadialShape("ellipse");
      // Same size as before, so only the dropped stash sets it apart.
      result.current.setRadialSize(circle.size);
    });
    expect(backToCircle()).toMatchObject({ radiusPx: 75 });
  });

  it("keeps the circle radius when the accepted radii are rounded", () => {
    const { result, backToCircle } = setup((g) => ({
      ...(g as RadialGradient),
      radii: { x: 0.3, y: 0.3 },
    }));
    act(() => {
      result.current.setRadii({ x: 0.31, y: 0.29 });
      result.current.setRadiusPx(40);
      result.current.addStop(0.5);
    });
    expect(result.current.gradient).toMatchObject({ radii: { x: 0.3, y: 0.3 } });
    expect(backToCircle()).toMatchObject({ radiusPx: 75 });
  });

  // The rewrite rules out a match by content, so only the stops can tell which
  // of the changes was accepted.
  const tagged: Gradient = {
    ...DEFAULT_LINEAR,
    stops: DEFAULT_LINEAR.stops.map((s, i) => ({ ...s, id: `t${i}` })),
  };
  const rewrites: Record<string, (g: Gradient) => Gradient> = {
    angle: (g) => ({ ...g, angle: 10 }) as Gradient,
    "stop positions": (g) => ({
      ...g,
      stops: g.stops.map((s) => ({ ...s, position: s.position / 2 })),
    }),
  };
  for (const [name, initial] of [
    ["without ids", DEFAULT_LINEAR],
    ["with ids", tagged],
  ] as const) {
    for (const [field, rewrite] of Object.entries(rewrites)) {
      it(`selects the accepted stop when the parent rewrites the ${field} (stops ${name})`, () => {
        const { result } = setup(rewrite, initial);
        const [first, last] = result.current.stops.map((s) => s.id);
        let id = "";
        act(() => {
          id = result.current.addStop(0.3);
          result.current.addStop(0.5);
        });
        expect(result.current.stops).toHaveLength(3);
        expect(result.current.selectedStop).toBe(result.current.stops[1]);
        // Moved stops without ids can't be told from new ones.
        if (field === "angle" || initial === tagged) {
          expect(result.current.stops.map((s) => s.id)).toEqual([first, id, last]);
        }
      });
    }
  }

  it("follows the accepted change's stops and selection", () => {
    const { result } = setup((g) => g);
    let id = "";
    act(() => {
      id = result.current.addStop(0.5);
      result.current.removeStop(id);
    });
    expect(result.current.stops[1].id).toBe(id);
    expect(result.current.selectedStopId).toBe(id);
  });
});

// The contract documented on `value`: store the emitted gradient synchronously.
describe("controlled contract", () => {
  const color = { l: 0.5, c: 0.2, h: 260, alpha: 1 };

  for (const reactStrictMode of [false, true]) {
    const mode = reactStrictMode ? "StrictMode" : "plain";

    it(`keeps every edit when the parent echoes synchronously (${mode})`, () => {
      const { result } = renderHook(
        () => {
          const [value, setValue] = useState<Gradient>(DEFAULT_LINEAR);
          return useGradientPicker({ value, onValueChange: setValue });
        },
        { reactStrictMode },
      );
      const [first, last] = result.current.stops.map((s) => s.id);

      let added = "";
      act(() => {
        // Chained in one event…
        added = result.current.addStop(0.5, color);
        result.current.moveStop(added, 0.3);
        result.current.setStopColor(first, color);
        result.current.setAngle(45);
      });
      // …then a drag: one edit per event.
      for (const position of [0.35, 0.4, 0.45]) {
        act(() => result.current.moveStop(added, position));
      }

      expect((result.current.gradient as LinearGradient).angle).toBe(45);
      expect(result.current.stops).toEqual([
        { id: first, position: 0, color },
        { id: added, position: 0.45, color },
        { id: last, ...DEFAULT_LINEAR.stops[1] },
      ]);
      expect(result.current.selectedStopId).toBe(added);
    });

    it(`builds each event on \`value\` when the parent lags (${mode})`, () => {
      const emitted: Gradient[] = [];
      const { result, rerender } = renderHook(
        ({ value }: { value: Gradient }) =>
          useGradientPicker({ value, onValueChange: (g) => emitted.push(g) }),
        {
          initialProps: { value: DEFAULT_LINEAR as Gradient },
          reactStrictMode,
        },
      );
      act(() => result.current.setAngle(45));
      act(() => result.current.setInterp("oklab"));
      // A debounced parent stores only the last emission, which was built on
      // the old `value`: the first edit is lost, as documented.
      rerender({ value: emitted[1] });
      expect(result.current.gradient).toEqual({
        ...DEFAULT_LINEAR,
        interp: "oklab",
      });
    });
  }
});

describe("setType carries the properties the types share", () => {
  const center = { x: 0.2, y: 0.8 };

  it("keeps `repeating` and `interp` across every type", () => {
    const { result } = renderHook(() =>
      useGradientPicker({
        defaultValue: { ...DEFAULT_LINEAR, repeating: true, interp: "oklab" },
      }),
    );
    for (const type of ["radial", "conic", "linear"] as const) {
      act(() => result.current.setType(type));
      expect(result.current.gradient, type).toMatchObject({
        type,
        repeating: true,
        interp: "oklab",
      });
    }
  });

  it("keeps `center` between radial and conic, both ways", () => {
    const { result } = renderHook(() =>
      useGradientPicker({ defaultValue: { ...DEFAULT_RADIAL, center } }),
    );
    act(() => result.current.setType("conic"));
    expect(result.current.gradient).toMatchObject({ type: "conic", center });
    act(() => result.current.setType("radial"));
    expect(result.current.gradient).toMatchObject({ type: "radial", center });
  });

  it("adds neither field to a gradient that doesn't have it", () => {
    const { result } = renderHook(() =>
      useGradientPicker({ defaultValue: { ...DEFAULT_RADIAL, center } }),
    );
    act(() => result.current.setType("linear"));
    expect(result.current.gradient).not.toHaveProperty("center");
    expect(result.current.gradient).not.toHaveProperty("repeating");
  });
});
