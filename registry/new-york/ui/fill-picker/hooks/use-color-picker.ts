"use client";

import * as React from "react";
import {
  parseColor,
  parseColorDetailed,
  formatAll,
  gamutFromFormat,
  gamutInfo,
  contrast,
  toGamut,
} from "../lib/color";
import type {
  ColorFormat,
  ContrastResult,
  GamutInfo,
  OklchColor,
} from "../lib/types";
import { COLOR_FORMATS } from "../lib/constants";
import { clamp, wrapHue } from "../lib/math";

export type ColorComponent = "l" | "c" | "h" | "alpha";

export interface UseColorPickerProps {
  /**
   * Controlled color value (string or canonical OklchColor).
   *
   * A gray, black or white string in any format but `oklch(…)` carries no hue.
   * The picker then shows the hue of the last chromatic color it rendered. A
   * color set and replaced by such a string within one event never renders, so
   * its hue is lost; pass an OklchColor (or an `oklch(…)` string) to keep it.
   */
  value?: string | OklchColor;
  /** Initial color when uncontrolled. */
  defaultValue?: string | OklchColor;
  /**
   * Fires whenever the color changes.
   *  - `color`: canonical OKLCH form (lossless source of truth).
   *  - `formatted`: the active output format string (governed by `format`).
   *  - `formats`: every supported format pre-serialized — use `formats.hex`
   *    when you need a fallback alongside the canonical `formats.oklch`.
   */
  onValueChange?: (
    color: OklchColor,
    formatted: string,
    formats: Record<ColorFormat, string>,
  ) => void;
  /** Active output format. */
  format?: ColorFormat;
  /** Initial format when uncontrolled. */
  defaultFormat?: ColorFormat;
  onFormatChange?: (format: ColorFormat) => void;
  /**
   * Color spaces (output formats) the picker exposes. Restricts the
   * FormatSwitcher tabs and the default format. Defaults to all formats.
   */
  formats?: ColorFormat[];
  /** Background used for contrast metrics. */
  backgroundColor?: string | OklchColor;
}

export interface ColorPickerState {
  color: OklchColor;
  format: ColorFormat;
  /** Active format string (mirrors `format`). */
  formatted: string;
  /** Allowed output formats (the set restricting the FormatSwitcher). */
  formats: ColorFormat[];
  /** Pre-serialized strings for every supported format. */
  formatStrings: Record<ColorFormat, string>;
  /**
   * Set the color from a CSS string or an OKLCH object. A gray without a hue
   * (`#808080`, or an object whose `h` is NaN) keeps the last hue the picker
   * had. A finite `h` always counts, even 0 on a gray. Unparseable strings,
   * and objects with another non-finite channel, are ignored.
   */
  setColor: (next: string | OklchColor) => void;
  setComponent: (key: ColorComponent, value: number) => void;
  adjustComponent: (key: ColorComponent, delta: number) => void;
  setFormat: (f: ColorFormat) => void;
  setFromString: (s: string) => boolean;
  gamut: GamutInfo;
  contrast: ContrastResult;
  background: OklchColor;
}

const BLACK: OklchColor = { l: 0, c: 0, h: 0, alpha: 1 };
const WHITE: OklchColor = { l: 1, c: 0, h: 0, alpha: 1 };

function coerce(input: string | OklchColor | undefined, fallback: OklchColor): OklchColor {
  if (!input) return fallback;
  if (typeof input === "string") {
    return parseColor(input) ?? fallback;
  }
  // Strings are hue-wrapped by the parser; normalize objects the same way.
  // A missing hue (NaN, as culori emits for grays) becomes 0 like the
  // parser does — a NaN that got through would poison every later write.
  return { ...input, h: Number.isFinite(input.h) ? wrapHue(input.h) : 0 };
}


const HUE_EPS = 1e-4;
function isAchromatic(c: OklchColor): boolean {
  return c.c <= HUE_EPS || c.l <= HUE_EPS || c.l >= 1 - HUE_EPS;
}

function isSameColor(a: OklchColor, b: OklchColor): boolean {
  return a.l === b.l && a.c === b.c && a.h === b.h && a.alpha === b.alpha;
}

function applyComponent(c: OklchColor, key: ColorComponent, raw: number): OklchColor {
  // NaN/Infinity (e.g. a cleared number field) would poison every derived
  // conversion; ignore the write instead.
  if (!Number.isFinite(raw)) return c;
  switch (key) {
    case "l":
      return { ...c, l: clamp(raw, 0, 1) };
    case "c":
      return { ...c, c: Math.max(raw, 0) };
    case "h":
      return { ...c, h: wrapHue(raw) };
    case "alpha":
      return { ...c, alpha: clamp(raw, 0, 1) };
  }
}

export function useColorPicker(props: UseColorPickerProps = {}): ColorPickerState {
  const {
    value: controlledValue,
    defaultValue,
    onValueChange,
    format: controlledFormat,
    defaultFormat = "p3",
    onFormatChange,
    formats: formatsProp,
    backgroundColor,
  } = props;

  const formats = React.useMemo<ColorFormat[]>(
    () => (formatsProp && formatsProp.length > 0 ? formatsProp : COLOR_FORMATS),
    [formatsProp],
  );
  const initialFormat = formats.includes(defaultFormat) ? defaultFormat : formats[0];

  const [internalColor, setInternalColor] = React.useState<OklchColor>(() =>
    coerce(defaultValue, BLACK),
  );
  const [internalFormat, setInternalFormat] = React.useState<ColorFormat>(initialFormat);

  const isControlledColor = controlledValue !== undefined;
  const isControlledFormat = controlledFormat !== undefined;

  // Hue is undefined for achromatic colors (c=0, pure black, pure white) so
  // any string round-trip through hex/rgb erases it. Remember the last hue
  // observed on a chromatic, mid-lightness color and substitute it back when
  // the resolved color lands on an achromatic edge — keeps the area picker
  // from snapping the hue to 0 when the user drags toward gray/black/white.
  // Seeded from the first color shown, gray or not: there is no earlier hue to
  // prefer. In state so it isn't parsed on every render (every drag frame).
  const [initialHue] = React.useState(
    () => coerce(controlledValue ?? defaultValue, BLACK).h,
  );
  const lastGoodHueRef = React.useRef<number>(initialHue);

  const isControlledStringInput =
    isControlledColor && typeof controlledValue === "string";
  const controlledParsed = React.useMemo(
    () =>
      isControlledStringInput
        ? parseColorDetailed(controlledValue as string)
        : null,
    [controlledValue, isControlledStringInput],
  );
  const rawColor = React.useMemo(
    () =>
      isControlledStringInput
        ? (controlledParsed?.color ?? BLACK)
        : isControlledColor
          ? coerce(controlledValue, BLACK)
          : internalColor,
    [
      controlledParsed,
      controlledValue,
      internalColor,
      isControlledColor,
      isControlledStringInput,
    ],
  );
  // A hue is "good" (worth remembering) when it's meaningful: any chromatic
  // color, or a string that authored a hue even at zero chroma (OKLCH can).
  const controlledHueAuthored = controlledParsed
    ? !controlledParsed.hueMissing
    : false;
  React.useLayoutEffect(() => {
    if (!isAchromatic(rawColor) || controlledHueAuthored) {
      lastGoodHueRef.current = rawColor.h;
    }
  }, [controlledHueAuthored, rawColor]);
  // Only substitute on string-controlled inputs whose parse actually lost
  // the hue (achromatic hex/rgb/hsl round-trips). Strings that author a hue
  // (e.g. `oklch(0.5 0 90)`), object-controlled, and uncontrolled state all
  // carry the hue verbatim — including explicit user assignments like
  // setComponent("h", 0) on a black/white color.
  // Reading the prior committed hue is intentional: layout effects keep the
  // ref current before input can arrive, while avoiding a render-time write.
  // eslint-disable-next-line react-hooks/refs
  const preservedHue = lastGoodHueRef.current;
  const color = React.useMemo<OklchColor>(
    () =>
      isControlledStringInput && (controlledParsed?.hueMissing ?? true)
        ? { ...rawColor, h: preservedHue }
        : rawColor,
    [
      controlledParsed?.hueMissing,
      isControlledStringInput,
      preservedHue,
      rawColor,
    ],
  );
  const format = isControlledFormat ? controlledFormat! : internalFormat;
  const background = React.useMemo(
    () => coerce(backgroundColor, WHITE),
    [backgroundColor],
  );

  const formatStrings = React.useMemo(() => formatAll(color), [color]);
  const formatted = formatStrings[format];
  const gamut = React.useMemo(() => gamutInfo(color), [color]);
  const contrastResult = React.useMemo(
    () => contrast(color, background),
    [color, background],
  );

  // The color and format setters read from. They mirror the rendered values,
  // and `commitColor` / `setFormat` also advance them immediately so chained
  // setters in one event each build on the previous result. `commitVersion`
  // re-renders after every change: a controlled parent that rejects it leaves
  // the rendered value untouched, and the ref must then rewind to it.
  const colorRef = React.useRef(color);
  const formatRef = React.useRef(format);
  // The hue the setters give a color without one: that of the color showing,
  // gray or not, then of each color set in this event. By the time a color is
  // committed a missing hue has been filled in, so its hue is one the user or
  // the caller chose.
  const eventHueRef = React.useRef(initialHue);
  // The event's last change, until a render shows its outcome.
  const committedRef = React.useRef<OklchColor | null>(null);
  const isHueMissing =
    typeof controlledValue === "object" && !Number.isFinite(controlledValue?.h);
  // What the last render showed, to tell that outcome.
  const shownRef = React.useRef({ value: controlledValue, color, isHueMissing });
  // A string is settled by `lastGoodHueRef`, and an object whose hue is missing
  // renders a stand-in 0.
  const showsOwnHue =
    typeof controlledValue === "object" ? !isHueMissing : !isControlledColor;
  const [commitVersion, setCommitVersion] = React.useState(0);
  React.useLayoutEffect(() => {
    colorRef.current = color;
    formatRef.current = format;
    // For the hue a gray string shows, an achromatic color can't vouch for its
    // own, but one that carries the hue just committed shows that the change
    // was accepted. Unless that hue was showing already: a parent that kept its
    // value, or answered with a copy of it, refused the change. A hue of 0 is
    // no copy of a missing one, which only shows as 0.
    const committed = committedRef.current;
    const shown = shownRef.current;
    const isRefused =
      isControlledColor &&
      (controlledValue === shown.value ||
        (isSameColor(color, shown.color) &&
          !(shown.isHueMissing && !isHueMissing) &&
          !(committed && isSameColor(color, committed))));
    if (color.h === committed?.h && !isRefused) lastGoodHueRef.current = color.h;
    committedRef.current = null;
    shownRef.current = { value: controlledValue, color, isHueMissing };
    eventHueRef.current = showsOwnHue ? color.h : lastGoodHueRef.current;
  }, [
    color,
    commitVersion,
    controlledValue,
    format,
    isControlledColor,
    isHueMissing,
    showsOwnHue,
  ]);

  const commitColor = React.useCallback(
    (next: OklchColor) => {
      // NaN never equals itself, so storing it would spin the render-time
      // sync in consumers; drop non-finite colors at the boundary.
      if (![next.l, next.c, next.h, next.alpha].every(Number.isFinite)) return;
      colorRef.current = next;
      eventHueRef.current = next.h;
      committedRef.current = next;
      setCommitVersion((version) => version + 1);
      if (!isControlledColor) setInternalColor(next);
      if (onValueChange) {
        const all = formatAll(next);
        onValueChange(next, all[formatRef.current], all);
      }
    },
    [isControlledColor, onValueChange],
  );

  // Commit a string input, re-pinning the remembered hue when the parse
  // lost it (achromatic hex/rgb/hsl) — otherwise a gray commit would store
  // the defaulted h: 0 and later re-saturation would snap to red.
  const commitString = React.useCallback(
    (s: string): boolean => {
      const parsed = parseColorDetailed(s);
      if (!parsed) return false;
      const next = parsed.hueMissing
        ? { ...parsed.color, h: eventHueRef.current }
        : parsed.color;
      commitColor(next);
      return true;
    },
    [commitColor],
  );

  const setColor = React.useCallback(
    (next: string | OklchColor) => {
      if (typeof next === "string") {
        commitString(next);
        return;
      }
      const h = Number.isFinite(next.h) ? wrapHue(next.h) : eventHueRef.current;
      commitColor({ ...next, h });
    },
    [commitColor, commitString],
  );

  const setComponent = React.useCallback(
    (key: ColorComponent, val: number) => {
      commitColor(applyComponent(colorRef.current, key, val));
    },
    [commitColor],
  );

  const adjustComponent = React.useCallback(
    (key: ColorComponent, delta: number) => {
      const current = colorRef.current;
      commitColor(applyComponent(current, key, current[key] + delta));
    },
    [commitColor],
  );

  const setFormat = React.useCallback(
    (f: ColorFormat) => {
      // Advanced first, so the clamp below already emits in the new format.
      formatRef.current = f;
      setCommitVersion((version) => version + 1);
      // Switching formats is also a switch of *picking* gamut. If the current
      // OKLCH state lives outside the new format's gamut (e.g. user authored
      // a wide P3 chroma in OKLCH mode, then toggled to hex), the displayed
      // string would be gamut-mapped at format time but the underlying state
      // — and the gamut badge — would still report out-of-gamut. Clamp on
      // the way in so state and display agree. Hue is pinned per the picker's
      // "chroma is the only lossy axis" invariant.
      const targetGamut = gamutFromFormat(f);
      const current = colorRef.current;
      const info = gamutInfo(current);
      const alreadyIn =
        targetGamut === "srgb"
          ? info.inSrgb
          : targetGamut === "p3"
            ? info.inP3
            : info.inRec2020;
      if (!alreadyIn) {
        const targetHue = current.h;
        const clamped = toGamut(current, targetGamut);
        commitColor({ ...clamped, h: targetHue });
      }
      if (!isControlledFormat) setInternalFormat(f);
      onFormatChange?.(f);
    },
    [commitColor, isControlledFormat, onFormatChange],
  );

  const setFromString = React.useCallback(
    (s: string) => commitString(s),
    [commitString],
  );

  return {
    color,
    format,
    formatted,
    formats,
    formatStrings,
    setColor,
    setComponent,
    adjustComponent,
    setFormat,
    setFromString,
    gamut,
    contrast: contrastResult,
    background,
  };
}
