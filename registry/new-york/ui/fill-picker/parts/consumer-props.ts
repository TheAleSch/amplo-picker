import type * as React from "react";

/**
 * Run a consumer's handler before the part's own (the Radix convention).
 * The part skips its handling when the consumer calls
 * `event.preventDefault()`, so a handler can observe the event for free or
 * veto the built-in behavior explicitly. It never replaces it by accident.
 */
export function composeHandlers<E extends React.SyntheticEvent>(
  theirs: ((event: E) => void) | undefined,
  ours: (event: E) => void,
): (event: E) => void {
  return (event) => {
    theirs?.(event);
    if (!event.defaultPrevented) ours(event);
  };
}

/**
 * Consumer `style` for a slider track, with the track gradient kept. The
 * gradient *is* the control's meaning, so a consumer `background` or
 * `backgroundImage` is dropped; every other key is theirs. The longhand
 * keeps the gradient from resetting keys like `backgroundClip`.
 */
export function trackStyle(
  style: React.CSSProperties | undefined,
  gradient: string,
): React.CSSProperties {
  const merged = { ...style };
  delete merged.background;
  delete merged.backgroundImage;
  return { ...merged, backgroundImage: gradient };
}
