"use client";

import * as React from "react";
import { Plus, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  useGradientPickerContext,
  useGradientStopEditor,
} from "../../contexts/gradient";
import {
  projectStopPosition,
  reverseProjectStopPosition,
} from "../../lib/gradient";
import {
  focusNeighborRow,
  insertStopAfterSelected,
  isEventFromRowControl,
  stopListKeyNav,
} from "./stop-list-shared";
import { formatColor, parseColor } from "../../lib/color";
import { CHECKERBOARD_SM } from "../../lib/constants";
import {
  FieldDraftInput,
  FieldInput,
  FieldInputGroup,
  FieldShell,
  FieldSuffix,
} from "../field";

export interface StopListProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * Render a trailing "+ Add stop" row that inserts a new stop in the
   * largest gap between adjacent stops, sampling the gradient's existing
   * ramp at that position so the new color blends in. Defaults to `true`.
   * Set `false` to hide it when `<GradientPicker.Bar>` (the canonical
   * add-stop UI) is visible and the trailing row would be redundant.
   */
  showAddStop?: boolean;
}

export const StopList = React.forwardRef<HTMLDivElement, StopListProps>(
  function StopList(
    {
      className,
      showAddStop = true,
      "aria-label": ariaLabel = "Gradient stops",
      "aria-labelledby": ariaLabelledBy,
      ...rest
    },
    ref,
  ) {
  const ctx = useGradientPickerContext();
  // Each row mounts its own copy of the injected stop editor (bound to that
  // row's stop) so opening any popover edits the right stop directly — no
  // need for a list-wide ColorPicker context.
  // Mirror the Bar's projection: when the gradient is a positioned linear,
  // show + edit the *visible* position so this list matches what the user
  // sees in the Area and Bar. Authored positions still live in 0..1 of the
  // [start, end] segment; we convert at the edges.
  const linear = ctx.gradient.type === "linear" ? ctx.gradient : null;
  const start = linear?.start;
  const end = linear?.end;
  const toDisplay = (authored: number) =>
    projectStopPosition(authored, start, end);
  const fromDisplay = (displayed: number) =>
    reverseProjectStopPosition(displayed, start, end);

  const handleAddStop = () => {
    const { position, color } = insertStopAfterSelected(
      ctx.stops,
      ctx.selectedStopId,
    );
    const id = ctx.addStop(position, color);
    ctx.selectStop(id);
  };
  return (
    <div
      ref={ref}
      data-slot="gradient-stop-list"
      className={cn("flex flex-col gap-1", className)}
      {...rest}
    >
      {/* A grid rather than a listbox: the rows hold real controls, and an
          option's children are presentational to assistive tech. The Add
          button stays outside because a grid may only own rows. `gap:inherit`
          keeps a consumer's `gap-*` on the root spacing the rows too. */}
      <div
        role="grid"
        aria-label={ariaLabelledBy ? undefined : ariaLabel}
        aria-labelledby={ariaLabelledBy}
        onKeyDown={stopListKeyNav}
        className="flex flex-col [gap:inherit]"
      >
        {ctx.stops.map((s) => {
          const selected = s.id === ctx.selectedStopId;
          return (
            <StopRow
              key={s.id}
              stop={s}
              selected={selected}
              toDisplay={toDisplay}
              fromDisplay={fromDisplay}
              formatted={formatColor(s.color, ctx.getStopColorFormat(s.id))}
            />
          );
        })}
      </div>
      {showAddStop && (
        <Button
          type="button"
          variant="outline"
          onClick={handleAddStop}
          aria-label="Add stop"
          className="h-8 cursor-pointer font-mono text-xs tracking-wide shadow-xs"
        >
          <Plus aria-hidden className="size-3.5" />
          Add stop
        </Button>
      )}
    </div>
  );
});

function StopRow({
  stop: s,
  selected,
  toDisplay,
  fromDisplay,
  formatted,
}: {
  stop: ReturnType<typeof useGradientPickerContext>["stops"][number];
  selected: boolean;
  toDisplay: (n: number) => number;
  fromDisplay: (n: number) => number;
  formatted: string;
}) {
  const ctx = useGradientPickerContext();
  // Same slot the Bar uses: the editor's UI dialect ships per variant and is
  // injected by the barrel, so this list stays importable from either tree
  // without dragging one dialect's primitives in.
  const stopEditor = useGradientStopEditor();
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(formatted);
  const focusedRef = React.useRef(false);
  // Escape reverts by blurring, and that blur would otherwise commit the
  // still-typed DOM value — the reverted draft hasn't rendered yet.
  const cancelBlurCommitRef = React.useRef(false);
  // Commit only after an edit: re-parsing the formatted text on a bare
  // focus/blur would clip a wide-gamut stop to its sRGB hex.
  const dirtyRef = React.useRef(false);
  React.useEffect(() => {
    if (!focusedRef.current) setDraft(formatted);
  }, [formatted]);
  const commitDraft = (raw: string) => {
    if (dirtyRef.current) {
      dirtyRef.current = false;
      const parsed = parseColor(raw.trim());
      if (parsed) ctx.setStopColor(s.id, parsed);
    }
    // Always snap back to the canonical text. An accepted edit changes
    // `formatted` and the effect above re-seeds from it; when it doesn't
    // change (rejected, unparseable, or an external update the focused field
    // skipped) nothing else would clear the stale draft.
    setDraft(formatted);
  };
  const swatch = (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        ctx.selectStop(s.id);
        setOpen((o) => !o);
      }}
      aria-label="Edit stop color"
      style={{
        backgroundImage: `linear-gradient(${formatColor(s.color, "oklch")}, ${formatColor(s.color, "oklch")}), ${CHECKERBOARD_SM}`,
        backgroundSize: "auto, 6px 6px",
      }}
      className="size-7 shrink-0 rounded-xs border border-border outline-none transition-shadow hover:ring-2 hover:ring-ring focus-visible:ring-2 focus-visible:ring-ring"
    />
  );
  return (
    <div
      role="row"
      aria-selected={selected}
      tabIndex={selected ? 0 : -1}
      data-selected={selected}
      onClick={() => ctx.selectStop(s.id)}
      onKeyDown={(e) => {
        // Only when the row itself is focused — keys typed into the
        // nested inputs (e.g. Backspace while editing the color text) must
        // never trigger row shortcuts.
        if (isEventFromRowControl(e)) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          ctx.selectStop(s.id);
        } else if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          // Focus the neighbor before removal so focus stays in the list.
          focusNeighborRow(e.currentTarget);
          ctx.removeStop(s.id);
        }
      }}
      className={cn(
        "flex cursor-pointer items-center gap-2 rounded-md border p-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "border-foreground" : "border-border",
      )}
    >
      <div role="gridcell" className="flex shrink-0">
        {stopEditor
          ? stopEditor({
              stopId: s.id,
              open,
              onOpenChange: setOpen,
              children: swatch,
            })
          : swatch}
      </div>
      <FieldShell role="gridcell" className="h-7 w-fit">
        <FieldInputGroup>
          <span className="sr-only">Stop position</span>
          <FieldDraftInput
            inputMode="decimal"
            nudge={1}
            value={String(Math.round(toDisplay(s.position) * 100))}
            onCommit={(raw) => {
              const v = parseFloat(raw);
              // Clamp the typed *displayed* percent to the track; moveStop
              // itself no longer clamps (extrapolated stops are legal).
              if (Number.isFinite(v))
                ctx.moveStop(
                  s.id,
                  fromDisplay(Math.max(0, Math.min(1, v / 100))),
                );
            }}
            aria-label="Stop position"
            className="w-10"
          />
          <FieldSuffix>%</FieldSuffix>
        </FieldInputGroup>
      </FieldShell>
      <FieldShell role="gridcell" className="h-7 min-w-0 flex-1">
        <FieldInputGroup>
          <span className="sr-only">Stop color (paste hex / css)</span>
          <FieldInput
            value={draft}
            spellCheck={false}
            onFocus={() => {
              focusedRef.current = true;
            }}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => {
              setDraft(e.target.value);
              dirtyRef.current = true;
            }}
            onBlur={(e) => {
              focusedRef.current = false;
              if (cancelBlurCommitRef.current) {
                cancelBlurCommitRef.current = false;
                return;
              }
              commitDraft(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commitDraft((e.target as HTMLInputElement).value);
                (e.target as HTMLInputElement).blur();
              } else if (e.key === "Escape") {
                e.preventDefault();
                setDraft(formatted);
                dirtyRef.current = false;
                cancelBlurCommitRef.current = true;
                (e.target as HTMLInputElement).blur();
              }
            }}
            aria-label="Stop color value"
            className="text-left"
          />
        </FieldInputGroup>
      </FieldShell>
      <div role="gridcell" className="flex shrink-0">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            const row = e.currentTarget.closest<HTMLElement>('[role="row"]');
            if (row) focusNeighborRow(row);
            ctx.removeStop(s.id);
          }}
          disabled={ctx.stops.length <= 1}
          className="inline-flex size-7 items-center justify-center rounded-md border border-input text-muted-foreground shadow-xs hover:text-foreground disabled:opacity-30"
          aria-label="Remove stop"
        >
          <Minus className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
