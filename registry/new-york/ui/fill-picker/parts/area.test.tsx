import { describe, it, expect, vi, afterEach } from "vitest";
import * as React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Root } from "./root";
import { Area, type AreaProps } from "./area";
import { useColorPickerContext } from "../context";
import { Root as GradientRoot } from "./gradient/root";
import { StopColor } from "./gradient/stop-color";
import { DEFAULT_LINEAR, type Gradient } from "../lib/gradient";
import { COLOR_FORMATS } from "../lib/constants";
import type { ColorFormat, OklchColor } from "../lib/types";

// A-1 (2026-07-12 audit): role="application" has no implicit value semantics,
// so keyboard adjustments were silent to screen readers. The area must expose
// a polite live region that re-announces the value text after a change.
describe("Area screen-reader announcements", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("announces the new value in a polite live region after a keyboard move", () => {
    vi.useFakeTimers();
    render(
      <Root defaultValue="oklch(0.7 0.18 120)">
        <Area />
      </Root>,
    );
    const area = screen.getByRole("application");
    const live = area.querySelector('[aria-live="polite"]');
    expect(live).not.toBeNull();

    act(() => {
      area.focus();
      fireEvent.keyDown(area, { key: "ArrowUp" });
    });
    act(() => {
      vi.runAllTimers();
    });
    expect(live!.textContent).toMatch(/Lightness \d+ percent/);
  });
});

// T-1 (2026-07-25 adversarial review): CLAUDE.md marks the hue re-pin after
// toGamut as "never drop this", but nothing exercised it through <Area>.
// lib/color.test.ts documents the drift and the re-pin strategy by
// reimplementing it inline against raw toGamut — it never touches this file.
//
// Note on what is and isn't reachable here: with a bounded gamut, `sampleAt`
// warps X to `findMaxChroma`, so every sample is in-gamut by construction and
// toGamut is a near-identity (measured chroma delta ~1e-15). The one thing it
// *does* change is the hue representation at the seam — it can hand back 360
// where the user picked 0. The re-pin is what keeps that from leaking into
// state, and that is what the first test below pins.
describe("Area hue pinning after gamut clamp", () => {
  function ColorProbe({ onColor }: { onColor: (h: number) => void }) {
    const { color } = useColorPickerContext();
    onColor(color.h);
    return null;
  }

  const renderProbed = (defaultValue: string) => {
    const hues: number[] = [];
    render(
      // defaultFormat="hex" makes the Area's default gamut sRGB, so every
      // pick runs through toGamut.
      <Root defaultValue={defaultValue} defaultFormat="hex">
        <Area />
        <ColorProbe onColor={(h) => hues.push(h)} />
      </Root>,
    );
    return { area: screen.getByRole("application"), hues };
  };

  it("keeps hue 0 as 0 instead of letting toGamut hand back 360", () => {
    // At l≈0.07 / h=0, toGamut returns the seam as 360. Without the re-pin
    // that representation flip lands in state: same color, but every hue
    // readout and slider position jumps to the opposite end.
    const { area, hues } = renderProbed("oklch(0.07 0.027 0)");
    act(() => {
      area.focus();
      fireEvent.keyDown(area, { key: "End" }); // chroma to the gamut surface
    });
    expect(hues.at(-1)).toBe(0);
    for (const h of hues) expect(h).toBeLessThan(180);
  });

  it("holds hue fixed across a long lightness-only keyboard drag", () => {
    const { area, hues } = renderProbed("oklch(0.65 0.4 30)");
    act(() => {
      area.focus();
      fireEvent.keyDown(area, { key: "End" });
    });
    const hueAtBoundary = hues.at(-1)!;
    act(() => {
      for (let i = 0; i < 20; i++) {
        fireEvent.keyDown(area, { key: "ArrowDown" });
        fireEvent.keyDown(area, { key: "ArrowUp" });
      }
    });
    // The user-visible property: lightness keys must never walk the hue.
    expect(hues.at(-1)!).toBeCloseTo(hueAtBoundary, 6);
  });
});

// A pick that doesn't change the color (e.g. at the white pole every X maps
// to the same color) left the "this change is ours" flag armed, so the next
// *external* color change was mistaken for the pick's echo and the bead kept
// rendering at the stale pick position.
describe("Area bead after a no-op pick", () => {
  function SetExternal() {
    const { setColor } = useColorPickerContext();
    return (
      <button
        type="button"
        onClick={() => setColor({ l: 0.5, c: 0, h: 0, alpha: 1 })}
      >
        external
      </button>
    );
  }

  it("clears the pick override on the next external change", () => {
    render(
      <Root defaultValue="oklch(1 0 0)">
        <Area />
        <SetExternal />
      </Root>,
    );
    const area = screen.getByRole("application");
    const bead = area.lastElementChild as HTMLElement;
    act(() => {
      area.focus();
      // At l=1 every X collapses to chroma 0 — the color stays white.
      fireEvent.keyDown(area, { key: "End" });
    });
    expect(bead.style.left).toBe("100%");
    fireEvent.click(screen.getByRole("button", { name: "external" }));
    // Gray (c=0) derives back to the left edge, half-way down.
    expect(bead.style.left).toBe("0%");
  });
});

// Codex round-2 (2026-10-02): a zero-size rect (collapsed/animating popover)
// turned pointer math into NaN, and NaN !== NaN made the render-time color
// sync loop until React threw "Too many re-renders".
describe("Area with a zero-size rect", () => {
  it("ignores pointer input instead of committing NaN", () => {
    const onValueChange = vi.fn();
    render(
      <Root defaultValue="oklch(0.7 0.18 120)" onValueChange={onValueChange}>
        <Area />
      </Root>,
    );
    const area = screen.getByRole("application");
    vi.spyOn(area, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0,
      toJSON: () => ({}),
    } as DOMRect);
    area.setPointerCapture = () => {};
    expect(() => fireEvent.pointerDown(area, { clientX: 5, clientY: 5, pointerId: 1 })).not.toThrow();
    expect(onValueChange).not.toHaveBeenCalled();
  });
});

// The pick override is a position on one particular (X, Y) → OKLCH plane.
// Switching format, mode or chromaMax swaps the plane under it without
// touching the color, so the bead used to stay put and the next arrow key
// committed a color read off the wrong spot.
describe("Area bead when the plane changes under a pick", () => {
  let current = { l: 0, c: 0, h: 0 };
  function Probe() {
    const { color, setFormat } = useColorPickerContext();
    React.useEffect(() => {
      current = color;
    }, [color]);
    return (
      <button type="button" onClick={() => setFormat("hex")}>
        to hex
      </button>
    );
  }
  const view = (props: AreaProps = {}) => (
    <Root defaultValue="oklch(0.6 0.05 150)" defaultFormat="oklch">
      <Area {...props} />
      <Probe />
    </Root>
  );
  const beadOf = (area: HTMLElement) => area.lastElementChild as HTMLElement;

  it("re-derives the bead on a format switch, so the next key doesn't jump", () => {
    render(view());
    const area = screen.getByRole("application");
    fireEvent.keyDown(area, { key: "ArrowRight" });
    const picked = { ...current };
    const before = parseFloat(beadOf(area).style.left);

    fireEvent.click(screen.getByRole("button", { name: "to hex" }));
    // The same chroma sits further right in the narrower sRGB plane.
    expect(parseFloat(beadOf(area).style.left)).toBeGreaterThan(before + 1);

    // A lightness key keeps X, so chroma may only drift with the surface.
    fireEvent.keyDown(area, { key: "ArrowDown" });
    expect(current.l).toBeCloseTo(picked.l - 0.01, 6);
    expect(Math.abs(current.c - picked.c)).toBeLessThan(0.003);
  });

  it.each<[string, AreaProps, AreaProps]>([
    ["gamut", { gamut: "rec2020" }, { gamut: "srgb" }],
    ["mode", { gamut: "srgb" }, { gamut: "srgb", mode: "oklch-hc" }],
    [
      "chromaMax",
      { gamut: "none", chromaMax: 0.4 },
      { gamut: "none", chromaMax: 0.2 },
    ],
  ])("re-derives the bead when %s changes", (_name, from, to) => {
    const { rerender } = render(view(from));
    const area = screen.getByRole("application");
    fireEvent.keyDown(area, { key: "ArrowRight" });
    const stale = beadOf(area).style.left;
    rerender(view(to));
    expect(beadOf(area).style.left).not.toBe(stale);
  });

  it("keeps the pick across a re-render that leaves the plane alone", () => {
    const white = (key: string) => (
      <Root defaultValue="oklch(1 0 0)">
        <Area data-tick={key} />
      </Root>
    );
    const { rerender } = render(white("a"));
    const area = screen.getByRole("application");
    fireEvent.keyDown(area, { key: "End" });
    rerender(white("b"));
    expect(beadOf(area).style.left).toBe("100%");
  });
});

// The pick override was dropped only when the color changed, and a rejection
// leaves it as it was: the bead walked off the parent's color one arrow press
// at a time, and each press built on the rejected position.
describe("Area with a controlled parent", () => {
  const MID: OklchColor = { l: 0.6, c: 0.05, h: 150, alpha: 1 };
  const beadLeft = () =>
    (screen.getByRole("application").lastElementChild as HTMLElement).style.left;
  const press = (key: string) =>
    fireEvent.keyDown(screen.getByRole("application"), { key });

  it("keeps the bead on a stop color whose edits are rejected", () => {
    const gradient: Gradient = {
      ...DEFAULT_LINEAR,
      stops: [
        { color: MID, position: 0 },
        { color: { l: 0, c: 0, h: 0, alpha: 1 }, position: 1 },
      ],
    };
    const onValueChange = vi.fn<(g: Gradient) => void>();
    render(
      <GradientRoot value={gradient} onValueChange={onValueChange}>
        <StopColor>
          <Area />
        </StopColor>
      </GradientRoot>,
    );
    const before = beadLeft();
    press("ArrowRight");
    expect(beadLeft()).toBe(before);
    press("ArrowRight");
    expect(beadLeft()).toBe(before);
    // Both presses start from the parent's color, so they propose the same one.
    const proposed = onValueChange.mock.calls.map(([g]) => g.stops[0].color);
    expect(proposed).toHaveLength(2);
    expect(proposed[1]).toEqual(proposed[0]);
  });

  it("keeps the bead on a rejected plain color", () => {
    render(
      <Root value={MID}>
        <Area />
      </Root>,
    );
    const before = beadLeft();
    press("ArrowRight");
    expect(beadLeft()).toBe(before);
  });

  // Serializing a gray loses its hue, so a proposed hue change on one looks
  // like an echo of any gray. An object carries its hue: nothing is lost.
  it.each<[string, React.ComponentType<{ children: React.ReactNode }>]>([
    [
      "a plain picker",
      ({ children }) => (
        <Root value={{ l: 0.5, c: 0, h: 90, alpha: 1 }}>{children}</Root>
      ),
    ],
    [
      "a stop editor inside a string-controlled picker",
      // Exactly the stop's gray, in a syntax that loses the hue. A rounded one
      // like #808080 never matches the stop, whichever picker it is read for.
      ({ children }) => (
        <Root value="oklab(0.5 0 0)">
          <GradientRoot
            value={{
              ...DEFAULT_LINEAR,
              stops: [
                { color: { l: 0.5, c: 0, h: 90, alpha: 1 }, position: 0 },
                { color: MID, position: 1 },
              ],
            }}
          >
            <StopColor>{children}</StopColor>
          </GradientRoot>
        </Root>
      ),
    ],
  ])("keeps the bead when a gray object rejects a hue pick in %s", (_name, Wrap) => {
    render(
      <Wrap>
        <Area mode="oklch-hc" />
      </Wrap>,
    );
    expect(beadLeft()).toBe("25%");
    press("Home");
    expect(beadLeft()).toBe("25%");
    press("ArrowRight");
    expect(beadLeft()).toBe("25%");
  });

  // `oklch()` keeps the hue of a gray, so unlike a hex it does tell a rejected
  // hue pick from an accepted one.
  it("keeps the bead when a gray oklch string rejects a hue pick", () => {
    render(
      <Root value="oklch(0.5 0 90)">
        <Area mode="oklch-hc" />
      </Root>,
    );
    expect(beadLeft()).toBe("25%");
    press("Home");
    expect(beadLeft()).toBe("25%");
  });

  it("follows a parent that accepts a different color than proposed", () => {
    function Snap() {
      const [color, setColor] = React.useState<OklchColor>(MID);
      return (
        <Root value={color} onValueChange={(c) => setColor({ ...c, c: 0 })}>
          <Area />
        </Root>
      );
    }
    render(<Snap />);
    press("ArrowRight");
    expect(beadLeft()).toBe("0%");
  });

  // The override exists for these: at a pole every X is the same color, so
  // the accepted color can't say where the bead is.
  it.each<[string, (c: OklchColor, formatted: string, hex: string) => OklchColor | string]>([
    ["the color object", (c) => c],
    ["the formatted string", (_c, formatted) => formatted],
    ["a hex string", (_c, _f, hex) => hex],
  ])("keeps the bead's X at the poles when the parent stores %s", (_name, store) => {
    function Controlled() {
      const [color, setColor] = React.useState<OklchColor | string>(MID);
      return (
        <Root
          value={color}
          onValueChange={(c, formatted, formats) =>
            setColor(store(c, formatted, formats.hex))
          }
        >
          <Area />
        </Root>
      );
    }
    render(<Controlled />);
    press("End");
    for (let i = 0; i < 10; i++) press("PageUp");
    expect(beadLeft()).toBe("100%");
    for (let i = 0; i < 12; i++) press("PageDown");
    expect(beadLeft()).toBe("100%");
  });

  // Each string rounds the pick, so the bead keeps its exact position only if
  // the echo is recognized in its own syntax.
  it.each<[string, (formats: Record<ColorFormat, string>) => string]>([
    ...COLOR_FORMATS.map(
      (f): [string, (formats: Record<ColorFormat, string>) => string] => [
        f,
        (formats) => formats[f],
      ],
    ),
    ["hex without #", (formats) => formats.hex.slice(1).toLowerCase()],
  ])("keeps the bead on a pick that comes back rounded as %s", (_name, store) => {
    function Controlled() {
      const [value, setValue] = React.useState<string>("oklch(0.2 0.02 150)");
      return (
        <Root value={value} onValueChange={(_c, _f, all) => setValue(store(all))}>
          <Area gamut="srgb" />
        </Root>
      );
    }
    render(<Controlled />);
    press("Home");
    for (let i = 0; i < 3; i++) press("ArrowRight");
    expect(parseFloat(beadLeft())).toBeCloseTo(3, 6);
  });

  it("arrow keys get out of a hex value that rounds single steps away", () => {
    // 1% of the tiny chroma range here is less than one 8-bit step, so the
    // parent hands back the same hex. That is not a rejection.
    const seen: string[] = [];
    function Hex() {
      const [hex, setHex] = React.useState("#030303");
      return (
        <Root
          value={hex}
          onValueChange={(_c, _f, formats) => {
            seen.push(formats.hex);
            setHex(formats.hex);
          }}
        >
          <Area />
        </Root>
      );
    }
    render(<Hex />);
    press("ArrowRight");
    expect(seen).toEqual(["#030303"]);
    for (let i = 0; i < 60; i++) press("ArrowRight");
    expect(seen.at(-1)).not.toBe("#030303");
  });
});
