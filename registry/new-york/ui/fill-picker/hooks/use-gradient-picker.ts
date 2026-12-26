"use client";

import * as React from "react";
import {
  DEFAULT_LINEAR,
  DEFAULT_RADIAL,
  DEFAULT_CONIC,
  angleFromPoints,
  formatGradient,
  type Gradient,
  type GradientInterp,
  type GradientStop,
  type GradientType,
  type LinearGradient,
  type RadialGradient,
  type RadialSizeKeyword,
  type ConicGradient,
} from "../lib/gradient";
import type { ColorFormat, OklchColor } from "../lib/types";
import { clamp01 } from "../lib/math";

let __idCounter = 0;
/**
 * Mint a stop id not in `taken`. The counter is module-level and restarts on
 * every page load, while an id-tracked consumer persists the ids we echo —
 * so after a reload a bare `s${n}` can already belong to a stop in the
 * gradient. Skipping taken ids keeps ids unique per gradient.
 */
const nextId = (taken: ReadonlySet<string>) => {
  let id: string;
  do id = `s${++__idCounter}`;
  while (taken.has(id));
  return id;
};

// ---- Internal types --------------------------------------------------------

interface InternalStop extends GradientStop {
  id: string;
}

/**
 * Per-shape override stashes. The radial gradient can carry either an ellipse
 * override (`radii`) or a circle override (`radiusPx`), never both at once —
 * `setRadii` / `setRadiusPx` cross-clear. We stash whichever override belongs
 * to the shape we're leaving, strip both off the gradient, then restore the
 * target shape's stash. Toggling back gives the user their last numeric value
 * instead of nothing.
 */
interface RadiusStashes {
  radiiStash?: { x: number; y: number };
  radiusPxStash?: number;
}

const NO_STASHES: RadiusStashes = {
  radiiStash: undefined,
  radiusPxStash: undefined,
};

// We store gradient config and stops separately so TypeScript always sees
// stops as InternalStop[] without needing to narrow through a discriminated union.
interface InternalState extends RadiusStashes {
  // The gradient without stops — used as a base for type-specific properties.
  // We keep the full gradient object and overlay stops separately.
  gradient: Gradient;
  stops: InternalStop[];
  // Selection, id tracking and the radius stashes live here, not in their own
  // state, because a controlled parent accepts or rejects them together with
  // the gradient: `addStop` selects the new stop, which must not stay selected
  // if the parent refuses the stop.
  selectedStopId: string;
  /** Whether the caller opted into id tracking (see `GradientStop.id`). */
  idTracked: boolean;
}

/**
 * A change emitted to a controlled parent. It lives only until the next render,
 * which shows whether the parent accepted it.
 */
interface PendingChange {
  /** The exact object handed to the parent; an echo is matched by identity. */
  emitted: Gradient;
  /** The state it was produced from, adopted as-is when the echo arrives. */
  state: InternalState;
}

// ---- Helpers ---------------------------------------------------------------

function attachIds(g: Gradient): Pick<InternalState, "gradient" | "stops"> {
  // Sort on entry. `formatStops` emits stops in array order and CSS requires
  // non-decreasing positions, so an out-of-order (but perfectly type-legal)
  // stop array arriving via `defaultValue`, a controlled `value`, or
  // `setGradient` would emit CSS the browser silently clamps into a flat
  // ramp. The mutating setters (addStop / moveStop / reverseStops) already
  // route through `sortByPosition` for exactly this reason — the entry points
  // did not. `gradient.stops` is never read for stop data (toPublicGradient
  // always rebuilds it from `stops`), so sorting the id-bearing array is
  // sufficient.
  // Reserve every consumer id up front, so a generated id for an earlier
  // untagged stop can't take an id a *later* stop already carries (which
  // would then displace that stop's own id).
  const taken = new Set(g.stops.flatMap((s) => (s.id ? [s.id] : [])));
  const used = new Set<string>();
  return {
    gradient: g,
    stops: [...g.stops]
      .sort((a, b) => a.position - b.position)
      .map((s) => {
        // Honor a consumer-supplied id so controlled reconciliation can match
        // on identity. Duplicates would defeat the point (and could collide
        // with a generated id), so anything already taken falls back.
        const id = s.id && !used.has(s.id) ? s.id : nextId(taken);
        used.add(id);
        taken.add(id);
        return { ...s, id };
      }),
  };
}

/**
 * True when the caller is tracking stops by id — i.e. every stop of the
 * gradient they handed us carries one. Partial id sets don't count: the
 * identity match is all-or-nothing, so half-tagged stops would silently fall
 * back to position matching anyway.
 */
function hasStopIds(g: Gradient): boolean {
  return g.stops.length > 0 && g.stops.every((s) => !!s.id);
}

/**
 * `withIds` echoes ids back out. Off by default so a caller who never opted
 * into `GradientStop.id` keeps receiving exactly the object shape they always
 * have. Once they *have* opted in, stripping ids would defeat the feature for
 * the common `onValueChange={g => setG(g)}` pattern: the stored gradient would
 * come back untagged on the next render and fall straight back to position
 * matching. Stops added inside the picker are echoed too — a half-tagged set
 * is the same as none.
 */
function toPublicGradient(
  gradient: Gradient,
  internalStops: InternalStop[],
  withIds: boolean,
): Gradient {
  const stops: GradientStop[] = withIds
    ? internalStops.map((stop) => ({ ...stop }))
    : internalStops.map(({ id: _id, ...rest }) => rest);
  return { ...gradient, stops } as Gradient;
}

function initialState(g: Gradient): InternalState {
  const { gradient, stops } = attachIds(g);
  return {
    ...NO_STASHES,
    gradient,
    stops,
    selectedStopId: stops[0]?.id ?? "",
    idTracked: hasStopIds(g),
  };
}

/**
 * True when every stop carries an id and no two share one. Duplicated ids
 * can't identify anything, so such a set is treated as un-tagged rather than
 * aliasing two stops onto one id.
 */
function hasUniqueIds(stops: GradientStop[]): boolean {
  return (
    stops.length > 0 &&
    stops.every((s) => !!s.id) &&
    new Set(stops.map((s) => s.id)).size === stops.length
  );
}

/**
 * Carry `prev`'s stop identity over to an incoming controlled `value`.
 * Returns null when the two don't describe the same set of stops.
 */
function carryIdentity(
  prev: InternalState,
  value: Gradient,
): InternalState | null {
  if (prev.gradient.type !== value.type) return null;
  if (prev.stops.length !== value.stops.length) return null;
  // `prev.stops` is always position-sorted (attachIds and every mutating
  // setter sort), so the incoming array must be sorted the same way
  // before the element-wise compare. Without this, a controlled consumer
  // who keeps their stops in insertion order rather than position order
  // fails the match on *every* update and gets fresh ids each time —
  // which orphans `selectedStopId` and any per-stop color format.
  //
  // Without ids, stops are re-paired by index, so two sharing a position
  // are disambiguated only by array order: swap two coincident stops and
  // the ids stay put while the colors move between them. That is
  // long-standing behavior (unchanged by the sort) and is pinned by the
  // `stop identity with duplicate positions` tests. Consumers who need
  // exactness opt into `GradientStop.id` and take the identity path
  // below.
  const incoming = [...value.stops].sort((a, b) => a.position - b.position);
  if (hasUniqueIds(incoming)) {
    // Identity path: when that id set is exactly what we hold, pair on the
    // id. This is the only way to follow stops through a reorder that
    // position+index cannot describe — two stops sharing a position, most
    // obviously.
    //
    // Ids, when supplied, are authoritative: a changed id set means the
    // consumer is describing different stops, even if the positions happen
    // to line up. Falling back to the position path there would ignore the
    // identity the consumer just handed us.
    const prevIds = new Set(prev.stops.map((s) => s.id));
    if (!incoming.every((s) => prevIds.has(s.id!))) return null;
    return {
      ...prev,
      gradient: value,
      stops: incoming.map((s) => ({ ...s, id: s.id as string })),
      idTracked: true,
    };
  }
  if (!prev.stops.every((s, i) => s.position === incoming[i].position)) {
    return null;
  }
  return {
    ...prev,
    gradient: value,
    stops: prev.stops.map((s, i) => ({ ...incoming[i], id: s.id })),
    idTracked: false,
  };
}

/**
 * Deep equality over the plain data a fill or gradient is made of. A field set
 * to `undefined` counts as missing, as after a JSON round trip.
 */
export function isSameData(a: unknown, b: unknown): boolean {
  // The second check is for NaN; the first also equates 0 and -0.
  if (a === b || Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  const [x, y] = [a, b] as Record<string, unknown>[];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((key) =>
    isSameData(x[key], y[key]),
  );
}

/** True when both have the same config and stops, ids included. */
function isSameGradient(a: Gradient, b: Gradient): boolean {
  return isSameData(
    { ...a, stops: sortByPosition(a.stops) },
    { ...b, stops: sortByPosition(b.stops) },
  );
}

/**
 * True when `value` has the content of `state`: the same config and stops.
 * Stop ids count only when both sides carry them.
 */
function isSnapshotOf(state: InternalState, value: Gradient): boolean {
  const withIds = state.idTracked && hasUniqueIds(value.stops);
  // Sorted like the stops of every state.
  const stops = sortByPosition(value.stops.map((s) => ({ ...s, id: s.id ?? "" })));
  return isSameData(
    toPublicGradient(state.gradient, state.stops, withIds),
    toPublicGradient(value, stops, withIds),
  );
}

/** True when both are radial with the same shape, size and radius overrides. */
function hasSameRadialConfig(a: Gradient, b: Gradient): boolean {
  return (
    a.type === "radial" &&
    b.type === "radial" &&
    a.shape === b.shape &&
    a.size === b.size &&
    a.radiusPx === b.radiusPx &&
    a.radii?.x === b.radii?.x &&
    a.radii?.y === b.radii?.y
  );
}

/**
 * The states a controlled `value` can answer to, newest change first. The
 * accepted one comes last: a change that left the gradient alone matches it too.
 */
function answerCandidates(
  accepted: InternalState,
  pending: PendingChange[],
): InternalState[] {
  return [...pending.map((change) => change.state).reverse(), accepted];
}

/**
 * The radius stashes that belong to an incoming controlled `value`: those of
 * the state it is a copy of, or else of one it resembles. Null without either.
 */
function carryStashes(
  copied: InternalState | undefined,
  candidates: InternalState[],
  value: Gradient,
): RadiusStashes | null {
  const source =
    copied ??
    // The parent rewrote the stops (snapped them, say). Their identity can't
    // decide: a refused change often has the same stops as the accepted state.
    candidates.find((state) => hasSameRadialConfig(state.gradient, value)) ??
    // The parent rewrote a config (rounded a radius, say). That is never the
    // accepted one, which is last.
    candidates.slice(0, -1).find(
      ({ gradient }) =>
        gradient.type === "radial" &&
        value.type === "radial" &&
        gradient.shape === value.shape,
    );
  return source
    ? { radiiStash: source.radiiStash, radiusPxStash: source.radiusPxStash }
    : null;
}

function sortByPosition<T extends GradientStop>(stops: T[]): T[] {
  return [...stops].sort((a, b) => a.position - b.position);
}

function defaultsForType(type: GradientType): Gradient {
  if (type === "linear") return DEFAULT_LINEAR;
  if (type === "radial") return DEFAULT_RADIAL;
  return DEFAULT_CONIC;
}

// ---- Public API types -------------------------------------------------------

export interface UseGradientPickerProps {
  /**
   * Controlled gradient. Strictly controlled, like React's `<input value>`:
   * the picker shows `value` and nothing else, so an edit the parent doesn't
   * pass back is reverted on the next render.
   *
   * Store the emitted gradient synchronously, inside `onValueChange`. Debounce
   * or await side effects (saving, network), not the state update: a parent
   * that updates later loses edits, because the next one starts from the old
   * `value`.
   *
   * Pass back the emitted object itself where possible. That is how the picker
   * recognizes its own change and keeps the selection and per-stop formats on
   * the right stops; a copy is matched by stop ids or positions instead.
   */
  value?: Gradient;
  /** Initial gradient when uncontrolled. */
  defaultValue?: Gradient;
  /**
   * Fires synchronously on every edit, with the new gradient and its CSS.
   * Several edits in one event build on each other, so the last call has them
   * all. When `value` is set, update it here (see `value`).
   */
  onValueChange?: (gradient: Gradient, css: string) => void;
  /**
   * Initial display format applied to every stop on mount. Each stop
   * tracks its **own** format from then on — changing format in one
   * stop's popover (or in `<GradientPicker.StopColor>`'s FormatSwitcher,
   * which is bound to the selected stop) only updates that stop's row
   * text. Defaults to `oklch` (lossless across the full P3/Rec.2020
   * gamut stop colors can occupy).
   */
  defaultStopColorFormat?: ColorFormat;
}

export interface GradientPickerState {
  gradient: Gradient;
  stops: InternalStop[];
  selectedStopId: string;
  selectedStop: InternalStop | null;
  setGradient: (next: Gradient) => void;
  setType: (type: GradientType) => void;
  setAngle: (angleDeg: number) => void;
  /**
   * Set the start endpoint of a linear gradient (normalized 0..1 of the
   * gradient box). Promotes the gradient to "positioned" mode — when both
   * `start` and `end` are set, the gradient is treated as a line between
   * them rather than an angle-only construct. `angle` is kept in sync with
   * the derived direction. Passing `undefined` clears the override and
   * returns the gradient to the legacy angle-only behavior.
   */
  setLinearStart: (xy: { x: number; y: number } | undefined) => void;
  /** Set the end endpoint of a linear gradient. See `setLinearStart`. */
  setLinearEnd: (xy: { x: number; y: number } | undefined) => void;
  setStartAngle: (angleDeg: number) => void;
  setCenter: (xy: { x: number; y: number }) => void;
  setInterp: (interp: GradientInterp) => void;
  /**
   * Toggle the `repeating` flag on the active gradient. When true,
   * `formatGradient` emits `repeating-<type>-gradient(...)`. Stops are
   * unaffected — the stop ramp simply tiles instead of stretching to fill
   * the box.
   */
  setRepeating: (repeating: boolean) => void;
  setRadialShape: (shape: "circle" | "ellipse") => void;
  setRadialSize: (size: RadialSizeKeyword) => void;
  /**
   * Set explicit numeric radii on the active radial gradient. Each value is
   * a 0..1 fraction of the gradient box (x→width, y→height). Passing
   * `undefined` clears the explicit override and falls back to the
   * keyword-based size from `setRadialShape` / `setRadialSize`. Use this
   * for ellipse-shape radials.
   */
  setRadii: (radii: { x: number; y: number } | undefined) => void;
  /**
   * Set the explicit circle radius in absolute pixels. Only meaningful
   * when `shape === "circle"` — produces a CSS `radial-gradient(<px>px
   * at ...)` form, which is the only way to keep the gradient visually
   * circular in any consumer container (the percentage pair form always
   * implies ellipse). Passing `undefined` clears the override.
   */
  setRadiusPx: (px: number | undefined) => void;
  /**
   * Latest reported width of the visual gradient box (px). Set by
   * `<GradientPicker.Area>` via its `ResizeObserver`. Used by parts that
   * want to display radius as a percentage of the picker box (e.g. the
   * radius input on `<GradientPicker.RadiusInput>`) — they read this to
   * convert between the absolute-px storage and a friendlier % display.
   * `null` when no Area is currently mounted.
   */
  containerWidth: number | null;
  setContainerWidth: (width: number | null) => void;
  /** Select a stop. An id the gradient doesn't hold is ignored. */
  selectStop: (id: string) => void;
  addStop: (position: number, color?: OklchColor) => string;
  removeStop: (id: string) => void;
  moveStop: (id: string, position: number) => void;
  setStopColor: (id: string, color: OklchColor) => void;
  setStopHint: (id: string, hint: number | undefined) => void;
  reverseStops: () => void;
  /**
   * Per-stop display format. Each row tracks its own — changing format
   * in one stop's popover (or in `<GradientPicker.StopColor>`'s
   * FormatSwitcher, which is bound to the selected stop) only updates
   * that stop. Stops without an explicit entry fall back to
   * `defaultStopColorFormat` (default `oklch`).
   */
  getStopColorFormat: (id: string) => ColorFormat;
  setStopColorFormat: (id: string, format: ColorFormat) => void;
}

// ---- Hook ------------------------------------------------------------------

export function useGradientPicker(
  props: UseGradientPickerProps = {},
): GradientPickerState {
  const { value, defaultValue, onValueChange, defaultStopColorFormat } = props;
  const isControlled = value !== undefined;
  const fallbackFormat: ColorFormat = defaultStopColorFormat ?? "oklch";
  const [stopColorFormats, setStopColorFormats] = React.useState<
    Record<string, ColorFormat>
  >({});
  const getStopColorFormat = React.useCallback(
    (id: string): ColorFormat => stopColorFormats[id] ?? fallbackFormat,
    [stopColorFormats, fallbackFormat],
  );
  const setStopColorFormat = React.useCallback(
    (id: string, format: ColorFormat) =>
      setStopColorFormats((prev) =>
        prev[id] === format ? prev : { ...prev, [id]: format },
      ),
    [],
  );

  // Uncontrolled: the current state. Controlled: the state for the last
  // `value` the parent handed us — an edit never lands here directly, so a
  // parent that ignores `onValueChange` leaves the picker on its own value.
  const [internal, setInternal] = React.useState<InternalState>(() =>
    initialState(value ?? defaultValue ?? DEFAULT_LINEAR),
  );
  const { selectedStopId, idTracked } = internal;

  // The changes just emitted to a controlled parent, oldest first: one event
  // can make several, and the parent can accept only some. Its own state update
  // is batched with this one, so the next render sees both: either `value`
  // changed in response, or the parent rejected them all.
  const [pending, setPending] = React.useState<PendingChange[]>([]);
  // Bumped on every controlled emit. A rejected change leaves `internal`
  // untouched, and this is what still re-syncs `stateRef` afterwards.
  const [emitVersion, setEmitVersion] = React.useState(0);

  // stateRef mirrors the last committed `internal` value so setters can
  // compute and emit synchronously. `apply` also advances it immediately so
  // chained setters in one event handler each see the previous result. The
  // `emitVersion` dependency below rewinds it when the change wasn't accepted.
  const stateRef = React.useRef(internal);

  // Latest-callback ref so a fresh arrow each render doesn't re-create setters.
  const onValueChangeRef = React.useRef(onValueChange);

  React.useLayoutEffect(() => {
    stateRef.current = internal;
  }, [internal, emitVersion]);

  React.useLayoutEffect(() => {
    onValueChangeRef.current = onValueChange;
  }, [onValueChange]);

  // Sync controlled value during render (the "adjusting state during render"
  // pattern from React docs) instead of an effect. An effect would commit a
  // render with stale `internal`, then schedule a second render — children
  // would see one frame with the previous gradient. Doing the reconcile here
  // means the same render that observes a new `value` also renders with the
  // reconciled internal state.
  const [prevControlledValue, setPrevControlledValue] = React.useState<
    Gradient | undefined
  >(value);
  // One render settles a pending change either way. Kept longer, a rejected
  // change could match a later unrelated `value` and hand it the wrong ids.
  if (pending.length > 0) setPending([]);
  if (isControlled && value !== prevControlledValue) {
    setPrevControlledValue(value);
    const echoed = pending.find((change) => change.emitted === value);
    if (echoed) {
      setInternal(echoed.state);
    } else {
      // A pending change here was emitted in this same update, so `value` is
      // the parent's answer to it. Most likely that is a copy, either of a
      // change or of the old value to refuse it, and the content tells which.
      const candidates = answerCandidates(internal, pending);
      // An exact copy goes first: a change can differ from the old value only
      // in its stop ids, which the looser match skips for a parent that drops
      // them.
      const copied =
        [...pending]
          .reverse()
          .find((change) => isSameGradient(change.emitted, value))?.state ??
        (prevControlledValue && isSameGradient(prevControlledValue, value)
          ? internal
          : candidates.find((state) => isSnapshotOf(state, value)));
      const stashes = carryStashes(copied, candidates, value);
      // Otherwise the parent rewrote a change (snapped, clamped), maybe not the
      // last one. Match the emitted states first, since only they know where a
      // change moved each stop, then the accepted one.
      let matched = copied ? carryIdentity(copied, value) : null;
      for (const state of candidates) matched ??= carryIdentity(state, value);
      if (matched) {
        // With no config like it, the stashes stay with the state that matched
        // the stops.
        setInternal({ ...matched, ...stashes });
      } else {
        const next = attachIds(value);
        const prev =
          candidates.find((s) => s.stops.length === next.stops.length) ??
          internal;
        // Fresh ids orphan the selection; keep the same slot selected.
        let selected = prev.selectedStopId;
        if (!next.stops.some((s) => s.id === selected)) {
          const index = prev.stops.findIndex((s) => s.id === selected);
          const fallback =
            next.stops[Math.min(Math.max(index, 0), next.stops.length - 1)];
          if (fallback) selected = fallback.id;
        }
        setInternal({
          ...NO_STASHES,
          // An answer to an edit still carries the stashes, even when the
          // parent moved the stops (snapped them, say). A gradient from
          // elsewhere starts without any.
          ...(pending.length > 0 && stashes),
          ...next,
          selectedStopId: selected,
          idTracked: hasUniqueIds(value.stops),
        });
      }
    }
  }

  // Apply a state transition + emit in one shot. Read-modify-write through
  // stateRef so chained calls in one event handler each see the previous
  // result. Returning `prev` (or null) is a no-op signal.
  const apply = React.useCallback(
    (compute: (prev: InternalState) => Partial<InternalState> | null) => {
      const prev = stateRef.current;
      const patch = compute(prev);
      if (patch === null || patch === prev) return;
      const next: InternalState = { ...prev, ...patch };
      stateRef.current = next;
      const emitted = toPublicGradient(
        next.gradient,
        next.stops,
        next.idTracked,
      );
      if (isControlled) {
        setPending((changes) => [...changes, { emitted, state: next }]);
        setEmitVersion((version) => version + 1);
      } else {
        setInternal(next);
      }
      onValueChangeRef.current?.(emitted, formatGradient(emitted));
    },
    [isControlled],
  );

  // ---- Gradient-level setters ----------------------------------------------

  const setGradient = React.useCallback(
    // Wholesale gradient replacement invalidates per-shape stashes — the user
    // is handing us a brand-new gradient, not toggling the current one.
    // `initialState` starts without any.
    (next: Gradient) => apply(() => initialState(next)),
    [apply],
  );

  const setType = React.useCallback(
    (type: GradientType) =>
      apply((prev) => {
        if (prev.gradient.type === type) return prev;
        const cur = prev.gradient;
        return {
          ...NO_STASHES,
          gradient: {
            ...defaultsForType(type),
            interp: cur.interp,
            ...(cur.repeating ? { repeating: true } : {}),
            // Radial and conic share `center`; linear has none.
            ...(cur.type !== "linear" && type !== "linear"
              ? { center: cur.center }
              : {}),
          } as Gradient,
          stops: prev.stops,
        };
      }),
    [apply],
  );

  const setAngle = React.useCallback(
    (angleDeg: number) =>
      apply((prev) => {
        if (prev.gradient.type !== "linear") return prev;
        const cur = prev.gradient as LinearGradient;
        // Setting an angle directly clears any free-position endpoints — the
        // angle-only model can't represent both. Callers that want to
        // preserve positioned mode should `setLinearStart` / `setLinearEnd`
        // (which keep `angle` in sync with the derived direction).
        const { start: _s, end: _e, ...rest } = cur;
        const next: LinearGradient = { ...rest, angle: angleDeg };
        return { gradient: next, stops: prev.stops };
      }),
    [apply],
  );

  const setLinearStart = React.useCallback(
    (xy: { x: number; y: number } | undefined) =>
      apply((prev) => {
        if (prev.gradient.type !== "linear") return prev;
        const cur = prev.gradient as LinearGradient;
        const next: LinearGradient = xy
          ? {
              ...cur,
              start: { x: clamp01(xy.x), y: clamp01(xy.y) },
              angle: angleFromPoints(
                { x: clamp01(xy.x), y: clamp01(xy.y) },
                cur.end,
              ) ?? cur.angle,
            }
          : (() => {
              const { start: _drop, ...rest } = cur;
              return rest as LinearGradient;
            })();
        return { gradient: next, stops: prev.stops };
      }),
    [apply],
  );

  const setLinearEnd = React.useCallback(
    (xy: { x: number; y: number } | undefined) =>
      apply((prev) => {
        if (prev.gradient.type !== "linear") return prev;
        const cur = prev.gradient as LinearGradient;
        const next: LinearGradient = xy
          ? {
              ...cur,
              end: { x: clamp01(xy.x), y: clamp01(xy.y) },
              angle: angleFromPoints(
                cur.start,
                { x: clamp01(xy.x), y: clamp01(xy.y) },
              ) ?? cur.angle,
            }
          : (() => {
              const { end: _drop, ...rest } = cur;
              return rest as LinearGradient;
            })();
        return { gradient: next, stops: prev.stops };
      }),
    [apply],
  );

  const setStartAngle = React.useCallback(
    (angleDeg: number) =>
      apply((prev) => {
        if (prev.gradient.type !== "conic") return prev;
        return {
          gradient: { ...(prev.gradient as ConicGradient), startAngle: angleDeg },
          stops: prev.stops,
        };
      }),
    [apply],
  );

  const setCenter = React.useCallback(
    (xy: { x: number; y: number }) =>
      apply((prev) => {
        if (prev.gradient.type === "linear") return prev;
        return {
          gradient: {
            ...(prev.gradient as RadialGradient | ConicGradient),
            center: { x: clamp01(xy.x), y: clamp01(xy.y) },
          },
          stops: prev.stops,
        };
      }),
    [apply],
  );

  const setInterp = React.useCallback(
    (interp: GradientInterp) =>
      apply((prev) => ({
        gradient: { ...prev.gradient, interp } as Gradient,
        stops: prev.stops,
      })),
    [apply],
  );

  const setRepeating = React.useCallback(
    (repeating: boolean) =>
      apply((prev) => {
        const cur = prev.gradient;
        // Strip the flag entirely when toggled off so the gradient stays
        // structurally identical to one that never had it — keeps equality
        // checks and serialization minimal.
        if (!repeating) {
          if (!cur.repeating) return prev;
          const { repeating: _drop, ...rest } = cur;
          return { gradient: rest as Gradient, stops: prev.stops };
        }
        if (cur.repeating) return prev;
        return {
          gradient: { ...cur, repeating: true } as Gradient,
          stops: prev.stops,
        };
      }),
    [apply],
  );

  const setRadialShape = React.useCallback(
    (shape: "circle" | "ellipse") =>
      apply((prev) => {
        if (prev.gradient.type !== "radial") return prev;
        const cur = prev.gradient as RadialGradient;
        if (cur.shape === shape) return prev;
        const { radii, radiusPx, ...rest } = cur;
        if (shape === "circle") {
          const restored = prev.radiusPxStash;
          return {
            gradient: {
              ...rest,
              shape,
              ...(restored !== undefined ? { radiusPx: restored } : {}),
            },
            radiiStash: radii,
          };
        }
        const restored = prev.radiiStash;
        return {
          gradient: { ...rest, shape, ...(restored ? { radii: restored } : {}) },
          radiusPxStash: radiusPx,
        };
      }),
    [apply],
  );

  const setRadialSize = React.useCallback(
    (size: RadialSizeKeyword) =>
      apply((prev) => {
        if (prev.gradient.type !== "radial") return prev;
        const base = prev.gradient as RadialGradient;
        // The keyword form and the explicit `radii` / `radiusPx` overrides
        // are mutually exclusive at emit time — `formatGradient` reads the
        // overrides first and never falls through to `shape size`. Picking
        // a size keyword is the user explicitly opting back into the
        // keyword path, so drop the numeric overrides (and the stash) in
        // the same commit. Without this, the dropdown changes the model
        // field but the rendered CSS doesn't move.
        const { radii: _r, radiusPx: _px, ...rest } = base;
        return {
          ...NO_STASHES,
          gradient: { ...rest, size } as RadialGradient,
          stops: prev.stops,
        };
      }),
    [apply],
  );

  const setRadii = React.useCallback(
    (radii: { x: number; y: number } | undefined) =>
      apply((prev) => {
        if (prev.gradient.type !== "radial") return prev;
        const base = prev.gradient as RadialGradient;
        // Setting `radii` is the ellipse path. Three jobs:
        //   1. Clear `radiusPx` so the two override fields never coexist.
        //   2. Enforce `shape: "ellipse"` — `formatGradient` emits
        //      `ellipse <rx> <ry>` regardless of `shape` when `radii` is
        //      present, so anything else would desync the model from CSS
        //      (and from the ShapeSwitcher / radius input UI).
        //   3. If the previous shape was circle, stash its `radiusPx` so the
        //      user can flip back via ShapeSwitcher without losing it (the
        //      stash matches `setRadialShape`'s own preservation behavior).
        const radiusPxStash =
          base.shape === "circle" && base.radiusPx !== undefined
            ? base.radiusPx
            : prev.radiusPxStash;
        const { radii: _dropRadii, radiusPx: _dropPx, ...rest } = base;
        const next: RadialGradient = radii
          ? {
              ...rest,
              shape: "ellipse",
              radii: { x: Math.max(0, radii.x), y: Math.max(0, radii.y) },
            }
          : ({ ...rest, shape: "ellipse" } as RadialGradient);
        return { gradient: next, stops: prev.stops, radiusPxStash };
      }),
    [apply],
  );

  const [containerWidth, setContainerWidth] =
    React.useState<number | null>(null);

  const setRadiusPx = React.useCallback(
    (px: number | undefined) =>
      apply((prev) => {
        if (prev.gradient.type !== "radial") return prev;
        const base = prev.gradient as RadialGradient;
        // Setting `radiusPx` is the circle path. Mirror `setRadii`:
        // clear `radii`, enforce `shape: "circle"` (so the model can't
        // disagree with CSS / the radius input), and stash any previous
        // ellipse radii so ShapeSwitcher → ellipse restores them.
        const radiiStash =
          base.shape === "ellipse" && base.radii ? base.radii : prev.radiiStash;
        const { radii: _dropRadii, radiusPx: _dropPx, ...rest } = base;
        const next: RadialGradient =
          px !== undefined
            ? { ...rest, shape: "circle", radiusPx: Math.max(0, px) }
            : ({ ...rest, shape: "circle" } as RadialGradient);
        return { gradient: next, stops: prev.stops, radiiStash };
      }),
    [apply],
  );

  // ---- Stop setters --------------------------------------------------------

  const selectStop = React.useCallback(
    (id: string) => {
      // The accepted and pending states can hold different stops, so each
      // takes the selection only if it has that stop. Selecting a stop that
      // only a pending change adds (`selectStop(addStop(…))`) waits for that
      // change; selecting one it removes leaves its own selection alone.
      const select = (s: InternalState): InternalState =>
        s.selectedStopId === id || !s.stops.some((stop) => stop.id === id)
          ? s
          : { ...s, selectedStopId: id };
      stateRef.current = select(stateRef.current);
      setInternal(select);
      setPending((changes) =>
        changes.length === 0
          ? changes
          : changes.map((change) => ({
              ...change,
              state: select(change.state),
            })),
      );
    },
    [],
  );

  const addStop = React.useCallback(
    (position: number, color?: OklchColor): string => {
      const id = nextId(new Set(stateRef.current.stops.map((s) => s.id)));
      const fallback: OklchColor = { l: 0.5, c: 0, h: 0, alpha: 1 };
      apply((prev) => ({
        gradient: prev.gradient,
        stops: sortByPosition([
          ...prev.stops,
          { id, position, color: color ?? fallback },
        ]),
        selectedStopId: id,
      }));
      return id;
    },
    [apply],
  );

  const removeStop = React.useCallback(
    (id: string) => {
      apply((prev) => {
        if (prev.stops.length <= 1) return prev;
        const idx = prev.stops.findIndex((s) => s.id === id);
        if (idx === -1) return prev;
        const filtered = prev.stops.filter((s) => s.id !== id);
        return {
          gradient: prev.gradient,
          stops: filtered,
          selectedStopId: filtered[Math.min(idx, filtered.length - 1)].id,
        };
      });
    },
    [apply],
  );

  const moveStop = React.useCallback(
    (id: string, position: number) => {
      // Intentionally unclamped: on a positioned linear gradient, authored
      // positions outside 0..1 extrapolate beyond the [start, end] segment
      // (legal CSS). UI inputs clamp their own *displayed* coordinates.
      apply((prev) => {
        // Move the target stop to the end before sorting so that in a position
        // tie it sorts after existing stops at that position (stable sort).
        const others = prev.stops.filter((s) => s.id !== id);
        const moved = prev.stops.find((s) => s.id === id);
        if (!moved) return prev;
        return {
          gradient: prev.gradient,
          stops: sortByPosition([...others, { ...moved, position }]),
        };
      });
    },
    [apply],
  );

  const setStopColor = React.useCallback(
    (id: string, color: OklchColor) =>
      apply((prev) => ({
        gradient: prev.gradient,
        stops: prev.stops.map((s) => (s.id === id ? { ...s, color } : s)),
      })),
    [apply],
  );

  const setStopHint = React.useCallback(
    (id: string, hint: number | undefined) =>
      apply((prev) => ({
        gradient: prev.gradient,
        stops: prev.stops.map((s) => (s.id === id ? { ...s, hint } : s)),
      })),
    [apply],
  );

  const reverseStops = React.useCallback(
    () =>
      apply((prev) => {
        if (prev.stops.length < 2) return prev;
        // Mirror each stop's position around 0.5 so the visual order flips
        // while ids stay attached to their colors. A hint lives on the stop
        // that *follows* its segment, so after the flip the mirrored hint
        // must move to the segment's other stop (the one that follows in
        // the new order) — keeping it in place would strand it on a stop
        // that now leads, where formatStops silently drops it.
        const movedHints = new Map<string, number>();
        prev.stops.forEach((s, i) => {
          if (s.hint !== undefined && i > 0) {
            movedHints.set(prev.stops[i - 1].id, 1 - s.hint);
          }
        });
        // Reverse the array before sorting: sortByPosition is stable, so
        // stops sharing a position (hard stops) keep their incoming order.
        // Mirroring positions alone would leave tied stops un-flipped and
        // turn `A A B B` bands into `B A B A` blends.
        const flipped = [...prev.stops].reverse().map((s) => ({
          ...s,
          position: 1 - s.position,
          hint: movedHints.get(s.id),
        }));
        return { gradient: prev.gradient, stops: sortByPosition(flipped) };
      }),
    [apply],
  );

  // ---- Derived values ------------------------------------------------------

  const selectedStop = React.useMemo(
    () => internal.stops.find((s) => s.id === selectedStopId) ?? null,
    [internal.stops, selectedStopId],
  );

  const cleanGradient = React.useMemo(
    () => toPublicGradient(internal.gradient, internal.stops, idTracked),
    [idTracked, internal.gradient, internal.stops],
  );

  return {
    gradient: cleanGradient,
    stops: internal.stops,
    selectedStopId,
    selectedStop,
    setGradient,
    setType,
    setAngle,
    setLinearStart,
    setLinearEnd,
    setStartAngle,
    setCenter,
    setInterp,
    setRepeating,
    setRadialShape,
    setRadialSize,
    setRadii,
    setRadiusPx,
    containerWidth,
    setContainerWidth,
    selectStop,
    addStop,
    removeStop,
    moveStop,
    setStopColor,
    setStopHint,
    reverseStops,
    getStopColorFormat,
    setStopColorFormat,
  };
}
