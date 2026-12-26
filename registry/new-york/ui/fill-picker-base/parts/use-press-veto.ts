"use client";

import * as React from "react";

/**
 * `ref` and `onPointerDown` for a Base UI `Slider.Control`, so a consumer's
 * `preventDefault()` on pointerdown stops the built-in drag for touch too.
 *
 * Base UI starts a drag from two places: its React `onPointerDown`, which
 * skips a prevented event, and a native `touchstart` listener on the control,
 * which never looks at the pointerdown. Browsers fire pointerdown first, so
 * we remember its outcome and stop the `touchstart` in the capture phase,
 * before Base UI's bubble-phase listener. The next pointerdown overwrites the
 * outcome, and every touch has its own. A vetoed `touchstart` doesn't bubble
 * past the control either.
 */
export function usePressVeto(
  onPointerDown: React.PointerEventHandler<HTMLDivElement> | undefined,
): {
  ref: React.RefObject<HTMLDivElement | null>;
  onPointerDown: React.PointerEventHandler<HTMLDivElement>;
} {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const vetoedRef = React.useRef(false);
  React.useEffect(() => {
    const control = ref.current;
    if (!control) return;
    const onTouchStart = (e: TouchEvent) => {
      if (vetoedRef.current) e.stopPropagation();
    };
    const options = { capture: true, passive: true };
    control.addEventListener("touchstart", onTouchStart, options);
    return () => control.removeEventListener("touchstart", onTouchStart, options);
  }, []);
  return {
    ref,
    // Runs before Base UI's own handler, so `defaultPrevented` is still the
    // consumer's answer (Base UI prevents some presses itself).
    onPointerDown: (e) => {
      onPointerDown?.(e);
      vetoedRef.current = e.defaultPrevented;
    },
  };
}
