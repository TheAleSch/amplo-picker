"use client";

import * as React from "react";
import { Tabs } from "@base-ui/react/tabs";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

type PackageManager = "pnpm" | "yarn" | "npm" | "bun";

const COMMANDS: Record<PackageManager, (url: string) => string> = {
  pnpm: (url) => `pnpm dlx shadcn@latest add ${url}`,
  yarn: (url) => `yarn dlx shadcn@latest add ${url}`,
  npm: (url) => `npx shadcn@latest add ${url}`,
  bun: (url) => `bunx shadcn@latest add ${url}`,
};

const TABS: PackageManager[] = ["pnpm", "yarn", "npm", "bun"];

export interface InstallTabsProps {
  url: string;
  title?: string | null;
  description?: string | null;
  className?: string;
}

export function InstallTabs({
  url,
  title,
  description,
  className,
}: InstallTabsProps) {
  const [active, setActive] = React.useState<PackageManager>("pnpm");
  const [copied, setCopied] = React.useState(false);
  const command = COMMANDS[active](url);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard API unavailable / blocked — silent no-op
    }
  };

  return (
    <Tabs.Root
      value={active}
      onValueChange={setActive}
      className={cn(
        "rounded-xl border border-border bg-card text-card-foreground shadow-sm",
        className,
      )}
    >
      {(title || description) && (
        <div className="flex flex-col gap-1 px-5 pt-4 pb-3">
          {title && <h3 className="text-base font-semibold">{title}</h3>}
          {description && (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </div>
      )}

      <Tabs.List
        activateOnFocus
        aria-label="Package manager"
        className={cn(
          "flex items-center gap-4 px-5",
          (title || description) && "border-t border-border",
        )}
      >
        {TABS.map((pm) => {
          const isActive = pm === active;
          return (
            <Tabs.Tab
              key={pm}
              value={pm}
              className={cn(
                "relative -mb-px py-2.5 font-mono text-xs outline-none transition-colors",
                "focus-visible:ring-2 focus-visible:ring-ring rounded-sm",
                isActive
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {pm}
              {/* Active underline. -bottom-px so it overlaps the container's
                  bottom border instead of sitting below it. */}
              {isActive && (
                <span
                  aria-hidden
                  className="absolute -bottom-px left-0 right-0 h-0.5 bg-foreground"
                />
              )}
            </Tabs.Tab>
          );
        })}
      </Tabs.List>

      {TABS.map((pm) => (
        <Tabs.Panel
          key={pm}
          value={pm}
          className="flex items-center gap-3 rounded-b-xl border-t border-border px-5 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <code className="flex-1 overflow-x-auto whitespace-nowrap font-mono text-sm text-foreground">
            <span className="select-none text-muted-foreground">$ </span>
            {command}
          </code>
          <button
            type="button"
            onClick={copy}
            aria-label={copied ? "Copied" : "Copy command"}
            title={copied ? "Copied" : "Copy command"}
            className={cn(
              "inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-background outline-none transition-colors",
              "hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring",
            )}
          >
            {copied ? (
              <Check className="size-4 text-emerald-500" />
            ) : (
              <Copy className="size-4" />
            )}
          </button>
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  );
}
