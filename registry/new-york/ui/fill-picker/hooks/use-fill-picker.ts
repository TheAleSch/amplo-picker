"use client";

import * as React from "react";
import {
  DEFAULT_LINEAR,
  formatFill,
  type Fill,
  type ColorFill,
  type GradientFill,
} from "../lib/gradient";
import type { OklchColor } from "../lib/types";

const DEFAULT_COLOR: OklchColor = { l: 0, c: 0, h: 0, alpha: 1 };

export type FillMode = "color" | "gradient";

export interface UseFillPickerProps {
  value?: Fill;
  defaultValue?: Fill;
  onValueChange?: (fill: Fill, css: string) => void;
  mode?: FillMode;
  /**
   * Initial mode of an uncontrolled fill. Ignored when `value` is set: the
   * mode then follows `value.kind`, unless `mode` overrides it.
   */
  defaultMode?: FillMode;
  /**
   * Fires on every `setMode` call, with the requested mode. It reports the
   * request, not the outcome: with a controlled `value`, `setMode` also emits
   * the fill to restore through `onValueChange`, and `mode` stays put if the
   * parent doesn't accept that fill.
   */
  onModeChange?: (mode: FillMode) => void;
}

export interface FillPickerState {
  fill: Fill;
  mode: FillMode;
  setFill: (fill: Fill) => void;
  setMode: (mode: FillMode) => void;
}

/** The latest fill, and the last one of each kind. */
interface FillMemory {
  fill: Fill;
  color: ColorFill;
  gradient: GradientFill;
}

function remember(memory: FillMemory, fill: Fill): FillMemory {
  return fill.kind === "color"
    ? { ...memory, fill, color: fill }
    : { ...memory, fill, gradient: fill };
}

export function useFillPicker(props: UseFillPickerProps = {}): FillPickerState {
  const {
    value,
    defaultValue,
    onValueChange,
    mode: modeProp,
    defaultMode,
    onModeChange,
  } = props;

  // With no seed fill, the default fill follows the requested mode so
  // `defaultMode: "gradient"` doesn't start on a color fill.
  const seedFill = value ?? defaultValue;
  const initialMode: FillMode =
    modeProp ?? defaultMode ?? seedFill?.kind ?? "color";
  const initialFill: Fill =
    seedFill ??
    (initialMode === "gradient"
      ? { kind: "gradient", gradient: DEFAULT_LINEAR }
      : { kind: "color", color: DEFAULT_COLOR });

  const [internalFill, setInternalFill] = React.useState<Fill>(initialFill);
  const [internalMode, setInternalMode] = React.useState<FillMode>(initialMode);

  // Derive in render — don't sync props → state via useEffect (per React's
  // "you might not need an effect" guidance). The controlled value is the
  // source of truth when provided; internal state is only consulted when
  // uncontrolled.
  const isControlled = value !== undefined;
  const isControlledMode = modeProp !== undefined;
  const fill: Fill = isControlled ? value : internalFill;
  // A controlled fill without a controlled mode derives the mode from the
  // fill's kind. Internal mode state is seeded once, so it would go stale when
  // the parent switches kinds (load, undo); the color pane would then render
  // a gradient fill as black and the first drag would overwrite it. setMode
  // emits the restored fill, so a parent that accepts it flips the kind (and
  // the mode) in the same update.
  const mode: FillMode = isControlledMode
    ? modeProp
    : isControlled
      ? value.kind
      : internalMode;

  // The last fill of each kind, so setMode can restore the other side.
  // `settledRef` holds what has rendered; `eventRef` also counts the fills set
  // earlier in this event, which a controlled parent may still reject.
  const settledRef = React.useRef<FillMemory>(
    remember(
      {
        fill: initialFill,
        color: { kind: "color", color: DEFAULT_COLOR },
        gradient: { kind: "gradient", gradient: DEFAULT_LINEAR },
      },
      initialFill,
    ),
  );
  const eventRef = React.useRef<FillMemory | null>(null);
  // Bumped on every emit: a rejected fill leaves `fill` untouched, and the
  // effect below must still run to drop what the event remembered.
  const [emitVersion, setEmitVersion] = React.useState(0);
  React.useLayoutEffect(() => {
    const settled = settledRef.current;
    const event = eventRef.current;
    // Accepted when the last emitted fill is showing, or when the parent
    // answered with another fill (a copy, say).
    const accepted =
      event !== null && (fill === event.fill || fill !== settled.fill);
    settledRef.current = remember(accepted ? event : settled, fill);
    eventRef.current = null;
  }, [fill, emitVersion]);

  const setFill = React.useCallback(
    (next: Fill) => {
      eventRef.current = remember(eventRef.current ?? settledRef.current, next);
      setEmitVersion((version) => version + 1);
      if (!isControlled) setInternalFill(next);
      onValueChange?.(next, formatFill(next));
    },
    [isControlled, onValueChange],
  );

  const setMode = React.useCallback(
    (next: FillMode) => {
      if (!isControlledMode) setInternalMode(next);
      onModeChange?.(next);
      setFill((eventRef.current ?? settledRef.current)[next]);
    },
    [isControlledMode, onModeChange, setFill],
  );

  return { fill, mode, setFill, setMode };
}
