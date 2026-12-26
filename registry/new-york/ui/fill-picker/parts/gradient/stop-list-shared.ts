"use client";

/**
 * Behavior shared by the two StopList variants (classic and Base UI) so
 * keyboard/list logic can't drift between them: row arrow navigation,
 * focus retention on delete, and the insert-after-selected placement math.
 */

import * as React from "react";
import { sampleStopsAt } from "../../lib/gradient";
import type { OklchColor } from "../../lib/types";

/**
 * True when the key event originated inside a form control nested in the
 * stop row (position/color inputs, popover trigger, remove button) rather
 * than on the row itself. List/row shortcuts must ignore those — e.g.
 * Backspace while editing the color text must edit text, not delete the
 * stop; ArrowUp/Down must nudge the numeric field, not move list focus.
 */
export function isEventFromRowControl(
  e: React.KeyboardEvent<HTMLElement>,
): boolean {
  return e.target !== e.currentTarget;
}

/**
 * Keyboard navigation for the stop list's grid container: ArrowUp/Down
 * move to the neighboring row, Home/End jump to the edges. Selection
 * follows focus — activation goes through `.click()` so the row's own
 * onClick (selectStop) runs.
 */
export function stopListKeyNav(e: React.KeyboardEvent<HTMLElement>): void {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  // Only navigate when the key originated on a stop row itself. Keys
  // from nested controls (position/color inputs — where ArrowUp/Down mean
  // "nudge the value") must never be stolen by list navigation.
  const rows = Array.from(
    e.currentTarget.querySelectorAll<HTMLElement>('[role="row"]'),
  );
  const current = rows.indexOf(e.target as HTMLElement);
  if (current === -1) return;
  let next: number;
  if (e.key === "Home") next = 0;
  else if (e.key === "End") next = rows.length - 1;
  else {
    const delta = e.key === "ArrowDown" ? 1 : -1;
    next = Math.max(0, Math.min(current + delta, rows.length - 1));
  }
  e.preventDefault();
  rows[next].focus();
  rows[next].click();
}

/**
 * Move focus to the row's nearest sibling row. Call *before* removing
 * the stop — the neighbor's DOM node survives the re-render, so focus
 * stays in the list instead of being ejected to <body>.
 */
export function focusNeighborRow(row: HTMLElement): void {
  // The grid owns nothing but rows, so any element sibling is one.
  const neighbor = row.nextElementSibling ?? row.previousElementSibling;
  if (neighbor instanceof HTMLElement) neighbor.focus();
}

/**
 * Same intent as `focusNeighborRow`, but scans a container by selector
 * instead of walking siblings — the `<GradientPicker.Bar>` handles are
 * `role="slider"` elements that may each sit inside a popover anchor wrapper,
 * so they are not reliably DOM siblings of one another.
 *
 * Call *before* removing the focused element. Returns true when focus moved.
 */
export function focusNeighborIn(
  container: HTMLElement | null,
  current: HTMLElement,
  selector: string,
): boolean {
  if (!container) return false;
  const items = Array.from(container.querySelectorAll<HTMLElement>(selector));
  const idx = items.indexOf(current);
  if (idx === -1) return false;
  const neighbor = items[idx + 1] ?? items[idx - 1];
  if (!neighbor) return false;
  neighbor.focus();
  return true;
}

/**
 * Placement for the "+ Add stop" row: insert immediately after the selected
 * stop — halfway to its next neighbor, or halfway back to the previous one
 * when the selected stop is last (so a quick add lands somewhere visible
 * instead of squeezing into a near-zero end gap). Samples the existing ramp
 * so the inserted color blends in.
 */
export function insertStopAfterSelected<
  T extends { id: string; position: number; color: OklchColor },
>(stops: readonly T[], selectedStopId: string | null): {
  position: number;
  color: OklchColor;
} {
  const sorted = [...stops].sort((a, b) => a.position - b.position);
  // A stop-less gradient is degenerate but type-legal (`Gradient.stops` has no
  // non-empty constraint), so a controlled consumer can hand us one. There is
  // no anchor to place relative to — drop the first stop at 0 and let
  // sampleStopsAt supply its neutral fallback color.
  if (sorted.length === 0) return { position: 0, color: sampleStopsAt(sorted, 0) };
  const selectedIdx = sorted.findIndex((x) => x.id === selectedStopId);
  const anchorIdx = selectedIdx === -1 ? sorted.length - 1 : selectedIdx;
  const anchor = sorted[anchorIdx];
  const next = sorted[anchorIdx + 1];
  const prev = sorted[anchorIdx - 1];
  const position = next
    ? (anchor.position + next.position) / 2
    : prev
      ? (prev.position + anchor.position) / 2
      : Math.min(1, (anchor.position + 1) / 2);
  return { position, color: sampleStopsAt(sorted, position) };
}
