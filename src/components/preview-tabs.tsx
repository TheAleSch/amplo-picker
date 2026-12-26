"use client";

import * as React from "react";
import { Tabs } from "@base-ui/react/tabs";
import { CodeBlock } from "@/components/code-block";
import { cn } from "@/lib/utils";

type View = "preview" | "code";

const PANEL_FOCUS =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring";

export interface PreviewTabsProps {
  preview: React.ReactNode;
  code: string;
  /** Outer container class — bg, padding, etc. */
  className?: string;
  /** Inner preview-pane class — useful for overriding min-height or alignment. */
  previewClassName?: string;
}

/**
 * shadcn-style "Preview / Code" tabs for component examples. Defaults to the
 * Preview tab; mounting both panes upfront would render every demo
 * concurrently, so the code pane is gated behind selection.
 */
export function PreviewTabs({
  preview,
  code,
  className,
  previewClassName,
}: PreviewTabsProps) {
  const [tab, setTab] = React.useState<View>("preview");

  return (
    <Tabs.Root
      value={tab}
      onValueChange={setTab}
      className={cn("flex flex-col gap-2", className)}
    >
      <Tabs.List
        activateOnFocus
        aria-label="Example view"
        className="flex items-center gap-4 border-b border-border"
      >
        <Tab value="preview" active={tab === "preview"}>
          Preview
        </Tab>
        <Tab value="code" active={tab === "code"}>
          Code
        </Tab>
      </Tabs.List>

      {/* keepMounted: the demo's state survives a trip to the Code tab. */}
      <Tabs.Panel
        value="preview"
        keepMounted
        className={cn(
          PANEL_FOCUS,
          "flex min-h-[360px] items-center justify-center rounded-lg border border-border bg-background p-8",
          previewClassName,
        )}
      >
        {preview}
      </Tabs.Panel>

      <Tabs.Panel value="code" className={cn(PANEL_FOCUS, "rounded-md")}>
        <CodeBlock code={code} />
      </Tabs.Panel>
    </Tabs.Root>
  );
}

function Tab({
  value,
  active,
  children,
}: {
  value: View;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Tabs.Tab
      value={value}
      className={cn(
        "relative -mb-px py-2 text-sm font-medium outline-none transition-colors",
        "focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? "text-foreground"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
      {active && (
        <span
          aria-hidden
          className="absolute -bottom-px left-0 right-0 h-0.5 bg-foreground"
        />
      )}
    </Tabs.Tab>
  );
}
