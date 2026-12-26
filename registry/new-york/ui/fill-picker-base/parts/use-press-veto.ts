"use client";

import * as React from "react";

/** The part of Base UI's `onValueChange` details the guard needs. */
interface ChangeDetails {
  event: Event;
  cancel: () => void;
}

/**
 * Props for a Base UI slider, so a consumer's `preventDefault()` on
 * pointerdown stops the built-in drag for touch too, and a drag the browser
 * cancels stays ended.
 *
 * Base UI starts a drag from two places: its React `onPointerDown`, which
 * skips a prevented event, and a native `touchstart` listener on the control,
 * which never looks at the pointerdown. Browsers fire pointerdown first, so
 * we remember its outcome and stop the `touchstart` in the capture phase,
 * before Base UI's bubble-phase listener. The next pointerdown overwrites the
 * outcome, and every touch has its own. A vetoed `touchstart` doesn't bubble
 * past the control either.
 *
 * That alone isn't enough: once a drag runs, Base UI follows *any* pointer on
 * the document, and it ignores `pointercancel` / `touchcancel`, so after an
 * interrupted drag its listeners pick up the next finger. `onValueChange`
 * therefore drops changes that don't come from the live press.
 *
 * Known limitation: Base UI also ends the drag when *any* pointer or touch
 * lifts, so a vetoed second finger lifting off can end the first one's drag.
 * Its release listener is a private callback added straight to the document,
 * so the only way to keep a release from it is to stop the event there, which
 * would also hide it from the page's own document and window listeners. The
 * consumer may be waiting for that release, so we leave it alone.
 */
export function usePressVeto<V>(
  onPointerDown: React.PointerEventHandler<HTMLDivElement> | undefined,
  onValueChange: (value: V) => void,
): {
  ref: React.RefObject<HTMLDivElement | null>;
  onPointerDown: React.PointerEventHandler<HTMLDivElement>;
  onValueChange: (value: V, details: ChangeDetails) => void;
} {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const vetoedRef = React.useRef(false);
  // The pointer and the touch allowed to drag: one finger, under the ids of
  // the two event families. A new allowed press supersedes the last one.
  const livePointerRef = React.useRef<number | null>(null);
  const liveTouchRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    const control = ref.current;
    if (!control) return;
    const onTouchStart = (e: TouchEvent) => {
      if (vetoedRef.current) e.stopPropagation();
      // The touch Base UI is about to follow.
      else liveTouchRef.current = e.changedTouches[0]?.identifier ?? null;
    };
    const end = () => {
      livePointerRef.current = null;
      liveTouchRef.current = null;
    };
    const onPointerCancel = (e: PointerEvent) => {
      if (e.pointerId === livePointerRef.current) end();
    };
    const onTouchCancel = (e: TouchEvent) => {
      for (const touch of Array.from(e.changedTouches))
        if (touch.identifier === liveTouchRef.current) end();
    };
    const options = { capture: true, passive: true };
    const doc = control.ownerDocument;
    control.addEventListener("touchstart", onTouchStart, options);
    doc.addEventListener("pointercancel", onPointerCancel, options);
    doc.addEventListener("touchcancel", onTouchCancel, options);
    return () => {
      control.removeEventListener("touchstart", onTouchStart, options);
      doc.removeEventListener("pointercancel", onPointerCancel, options);
      doc.removeEventListener("touchcancel", onTouchCancel, options);
    };
  }, []);
  return {
    ref,
    // Runs before Base UI's own handler, so `defaultPrevented` is still the
    // consumer's answer (Base UI prevents some presses itself).
    onPointerDown: (e) => {
      onPointerDown?.(e);
      vetoedRef.current = e.defaultPrevented;
      // Base UI only drags with the primary button (0 for touch and pen too).
      if (!e.defaultPrevented && e.button === 0) livePointerRef.current = e.pointerId;
      else if (livePointerRef.current === e.pointerId) livePointerRef.current = null;
    },
    onValueChange: (value, { event, cancel }) => {
      // Base UI hands us a clone of the native event, with its type and
      // pointer id. It only follows the touch we let through, so a touch
      // change is wanted for as long as that touch is live.
      const isLive = event.type.startsWith("touch")
        ? liveTouchRef.current !== null
        : event.type.startsWith("pointer")
          ? (event as PointerEvent).pointerId === livePointerRef.current
          : true; // Keyboard, or the input itself.
      if (isLive) onValueChange(value);
      else cancel();
    },
  };
}
