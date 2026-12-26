"use client";

import * as React from "react";
import { useColorPickerContext } from "../context";
import { cn } from "@/lib/utils";
import { composeHandlers } from "./consumer-props";
import { FieldInput, FieldShell } from "./field";

export interface CssInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    "value" | "onChange"
  > {}

export const CssInput = React.forwardRef<HTMLInputElement, CssInputProps>(
  function CssInput({ className, onBlur, onKeyDown, ...rest }, ref) {
    const { formatted, setFromString } = useColorPickerContext();
    // Sync draft when canonical value changes externally (slider drags etc.)
    // via in-render adjustment — no useEffect needed.
    const [draft, setDraft] = React.useState(formatted);
    const [prevFormatted, setPrevFormatted] = React.useState(formatted);
    const [error, setError] = React.useState(false);
    // Commit only after an edit: re-parsing the formatted string on a bare
    // focus/blur would clip a wide-gamut color to the active format.
    const [dirty, setDirty] = React.useState(false);
    if (formatted !== prevFormatted) {
      setPrevFormatted(formatted);
      setDraft(formatted);
      setError(false);
      setDirty(false);
    }

    const commit = (value: string) => {
      if (!dirty) return;
      const ok = setFromString(value.trim());
      setError(!ok);
      setDirty(false);
      // Snap back to the canonical text: a rejected edit leaves it unchanged,
      // so the sync above never runs. Unparseable text stays, to be corrected.
      if (ok) setDraft(formatted);
    };

    return (
      <FieldShell
        data-slot="color-picker-input"
        className={cn("w-full", className)}
      >
        <FieldInput
          ref={ref}
          value={draft}
          aria-invalid={error || undefined}
          aria-label="Color value"
          onChange={(e) => {
            setDraft(e.target.value);
            setError(false);
            setDirty(true);
          }}
          onBlur={composeHandlers(onBlur, (e) => commit(e.target.value))}
          onKeyDown={composeHandlers(onKeyDown, (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit(e.currentTarget.value);
            } else if (e.key === "Escape") {
              setDraft(formatted);
              setError(false);
              setDirty(false);
            }
          })}
          className={cn(
            "flex-1 px-2 text-left",
            error && "text-destructive",
          )}
          {...rest}
        />
      </FieldShell>
    );
  },
);
