"use client";

import * as React from "react";
import { Slider } from "@base-ui/react/slider";
import { useColorPickerContext } from "@/registry/new-york/ui/fill-picker/context";
import { hslHue, hsbHue } from "@/registry/new-york/ui/fill-picker/lib/color";
import { setHueFromSlider } from "@/registry/new-york/ui/fill-picker/lib/channels";
import { cn } from "@/lib/utils";
import { usePressVeto } from "./use-press-veto";

// Slider-sourced hue never reaches 360: `setHueFromSlider` wraps 360 → 0, so
// End / a drag past the right edge would snap the thumb back to the start
// (End == Home). Clamping to just below the seam keeps the thumb at the end
// and the rounded aria value at 360.
const HUE_SLIDER_MAX = 359.99;

// `defaultValue` is omitted because Base UI's Slider.Root types it as a number
// (its own controlled/uncontrolled value), which conflicts with the string-ish
// `defaultValue` on React.HTMLAttributes.
export interface HueProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, "defaultValue"> {
  orientation?: "horizontal" | "vertical";
}

/**
 * Base UI port of the hue slider.
 *
 * The interesting parts that survive the port:
 *   1. We still display the *format-active* hue (HSL/HSB hue ≠ OKLCH hue for
 *      the same color), so the slider position lines up with ChannelInput's H.
 *   2. On OKLCH-driven formats we preserve "saturation" (the area bead's X
 *      position) by rescaling chroma to the new hue's max — green has less
 *      max chroma than red in P3, so absolute chroma would drift out of gamut.
 *
 * Base UI gives us keyboard, ARIA, focus management, and pointer handling for
 * free. We provide the value pipeline and paint the track + thumb.
 */
export const Hue = React.forwardRef<HTMLDivElement, HueProps>(function Hue(
  {
    orientation = "horizontal",
    className,
    onPointerDown,
    onKeyDown,
    ...rest
  },
  ref,
) {
  const { color, format, setColor } = useColorPickerContext();

  const displayedHue = React.useMemo(() => {
    if (format === "hsl") return hslHue(color);
    if (format === "hsb") return hsbHue(color);
    return color.h;
  }, [format, color]);

  // Chroma rescaling and the HSL/HSB write path live in `setHueFromSlider`
  // so this and the classic variant share one implementation.
  const commitHue = React.useCallback(
    (newH: number) =>
      setColor(
        setHueFromSlider(
          color,
          Math.max(0, Math.min(HUE_SLIDER_MAX, newH)),
          format,
        ),
      ),
    [color, format, setColor],
  );
  const press = usePressVeto(onPointerDown, commitHue);

  const isVertical = orientation === "vertical";
  // Vertical uses `to top` so the min (hue 0) is painted at the bottom —
  // Base UI's vertical Slider anchors its thumb from the bottom edge
  // (startEdge = "bottom"), so a `to bottom` gradient would read inverted.
  const gradient = isVertical
    ? "linear-gradient(to top, oklch(0.7 0.25 0), oklch(0.7 0.25 60), oklch(0.7 0.25 120), oklch(0.7 0.25 180), oklch(0.7 0.25 240), oklch(0.7 0.25 300), oklch(0.7 0.25 360))"
    : "linear-gradient(to right, oklch(0.7 0.25 0), oklch(0.7 0.25 60), oklch(0.7 0.25 120), oklch(0.7 0.25 180), oklch(0.7 0.25 240), oklch(0.7 0.25 300), oklch(0.7 0.25 360))";

  return (
    <Slider.Root
      ref={ref}
      data-slot="color-picker-hue"
      value={displayedHue}
      onValueChange={press.onValueChange}
      min={0}
      max={360}
      step={1}
      largeStep={10}
      orientation={orientation}
      // Keep the thumb inside the track at min/max — the default
      // center alignment lets it overhang the rounded track ends.
      thumbAlignment="edge"
      className={cn(
        "relative touch-none select-none",
        isVertical ? "h-32 w-3" : "h-3 w-full",
        className,
      )}
      {...rest}
    >
      <Slider.Control
        // Consumer handlers go where Base UI's own ones live (keys: the Thumb
        // input), so they run first and `preventDefault()` skips the built-in
        // handling, like the classic parts. On Slider.Root they would run
        // after a press was handled and never see arrow keys. `press` also
        // extends the veto to touch (see usePressVeto).
        ref={press.ref}
        onPointerDown={press.onPointerDown}
        className={cn(
          "relative h-full w-full rounded-full outline-none",
          // WCAG 2.5.8: widen the pointer target to 24px on the thin axis.
          isVertical
            ? "before:absolute before:-inset-x-1.5 before:content-['']"
            : "before:absolute before:-inset-y-1.5 before:content-['']",
        )}
        style={{ background: gradient }}
      >
        <Slider.Thumb
          // aria-label + getAriaValueText go on the Thumb: Base UI renders the
          // role="slider" input inside the Thumb, so the accessible name and
          // value text must live here (not on Slider.Root, which is a group).
          // Focus ring uses `has-[:focus-visible]`: the real role="slider"
          // <input> is a child of this thumb <div>, so the div itself never
          // matches :focus-visible directly. (Base UI's data-focused only
          // appears inside a Field.Root, which we don't use.)
          aria-label="Hue"
          onKeyDown={onKeyDown as React.KeyboardEventHandler<HTMLElement> | undefined}
          getAriaValueText={(_, value) => `${Math.round(value)} degrees`}
          className={cn(
            "absolute size-4 rounded-full border-2 border-white shadow-[0_0_0_1.5px_rgba(0,0,0,0.6)]",
            "outline-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-popover",
          )}
          style={{ background: `oklch(0.7 0.25 ${displayedHue})` }}
        />
      </Slider.Control>
    </Slider.Root>
  );
});
