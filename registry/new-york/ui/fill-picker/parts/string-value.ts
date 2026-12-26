"use client";

import * as React from "react";
import type { ColorPickerState } from "../hooks/use-color-picker";
import type { ColorFormat } from "../lib/types";

/**
 * The string controlling the nearest `<ColorPicker.Root>`, or null when none
 * does. Comes with that Root's state, so a picker nested inside it and bound
 * to its own color object isn't mistaken for it.
 */
export const StringValueContext = React.createContext<{
  state: ColorPickerState;
  value: string;
} | null>(null);

/**
 * The format of the string `state` got its color from, else null. A color
 * parsed from a string may be a rounded, gamut-mapped or hueless copy of the
 * one the picker emitted; every other color comes back exactly as it was set.
 */
export function useStringValueFormat(state: ColorPickerState): ColorFormat | null {
  const ctx = React.useContext(StringValueContext);
  return ctx?.state === state ? formatOfString(ctx.value) : null;
}

const SYNTAX: [ColorFormat, RegExp][] = [
  // The parser takes hex digits without the `#` too.
  ["hex", /^#?[\da-f]{3,8}$/i],
  ["rgb", /^rgba?\(/i],
  ["hsl", /^hsla?\(/i],
  ["hsb", /^color\(\s*--hsv\s/i],
  ["p3", /^color\(\s*display-p3\s/i],
  ["oklch", /^oklch\(/i],
  ["oklab", /^oklab\(/i],
];

/** Null for syntaxes the picker never emits, such as named colors. */
function formatOfString(value: string): ColorFormat | null {
  const s = value.trim();
  return SYNTAX.find(([, pattern]) => pattern.test(s))?.[0] ?? null;
}
