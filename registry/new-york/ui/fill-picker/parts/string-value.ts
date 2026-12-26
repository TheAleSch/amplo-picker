"use client";

import * as React from "react";
import type { ColorPickerState } from "../hooks/use-color-picker";

/**
 * The state of the nearest `<ColorPicker.Root>` when a string controls it,
 * else null. Holds the state rather than a flag so a picker nested inside
 * that Root, bound to its own color object, isn't mistaken for it.
 */
export const StringValueContext = React.createContext<ColorPickerState | null>(
  null,
);

/**
 * True when `state` renders a color parsed from the consumer's string. Such a
 * color may be a rounded, gamut-mapped or hueless copy of the one the picker
 * emitted; every other color comes back exactly as it was set.
 */
export function useIsStringValue(state: ColorPickerState): boolean {
  return React.useContext(StringValueContext) === state;
}
