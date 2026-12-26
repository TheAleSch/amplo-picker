"use client";

import * as React from "react";
import Link from "next/link";
import { ColorPicker } from "@/registry/new-york/ui/fill-picker/color-picker";
import {
  GradientPicker,
  FillPicker,
  DEFAULT_LINEAR,
  formatGradient,
  formatFill,
  BUILTIN_GRADIENT_PRESETS,
  type Gradient,
  type Fill,
} from "@/registry/new-york/ui/fill-picker/fill-picker";
import { ColorPickerBase } from "@/registry/new-york/ui/fill-picker-base/color-picker";
import { GradientPickerBase } from "@/registry/new-york/ui/fill-picker-base/gradient";
import { FillPickerBase } from "@/registry/new-york/ui/fill-picker-base/fill";
import { parseColor, formatColor } from "@/registry/new-york/ui/fill-picker/lib/color";
import type {
  ColorFormat,
  OklchColor,
} from "@/registry/new-york/ui/fill-picker/lib/types";
import { COLOR_FORMATS } from "@/registry/new-york/ui/fill-picker/lib/constants";
import { CodeBlock } from "@/components/code-block";
import { CopyForAi } from "@/components/copy-for-ai";
import { cn } from "@/lib/utils";

const ALL_FORMATS = COLOR_FORMATS;

type AreaMode = "oklch-cl" | "hsv-sv" | "oklch-hc";

const AREA_MODES: Array<{ value: AreaMode; label: string; hint: string }> = [
  {
    value: "oklch-cl",
    label: "oklch-cl",
    hint: "OKLCH lightness on Y. Pair with Hue.",
  },
  {
    value: "hsv-sv",
    label: "hsv-sv",
    hint: "HSV-style value, Photoshop-feeling. Pair with Hue.",
  },
  {
    value: "oklch-hc",
    label: "oklch-hc",
    hint: "Hue × chroma. Pair with Lightness.",
  },
];

type PartKey =
  | "area"
  | "hue"
  | "chroma"
  | "lightness"
  | "alpha"
  | "preview"
  | "channelInput"
  | "input"
  | "formatSwitcher"
  | "swatches"
  | "gamutBadge"
  | "contrastReadout"
  | "eyeDropper";

type PartsState = Record<PartKey, boolean>;

type GradientPartKey =
  | "typeSwitcher"
  | "bar"
  | "area"
  | "shapeSwitcher"
  | "positionGroup"
  | "positionPad"
  | "positionInput"
  | "angleGroup"
  | "anglePad"
  | "angleInput"
  | "radiusInput"
  | "ellipseRadiiInput"
  | "radialSizeSelect"
  | "stopList"
  | "stopColor"
  | "stopSwatches"
  | "interpSwitcher"
  | "presets"
  | "cssInput"
  | "reverseStops"
  | "repeatingToggle";

type GradientPartsState = Record<GradientPartKey, boolean>;

const GRADIENT_PARTS_DEFAULT: GradientPartsState = {
  typeSwitcher: true,
  reverseStops: true,
  repeatingToggle: false,
  bar: true,
  area: true,
  shapeSwitcher: true,
  positionGroup: true,
  positionPad: true,
  positionInput: true,
  angleGroup: true,
  anglePad: true,
  angleInput: true,
  radiusInput: true,
  ellipseRadiiInput: false,
  radialSizeSelect: false,
  stopList: true,
  stopColor: true,
  stopSwatches: false,
  interpSwitcher: false,
  presets: true,
  cssInput: false,
};

type GradientCheckbox = { key: GradientPartKey; label: string };
type GradientCluster =
  // Plain visual section: header label + divider, no parent toggle.
  | { kind: "section"; id: string; label: string; items: GradientCheckbox[] }
  // Parent toggle gates its children — children hide entirely when off.
  | { kind: "group"; key: GradientPartKey; label: string; items: GradientCheckbox[] };

const GRADIENT_CLUSTERS: GradientCluster[] = [
  {
    kind: "section",
    id: "header",
    label: "Header",
    items: [
      { key: "typeSwitcher", label: "TypeSwitcher" },
      { key: "reverseStops", label: "ReverseStops" },
      { key: "repeatingToggle", label: "RepeatingToggle" },
      { key: "shapeSwitcher", label: "ShapeSwitcher" },
    ],
  },
  {
    kind: "section",
    id: "surface",
    label: "Surface",
    items: [
      { key: "bar", label: "Bar" },
      { key: "area", label: "Area" },
    ],
  },
  {
    kind: "group",
    key: "positionGroup",
    label: "Position group",
    items: [
      { key: "positionPad", label: "PositionPad" },
      { key: "positionInput", label: "PositionInput" },
      { key: "radiusInput", label: "RadiusInput" },
      { key: "ellipseRadiiInput", label: "EllipseRadiiInput" },
    ],
  },
  {
    kind: "group",
    key: "angleGroup",
    label: "Angle group",
    items: [
      { key: "anglePad", label: "AnglePad" },
      { key: "angleInput", label: "AngleInput" },
    ],
  },
  {
    kind: "section",
    id: "stops",
    label: "Stops",
    items: [
      { key: "stopList", label: "StopList" },
      { key: "stopColor", label: "StopColor" },
      { key: "stopSwatches", label: "StopColor.Swatches" },
    ],
  },
  {
    kind: "section",
    id: "misc",
    label: "Misc",
    items: [
      { key: "radialSizeSelect", label: "RadialSizeSelect" },
      { key: "interpSwitcher", label: "InterpSwitcher" },
      { key: "presets", label: "Presets" },
      { key: "cssInput", label: "CssInput" },
    ],
  },
];

const ALL_OFF: PartsState = {
  area: false,
  hue: false,
  chroma: false,
  lightness: false,
  alpha: false,
  preview: false,
  channelInput: false,
  input: false,
  formatSwitcher: false,
  swatches: false,
  gamutBadge: false,
  contrastReadout: false,
  eyeDropper: false,
};

interface VariantOverrides {
  areaMode?: AreaMode;
  defaultFormat?: ColorFormat;
  channelShowFormat?: boolean;
  gamutShowLabel?: boolean;
  contrastShowLabel?: boolean;
  contrastShowValue?: boolean;
  contrastShowBadges?: boolean;
  /** Render the format+eyedropper row AFTER the channel input instead of before. */
  formatRowAfterChannel?: boolean;
  /** Render the eyedropper inline to the LEFT of the slider stack (Figma-style). */
  eyedropperBesideSliders?: boolean;
  /** Override the picker container max width (px). Defaults to DEFAULT_MAX_WIDTH. */
  maxWidth?: number;
  /** Override the Area part height (px). Falls back to the Area default when undefined. */
  areaHeight?: number;
}

const DEFAULT_MAX_WIDTH = 320;

const VARIANTS: Array<{
  name: string;
  hint: string;
  parts: PartsState;
} & VariantOverrides> = [
  {
    name: "Canonical",
    hint: "Mirrors the home hero: gamut + contrast on top, area, sliders, format/eyedropper, channel input, swatches.",
    areaMode: "oklch-cl",
    defaultFormat: "p3",
    channelShowFormat: false,
    gamutShowLabel: false,
    contrastShowLabel: false,
    contrastShowValue: false,
    contrastShowBadges: true,
    parts: {
      ...ALL_OFF,
      area: true,
      hue: true,
      alpha: true,
      formatSwitcher: true,
      eyeDropper: true,
      channelInput: true,
      gamutBadge: true,
      contrastReadout: true,
      swatches: true,
    },
  },
  {
    name: "Compact",
    hint: "Area + sliders + channel input — no swatches, no a11y readout.",
    parts: {
      ...ALL_OFF,
      area: true,
      hue: true,
      alpha: true,
      channelInput: true,
    },
  },
  {
    name: "Minimal",
    hint: "Area + hue. Smallest still-useful picker.",
    parts: { ...ALL_OFF, area: true, hue: true },
  },
  {
    name: "Sliders only",
    hint: "Hue/lightness/alpha + channel input. No 2D area.",
    parts: {
      ...ALL_OFF,
      hue: true,
      lightness: true,
      alpha: true,
      channelInput: true,
    },
  },
  {
    name: "Area only",
    hint: "Just the 2D canvas — pair with your own slider/input UI.",
    parts: { ...ALL_OFF, area: true },
  },
  {
    name: "Framer",
    hint: "Area + hue/alpha + numeric channels, then format dropdown + eyedropper underneath. Mirrors Framer's color popover.",
    areaMode: "hsv-sv",
    areaHeight: 140,
    maxWidth: 260,
    channelShowFormat: false,
    formatRowAfterChannel: true,
    parts: {
      ...ALL_OFF,
      area: true,
      hue: true,
      alpha: true,
      channelInput: true,
      formatSwitcher: true,
      eyeDropper: true,
    },
  },
  {
    name: "Figma",
    hint: "Contrast on top, area, eyedropper beside hue + alpha rail, format inline with channels. Mirrors Figma's color popover.",
    areaMode: "hsv-sv",
    channelShowFormat: true,
    eyedropperBesideSliders: true,
    maxWidth: 240,
    areaHeight: 216,
    parts: {
      ...ALL_OFF,
      contrastReadout: true,
      area: true,
      hue: true,
      alpha: true,
      eyeDropper: true,
      channelInput: true,
    },
  },
  {
    name: "Chroma × hue",
    hint: "areaMode='oklch-hc' puts hue + chroma on the canvas, so swap the Hue slider for a Lightness slider. Mirrors the docs sample.",
    areaMode: "oklch-hc",
    channelShowFormat: false,
    parts: {
      ...ALL_OFF,
      gamutBadge: true,
      contrastReadout: true,
      area: true,
      lightness: true,
      alpha: true,
      formatSwitcher: true,
      eyeDropper: true,
      channelInput: true,
    },
  },
  {
    name: "A11y review",
    hint: "Area + sliders + WCAG/APCA readout. Use when contrast is the main job.",
    parts: {
      ...ALL_OFF,
      area: true,
      hue: true,
      alpha: true,
      gamutBadge: true,
      contrastReadout: true,
    },
  },
];

const PARTS: Array<{ key: PartKey; label: string }> = [
  { key: "area", label: "Area" },
  { key: "hue", label: "Hue" },
  { key: "chroma", label: "Chroma" },
  { key: "lightness", label: "Lightness" },
  { key: "alpha", label: "Alpha" },
  { key: "preview", label: "Preview" },
  { key: "channelInput", label: "ChannelInput" },
  { key: "input", label: "CssInput" },
  { key: "formatSwitcher", label: "FormatSwitcher" },
  { key: "swatches", label: "Swatches" },
  { key: "gamutBadge", label: "GamutBadge" },
  { key: "contrastReadout", label: "ContrastReadout" },
  { key: "eyeDropper", label: "EyeDropper" },
];

export default function PlaygroundPage() {
  const [color, setColor] = React.useState<OklchColor>(
    () => parseColor("#2a2a2a")!,
  );
  const [activeFormat, setActiveFormat] = React.useState<ColorFormat>("p3");
  const bg = React.useMemo(
    () => formatColor(color, activeFormat),
    [color, activeFormat],
  );
  const [areaMode, setAreaMode] = React.useState<AreaMode>("oklch-cl");
  const [formats, setFormats] = React.useState<ColorFormat[]>([...ALL_FORMATS]);
  const [defaultFormat, setDefaultFormat] = React.useState<ColorFormat>("p3");
  const [showWarningLines, setShowWarningLines] = React.useState(true);
  const [softProof, setSoftProof] = React.useState(false);
  // Initial display knob state mirrors VARIANTS[0] (Canonical = Hero) so the
  // first paint matches the active variant tab.
  const [showChannelFormat, setShowChannelFormat] = React.useState(
    VARIANTS[0].channelShowFormat ?? true,
  );
  const [contrastMetrics, setContrastMetrics] = React.useState<("wcag" | "apca")[]>(
    ["wcag", "apca"],
  );
  const [contrastShowLabel, setContrastShowLabel] = React.useState(
    VARIANTS[0].contrastShowLabel ?? true,
  );
  const [contrastShowValue, setContrastShowValue] = React.useState(
    VARIANTS[0].contrastShowValue ?? true,
  );
  const [contrastShowBadges, setContrastShowBadges] = React.useState(
    VARIANTS[0].contrastShowBadges ?? true,
  );
  const [gamutShowLabel, setGamutShowLabel] = React.useState(
    VARIANTS[0].gamutShowLabel ?? false,
  );
  const [savedSwatches, setSavedSwatches] = React.useState<string[]>([]);
  const [formatRowAfterChannel, setFormatRowAfterChannel] = React.useState(
    VARIANTS[0].formatRowAfterChannel ?? false,
  );
  const [eyedropperBesideSliders, setEyedropperBesideSliders] = React.useState(
    VARIANTS[0].eyedropperBesideSliders ?? false,
  );
  const [parts, setParts] = React.useState<PartsState>(VARIANTS[0].parts);
  const [containerMaxWidth, setContainerMaxWidth] = React.useState<number | undefined>(
    VARIANTS[0].maxWidth,
  );
  const [areaHeight, setAreaHeight] = React.useState<number | undefined>(
    VARIANTS[0].areaHeight,
  );
  const [fillMode, setFillMode] = React.useState<"color" | "gradient" | "fill">(
    "color",
  );
  // Base UI is the default variant for every demo (Solid, Gradient,
  // Fill) — same posture as the docs at /docs and the hero switcher.
  const [uiVariant, setUiVariant] = React.useState<"base" | "radix">("base");
  const [gradientParts, setGradientParts] = React.useState<GradientPartsState>(
    GRADIENT_PARTS_DEFAULT,
  );
  const toggleGradientPart = (k: GradientPartKey) =>
    setGradientParts((p) => ({ ...p, [k]: !p[k] }));
  const [gradient, setGradient] = React.useState<Gradient>(DEFAULT_LINEAR);
  const [savedGradients, setSavedGradients] = React.useState<string[]>([]);
  const addGradientPreset = React.useCallback((_g: Gradient, css: string) => {
    setSavedGradients((prev) => (prev.includes(css) ? prev : [...prev, css]));
  }, []);
  const gradientPresets = React.useMemo(
    () => [...BUILTIN_GRADIENT_PRESETS, ...savedGradients],
    [savedGradients],
  );
  const [fill, setFill] = React.useState<Fill>(() => ({
    kind: "color",
    color: parseColor("oklch(0.7 0.18 30)")!,
  }));
  const gradientCss = React.useMemo(() => formatGradient(gradient), [gradient]);
  const fillCss = React.useMemo(() => formatFill(fill), [fill]);
  const previewBg =
    fillMode === "gradient" ? gradientCss : fillMode === "fill" ? fillCss : bg;

  const toggleFormat = (f: ColorFormat) => {
    setFormats((prev) => {
      if (prev.includes(f)) {
        // Keep at least one format selected — empty array would break the picker.
        return prev.length > 1 ? prev.filter((x) => x !== f) : prev;
      }
      return [...prev, f].sort(
        (a, b) => ALL_FORMATS.indexOf(a) - ALL_FORMATS.indexOf(b),
      );
    });
  };

  const togglePart = (k: PartKey) =>
    setParts((p) => ({ ...p, [k]: !p[k] }));

  const code = React.useMemo(
    () =>
      buildSnippet({
        areaMode,
        formats,
        defaultFormat,
        showWarningLines,
        softProof,
        showChannelFormat,
        contrastMetrics,
        contrastShowLabel,
        contrastShowValue,
        contrastShowBadges,
        gamutShowLabel,
        formatRowAfterChannel,
        eyedropperBesideSliders,
        bg,
        parts,
      }),
    [
      areaMode,
      formats,
      defaultFormat,
      showWarningLines,
      softProof,
      showChannelFormat,
      contrastMetrics,
      contrastShowLabel,
      contrastShowValue,
      contrastShowBadges,
      gamutShowLabel,
      formatRowAfterChannel,
      eyedropperBesideSliders,
      bg,
      parts,
    ],
  );

  // The snippet for whichever tab is showing. Single source of truth: it feeds both the
  // CodeBlock and the "Copy for AI" prompt, so the two can't drift into disagreeing about
  // what the user built.
  const activeSnippet = React.useMemo(() => {
    if (fillMode === "color") return code;
    if (fillMode === "gradient")
      return `${buildGradientSnippet(gradientParts, uiVariant)}\n\n/* Output CSS */\n${gradientCss}`;
    return `${buildFillSnippet(gradientParts)}\n\n/* Output CSS */\n${fillCss}`;
  }, [fillMode, code, gradientParts, uiVariant, gradientCss, fillCss]);

  // Both variants expose the identical namespace; the Base UI objects are
  // structurally compatible with the Radix ones (verified), so the casts
  // are safe. The toggle drives all three demos: Solid, Gradient, Fill.
  const CP = (uiVariant === "base"
    ? (ColorPickerBase as unknown as typeof ColorPicker)
    : ColorPicker) as typeof ColorPicker;
  const GP = (uiVariant === "base"
    ? (GradientPickerBase as unknown as typeof GradientPicker)
    : GradientPicker) as typeof GradientPicker;
  const FP = (uiVariant === "base"
    ? (FillPickerBase as unknown as typeof FillPicker)
    : FillPicker) as typeof FillPicker;
  const CPg = CP;

  return (
    // w-full is load-bearing: the layout wraps pages in a column flexbox, and
    // a flex item with auto cross-axis margins (mx-auto) doesn't stretch — it
    // shrink-wraps to max-content. That made the whole page width track the
    // longest line in the generated-CSS code block, so adding a gradient stop
    // widened everything. Explicit width, then max-w-6xl caps it.
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-8 px-6 py-12">
      <header className="flex flex-col gap-2">
        <Link
          href="/"
          className="text-xs uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground"
        >
          ← Home
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-4xl font-semibold tracking-tight">Playground</h1>
          <Link
            href="/docs"
            className="text-xs uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            Docs →
          </Link>
        </div>
        <p className="max-w-2xl text-muted-foreground">
          Compose <code className="font-mono">ColorPicker.Root</code> with the
          parts you want. Toggle, tweak, copy the generated JSX. State lives
          in this page only — refreshing resets the canvas.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          <div
            role="tablist"
            aria-label="Fill mode"
            className="inline-flex w-fit items-center gap-1 rounded-md bg-muted p-1"
          >
            {(
              [
                ["color", "Solid"],
                ["gradient", "Gradient"],
                ["fill", "Fill (tabs)"],
              ] as const
            ).map(([m, label]) => {
              const active = fillMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-state={active ? "active" : "inactive"}
                  onClick={() => setFillMode(m)}
                  className={cn(
                    "rounded-sm px-3 py-1 text-xs font-medium outline-none transition-colors",
                    "focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {fillMode === "color" && (
          <div className="flex flex-wrap items-center gap-1.5">
            {VARIANTS.map((v) => {
              const active = partsEqual(parts, v.parts);
              return (
                <button
                  key={v.name}
                  type="button"
                  onClick={() => {
                    setParts(v.parts);
                    if (v.areaMode) setAreaMode(v.areaMode);
                    if (v.defaultFormat) {
                      setDefaultFormat(v.defaultFormat);
                      setActiveFormat(v.defaultFormat);
                      if (!formats.includes(v.defaultFormat)) {
                        setFormats((prev) =>
                          [...prev, v.defaultFormat!].sort(
                            (a, b) =>
                              ALL_FORMATS.indexOf(a) - ALL_FORMATS.indexOf(b),
                          ),
                        );
                      }
                    }
                    if (v.channelShowFormat !== undefined)
                      setShowChannelFormat(v.channelShowFormat);
                    else if (v.parts.channelInput && !v.parts.formatSwitcher)
                      setShowChannelFormat(true);
                    else if (v.parts.formatSwitcher) setShowChannelFormat(false);
                    if (v.gamutShowLabel !== undefined)
                      setGamutShowLabel(v.gamutShowLabel);
                    if (v.contrastShowLabel !== undefined)
                      setContrastShowLabel(v.contrastShowLabel);
                    if (v.contrastShowValue !== undefined)
                      setContrastShowValue(v.contrastShowValue);
                    if (v.contrastShowBadges !== undefined)
                      setContrastShowBadges(v.contrastShowBadges);
                    setFormatRowAfterChannel(v.formatRowAfterChannel ?? false);
                    setEyedropperBesideSliders(v.eyedropperBesideSliders ?? false);
                    setContainerMaxWidth(v.maxWidth);
                    setAreaHeight(v.areaHeight);
                  }}
                  title={v.hint}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs transition-colors",
                    active
                      ? "border-foreground bg-foreground text-background"
                      : "border-border text-muted-foreground hover:border-foreground hover:text-foreground",
                  )}
                >
                  {v.name}
                </button>
              );
            })}
          </div>
          )}
          {/* min-height, not a fixed height: the picker is genuinely taller
              in some configurations (a long stop list, the fill tabs), and a
              capped stage either scrolled or cut it off. The page-wide resize
              this was meant to stop turned out to be a width problem — see
              the w-full note on <main>. */}
          <div
            className="relative flex min-h-110 items-center justify-center rounded-xl border border-border p-8 pt-16"
            style={{ background: previewBg }}
          >
            <div
              role="tablist"
              aria-label="Component variant"
              className="absolute top-4 left-4 z-10 inline-flex items-center gap-1 rounded-md bg-muted p-1"
            >
              {(["base", "radix"] as const).map((v) => {
                const isActive = uiVariant === v;
                return (
                  <button
                    key={v}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setUiVariant(v)}
                    className={cn(
                      "rounded-sm px-3 py-1 text-xs font-medium outline-none transition-colors",
                      "focus-visible:ring-2 focus-visible:ring-ring",
                      isActive
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {v === "base" ? "Base UI" : "Radix UI"}
                  </button>
                );
              })}
            </div>
            <div
              style={
                containerMaxWidth !== undefined
                  ? { width: "100%", maxWidth: containerMaxWidth }
                  : // Fixed rather than fit-content: content-driven width made
                    // the picker jump sideways as labels and readouts changed.
                    { width: DEFAULT_MAX_WIDTH, maxWidth: "100%" }
              }
            >
              {fillMode === "color" && (
              <CP.Root
                value={color}
                onValueChange={(c) => setColor(c)}
                backgroundColor={bg}
                formats={formats}
                format={activeFormat}
                onFormatChange={setActiveFormat}
              >
                {(parts.gamutBadge ||
                  (parts.contrastReadout && contrastMetrics.length > 0)) && (
                  <div className="flex items-stretch gap-2">
                    {parts.gamutBadge && (
                      <CP.GamutBadge
                        showLabel={gamutShowLabel}
                        className="w-auto flex-1 justify-center"
                      />
                    )}
                    {parts.contrastReadout && contrastMetrics.length > 0 && (
                      <CP.ContrastReadout
                        metrics={contrastMetrics}
                        showLabel={contrastShowLabel}
                        showValue={contrastShowValue}
                        showBadges={contrastShowBadges}
                        className="w-auto flex-1 justify-center"
                      />
                    )}
                  </div>
                )}
                {parts.area && (
                  <CP.Area
                    mode={areaMode}
                    showWarningLines={showWarningLines}
                    softProof={softProof}
                    style={areaHeight ? { height: areaHeight } : undefined}
                  />
                )}
                {parts.preview && <CP.Preview />}
                {(parts.hue || parts.chroma || parts.lightness || parts.alpha) && (
                  eyedropperBesideSliders && parts.eyeDropper ? (
                    <div className="flex items-center gap-2">
                      <CP.EyeDropper />
                      <div className="flex flex-1 flex-col gap-1.5">
                        {parts.hue && <CP.Hue />}
                        {parts.chroma && <CP.Chroma />}
                        {parts.lightness && <CP.Lightness />}
                        {parts.alpha && <CP.Alpha />}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {parts.hue && <CP.Hue />}
                      {parts.chroma && <CP.Chroma />}
                      {parts.lightness && <CP.Lightness />}
                      {parts.alpha && <CP.Alpha />}
                    </div>
                  )
                )}
                {!formatRowAfterChannel &&
                  (parts.formatSwitcher ||
                    (parts.eyeDropper && !eyedropperBesideSliders)) && (
                    <div className="flex items-center gap-2">
                      {parts.formatSwitcher && (
                        <CP.FormatSwitcher className="flex-1" />
                      )}
                      {parts.eyeDropper && !eyedropperBesideSliders && (
                        <CP.EyeDropper className="h-8 w-full flex-1" />
                      )}
                    </div>
                  )}
                {parts.channelInput && (
                  <CP.ChannelInput showFormat={showChannelFormat} />
                )}
                {formatRowAfterChannel &&
                  (parts.formatSwitcher ||
                    (parts.eyeDropper && !eyedropperBesideSliders)) && (
                    <div className="flex items-center gap-2">
                      {parts.formatSwitcher && (
                        <CP.FormatSwitcher className="flex-1" />
                      )}
                      {parts.eyeDropper && !eyedropperBesideSliders && (
                        <CP.EyeDropper className="h-8 w-full flex-1" />
                      )}
                    </div>
                  )}
                {parts.input && <CP.CssInput />}
                {parts.swatches && (
                  <CP.Swatches
                    presets={["#fff", "#000", "oklch(0.7 0.18 30)", ...savedSwatches]}
                    onAdd={(_c, hex) =>
                      setSavedSwatches((prev) =>
                        prev.includes(hex) ? prev : [...prev, hex],
                      )
                    }
                  />
                )}
              </CP.Root>
              )}
              {fillMode === "gradient" && (
                <GP.Root
                  key={uiVariant}
                  value={gradient}
                  onValueChange={setGradient}
                >
                  {(gradientParts.typeSwitcher ||
                    gradientParts.reverseStops ||
                    gradientParts.repeatingToggle) && (
                    <div className="flex items-center justify-between gap-2">
                      {gradientParts.typeSwitcher ? (
                        <GP.TypeSwitcher />
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-1.5">
                        {gradientParts.repeatingToggle && (
                          <GP.RepeatingToggle />
                        )}
                        {gradientParts.reverseStops && <GP.ReverseStops />}
                      </div>
                    </div>
                  )}
                  {gradientParts.bar && <GP.Bar />}
                  {gradientParts.area && <GP.Area />}
                  {gradientParts.shapeSwitcher && <GP.ShapeSwitcher />}

                  {(gradientParts.positionGroup || gradientParts.angleGroup) && (
                    <div className="flex w-full items-center gap-2 empty:hidden">
                      {gradientParts.positionGroup && (
                        <GP.PositionGroup>
                          {gradientParts.positionPad && <GP.PositionPad />}
                          {gradientParts.positionInput && <GP.PositionInput />}
                          {gradientParts.radiusInput && <GP.RadiusInput />}
                          {gradientParts.ellipseRadiiInput && <GP.EllipseRadiiInput />}
                        </GP.PositionGroup>
                      )}
                      {gradientParts.angleGroup && (
                        <GP.AngleGroup>
                          {gradientParts.anglePad && <GP.AnglePad />}
                          {gradientParts.angleInput && <GP.AngleInput />}
                        </GP.AngleGroup>
                      )}
                    </div>
                  )}

                  {gradientParts.radialSizeSelect && <GP.RadialSizeSelect />}
                  {gradientParts.stopColor && (
                    <GP.StopColor>
                      <CPg.Area />
                      <div className="flex flex-col gap-1.5">
                        <CPg.Hue />
                        <CPg.Alpha />
                      </div>
                      <div className="flex items-center gap-2">
                        <CPg.FormatSwitcher className="flex-1" />
                        <CPg.EyeDropper className="h-8 w-full flex-1" />
                      </div>
                      <CPg.ChannelInput showFormat={false} />
                      {gradientParts.stopSwatches && (
                        <CPg.Swatches
                          presets={["#fff", "#000", "oklch(0.7 0.18 30)"]}
                        />
                      )}
                    </GP.StopColor>
                  )}
                  {gradientParts.stopList && <GP.StopList />}
                  {gradientParts.interpSwitcher && <GP.InterpSwitcher />}
                  {gradientParts.presets && (
                    <GP.Presets
                      presets={gradientPresets}
                      onAdd={addGradientPreset}
                    />
                  )}
                  {gradientParts.cssInput && <GP.CssInput />}
                </GP.Root>
              )}
              {fillMode === "fill" && (
                <FP.Root value={fill} onValueChange={setFill}>
                  <FP.Tabs className="self-stretch">
                    <FP.Tab mode="color" className="flex-1">
                      Solid
                    </FP.Tab>
                    <FP.Tab mode="gradient" className="flex-1">
                      Gradient
                    </FP.Tab>
                  </FP.Tabs>
                  <FP.Pane mode="color" className="flex flex-col gap-2">
                    <CP.Area />
                    <CP.Hue />
                    <CP.Alpha />
                    <CP.ChannelInput />
                  </FP.Pane>
                  <FP.Pane mode="gradient" className="flex flex-col gap-2">
                    {(gradientParts.typeSwitcher ||
                      gradientParts.reverseStops ||
                      gradientParts.repeatingToggle) && (
                      <div className="flex items-center justify-between gap-2">
                        {gradientParts.typeSwitcher ? (
                          <GP.TypeSwitcher />
                        ) : (
                          <span />
                        )}
                        <div className="flex items-center gap-1.5">
                          {gradientParts.repeatingToggle && (
                            <GP.RepeatingToggle />
                          )}
                          {gradientParts.reverseStops && <GP.ReverseStops />}
                        </div>
                      </div>
                    )}
                    {gradientParts.bar && <GP.Bar />}
                    {gradientParts.area && <GP.Area />}
                    {gradientParts.shapeSwitcher && <GP.ShapeSwitcher />}

                    {(gradientParts.positionGroup || gradientParts.angleGroup) && (
                      <div className="flex w-full items-center gap-2 empty:hidden">
                        {gradientParts.positionGroup && (
                          <GP.PositionGroup>
                            {gradientParts.positionPad && <GP.PositionPad />}
                            {gradientParts.positionInput && <GP.PositionInput />}
                            {gradientParts.radiusInput && <GP.RadiusInput />}
                            {gradientParts.ellipseRadiiInput && <GP.EllipseRadiiInput />}
                          </GP.PositionGroup>
                        )}
                        {gradientParts.angleGroup && (
                          <GP.AngleGroup>
                            {gradientParts.anglePad && <GP.AnglePad />}
                            {gradientParts.angleInput && <GP.AngleInput />}
                          </GP.AngleGroup>
                        )}
                      </div>
                    )}

                    {gradientParts.radialSizeSelect && <GP.RadialSizeSelect />}
                    {gradientParts.stopColor && (
                      <GP.StopColor>
                        <CP.Area />
                        <div className="flex flex-col gap-1.5">
                          <CP.Hue />
                          <CP.Alpha />
                        </div>
                        <div className="flex items-center gap-2">
                          <CP.FormatSwitcher className="flex-1" />
                          <CP.EyeDropper className="h-8 w-full flex-1" />
                        </div>
                        <CP.ChannelInput showFormat={false} />
                        {gradientParts.stopSwatches && (
                          <CP.Swatches
                            presets={["#fff", "#000", "oklch(0.7 0.18 30)"]}
                          />
                        )}
                      </GP.StopColor>
                    )}
                    {gradientParts.stopList && <GP.StopList />}
                    {gradientParts.interpSwitcher && <GP.InterpSwitcher />}
                    {gradientParts.presets && (
                      <GP.Presets
                        presets={gradientPresets}
                        onAdd={addGradientPreset}
                      />
                    )}
                    {gradientParts.cssInput && <GP.CssInput />}
                  </FP.Pane>
                </FP.Root>
              )}
            </div>
          </div>

          <CodeBlock code={activeSnippet} />
          {/* Same string the CodeBlock shows, handed to the agent verbatim — copying
              "for AI" from the playground has to carry what the user just composed,
              or every knob they turned is thrown away at the prompt boundary. */}
          <CopyForAi composition={activeSnippet} />
        </div>

        {fillMode === "color" && (
        <aside className="flex flex-col gap-5 rounded-xl border border-border bg-card p-5">
          <Knob label="areaMode">
            <div className="flex flex-col gap-1.5">
              {AREA_MODES.map((m) => (
                <label
                  key={m.value}
                  className="flex cursor-pointer items-start gap-2"
                >
                  <input
                    type="radio"
                    name="areaMode"
                    checked={areaMode === m.value}
                    onChange={() => setAreaMode(m.value)}
                    className="mt-1"
                  />
                  <div className="flex flex-col">
                    <span className="font-mono text-xs">{m.label}</span>
                    <span className="text-xs text-muted-foreground">
                      {m.hint}
                    </span>
                  </div>
                </label>
              ))}
            </div>
          </Knob>

          <Knob label="formats">
            <div className="flex flex-wrap gap-1.5">
              {ALL_FORMATS.map((f) => {
                const on = formats.includes(f);
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => toggleFormat(f)}
                    className={cn(
                      "rounded border px-2 py-1 font-mono text-xs transition-colors",
                      on
                        ? "border-foreground bg-foreground text-background"
                        : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {f}
                  </button>
                );
              })}
            </div>
          </Knob>

          <Knob label="defaultFormat">
            <select
              value={defaultFormat}
              onChange={(e) => {
                const next = e.target.value as ColorFormat;
                setDefaultFormat(next);
                setActiveFormat(next);
                if (!formats.includes(next)) {
                  setFormats((prev) =>
                    [...prev, next].sort(
                      (a, b) => ALL_FORMATS.indexOf(a) - ALL_FORMATS.indexOf(b),
                    ),
                  );
                }
              }}
              className="h-8 w-full rounded-md border border-input bg-transparent px-2 font-mono text-xs uppercase shadow-xs"
            >
              {ALL_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </Knob>

          <ToggleKnob
            label="showWarningLines"
            value={showWarningLines}
            onChange={setShowWarningLines}
          />

          <ToggleKnob
            label="softProof"
            value={softProof}
            onChange={setSoftProof}
          >
            <p className="text-xs text-muted-foreground">
              Chroma-reduce out-of-display colors in OKLCH instead of
              per-channel clipping. Hue stays true past the display gamut at
              the cost of a flatter chroma boundary.
            </p>
          </ToggleKnob>

          <ToggleKnob
            label="ChannelInput.showFormat"
            value={showChannelFormat}
            onChange={setShowChannelFormat}
          />

          <Knob label="ContrastReadout.metrics">
            <div className="flex flex-wrap gap-1.5">
              {(["wcag", "apca"] as const).map((m) => {
                const on = contrastMetrics.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      setContrastMetrics((prev) =>
                        prev.includes(m)
                          ? prev.filter((x) => x !== m)
                          : ([...prev, m] as ("wcag" | "apca")[]),
                      )
                    }
                    className={cn(
                      "rounded border px-2 py-1 font-mono text-xs uppercase",
                      on
                        ? "border-foreground bg-foreground text-background"
                        : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </Knob>

          <ToggleKnob
            label="ContrastReadout.showLabel"
            value={contrastShowLabel}
            onChange={setContrastShowLabel}
          />
          <ToggleKnob
            label="ContrastReadout.showValue"
            value={contrastShowValue}
            onChange={setContrastShowValue}
          />
          <ToggleKnob
            label="ContrastReadout.showBadges"
            value={contrastShowBadges}
            onChange={setContrastShowBadges}
          />

          <ToggleKnob
            label="GamutBadge.showLabel"
            value={gamutShowLabel}
            onChange={setGamutShowLabel}
          />

          <Knob label="parts">
            <div className="grid grid-cols-2 gap-1.5">
              {PARTS.map((p) => (
                <label
                  key={p.key}
                  className="flex cursor-pointer items-center gap-2"
                >
                  <input
                    type="checkbox"
                    checked={parts[p.key]}
                    onChange={() => togglePart(p.key)}
                  />
                  <span className="font-mono text-xs">{p.label}</span>
                </label>
              ))}
            </div>
          </Knob>

          <Knob label="backgroundColor">
            <p className="text-xs text-muted-foreground">
              Tracks the picker output. Drag the area or sliders to change it.
            </p>
            <div
              className="mt-1 h-8 rounded-md border border-border"
              style={{ background: bg }}
              aria-label={`Background ${bg}`}
            />
          </Knob>
        </aside>
        )}
        {fillMode !== "color" && (
        <aside className="flex flex-col gap-5 rounded-xl border border-border bg-card p-5">
          <Knob label="parts">
            <div className="flex flex-col gap-3">
              {GRADIENT_CLUSTERS.map((cluster, i) => (
                <React.Fragment key={clusterId(cluster)}>
                  {i > 0 && <div className="h-px bg-border" aria-hidden />}
                  {cluster.kind === "section" ? (
                    <div className="flex flex-col gap-1.5">
                      <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                        {cluster.label}
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {cluster.items.map((p) => (
                          <GradientPartCheckbox
                            key={p.key}
                            checkbox={p}
                            checked={gradientParts[p.key]}
                            onToggle={() => toggleGradientPart(p.key)}
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={gradientParts[cluster.key]}
                          onChange={() => toggleGradientPart(cluster.key)}
                        />
                        <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                          {cluster.label}
                        </span>
                      </label>
                      <div className="grid grid-cols-2 gap-1.5 pl-5">
                        {cluster.items.map((p) => (
                          <GradientPartCheckbox
                            key={p.key}
                            checkbox={p}
                            checked={gradientParts[p.key]}
                            onToggle={() => toggleGradientPart(p.key)}
                            disabled={!gradientParts[cluster.key]}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </React.Fragment>
              ))}
            </div>
          </Knob>
          <Knob label="output">
            <p className="text-xs text-muted-foreground">
              Tracks the picker output. Drag stops, change angle, or pick a preset.
            </p>
            <div
              className="mt-1 h-12 rounded-md border border-border"
              style={{ background: previewBg }}
              aria-label="Output preview"
            />
          </Knob>
        </aside>
        )}
      </div>
    </main>
  );
}

function partsEqual(a: PartsState, b: PartsState): boolean {
  return (Object.keys(a) as PartKey[]).every((k) => a[k] === b[k]);
}

function buildSnippet({
  areaMode,
  formats,
  defaultFormat,
  showWarningLines,
  softProof,
  showChannelFormat,
  contrastMetrics,
  contrastShowLabel,
  contrastShowValue,
  contrastShowBadges,
  gamutShowLabel,
  formatRowAfterChannel,
  eyedropperBesideSliders,
  bg,
  parts,
}: {
  areaMode: AreaMode;
  formats: ColorFormat[];
  defaultFormat: ColorFormat;
  showWarningLines: boolean;
  softProof: boolean;
  showChannelFormat: boolean;
  contrastMetrics: ("wcag" | "apca")[];
  contrastShowLabel: boolean;
  contrastShowValue: boolean;
  contrastShowBadges: boolean;
  gamutShowLabel: boolean;
  formatRowAfterChannel: boolean;
  eyedropperBesideSliders: boolean;
  bg: string;
  parts: Record<PartKey, boolean>;
}) {
  const lines: string[] = [];
  lines.push(`<ColorPicker.Root`);
  lines.push(`  value={color}`);
  lines.push(`  onValueChange={setColor}`);
  lines.push(`  backgroundColor=${JSON.stringify(bg)}`);
  if (formats.length !== ALL_FORMATS.length)
    lines.push(`  formats={${JSON.stringify(formats)}}`);
  if (defaultFormat !== "p3")
    lines.push(`  defaultFormat=${JSON.stringify(defaultFormat)}`);
  lines.push(`>`);

  const hasContrast = parts.contrastReadout && contrastMetrics.length > 0;
  if (parts.gamutBadge || hasContrast) {
    lines.push(`  <div className="flex items-stretch gap-2">`);
    if (parts.gamutBadge) {
      const gp: string[] = [];
      if (!gamutShowLabel) gp.push(`showLabel={false}`);
      gp.push(`className="w-auto flex-1 justify-center"`);
      lines.push(`    <ColorPicker.GamutBadge ${gp.join(" ")} />`);
    }
    if (hasContrast) {
      const props: string[] = [`metrics={${JSON.stringify(contrastMetrics)}}`];
      if (!contrastShowLabel) props.push(`showLabel={false}`);
      if (!contrastShowValue) props.push(`showValue={false}`);
      if (!contrastShowBadges) props.push(`showBadges={false}`);
      props.push(`className="w-auto flex-1 justify-center"`);
      lines.push(`    <ColorPicker.ContrastReadout ${props.join(" ")} />`);
    }
    lines.push(`  </div>`);
  }

  if (parts.area) {
    const areaProps = [
      `mode="${areaMode}"`,
      showWarningLines ? "" : " showWarningLines={false}",
      softProof ? " softProof" : "",
    ].join("");
    lines.push(`  <ColorPicker.Area ${areaProps} />`);
  }

  if (parts.preview) lines.push(`  <ColorPicker.Preview />`);

  const sliders: string[] = [];
  if (parts.hue) sliders.push(`<ColorPicker.Hue />`);
  if (parts.chroma) sliders.push(`<ColorPicker.Chroma />`);
  if (parts.lightness) sliders.push(`<ColorPicker.Lightness />`);
  if (parts.alpha) sliders.push(`<ColorPicker.Alpha />`);
  if (sliders.length) {
    if (eyedropperBesideSliders && parts.eyeDropper) {
      lines.push(`  <div className="flex items-center gap-2">`);
      lines.push(`    <ColorPicker.EyeDropper />`);
      lines.push(`    <div className="flex flex-1 flex-col gap-1.5">`);
      sliders.forEach((s) => lines.push(`      ${s}`));
      lines.push(`    </div>`);
      lines.push(`  </div>`);
    } else {
      lines.push(`  <div className="flex flex-col gap-1.5">`);
      sliders.forEach((s) => lines.push(`    ${s}`));
      lines.push(`  </div>`);
    }
  }

  const formatRow = () => {
    const showEyedrop = parts.eyeDropper && !eyedropperBesideSliders;
    if (!parts.formatSwitcher && !showEyedrop) return;
    lines.push(`  <div className="flex items-center gap-2">`);
    if (parts.formatSwitcher)
      lines.push(`    <ColorPicker.FormatSwitcher className="flex-1" />`);
    if (showEyedrop)
      lines.push(`    <ColorPicker.EyeDropper className="h-8 w-full flex-1" />`);
    lines.push(`  </div>`);
  };

  if (!formatRowAfterChannel) formatRow();

  if (parts.channelInput)
    lines.push(
      `  <ColorPicker.ChannelInput${showChannelFormat ? "" : " showFormat={false}"} />`,
    );

  if (formatRowAfterChannel) formatRow();
  if (parts.input) lines.push(`  <ColorPicker.CssInput />`);

  if (parts.swatches)
    lines.push(
      `  <ColorPicker.Swatches presets={[…]} onAdd={(_c, hex) => savePreset(hex)} />`,
    );

  lines.push(`</ColorPicker.Root>`);
  return lines.join("\n");
}

function buildGradientPartsLines(
  parts: GradientPartsState,
  indent: string,
  stopColorChildren: string[],
): string[] {
  const lines: string[] = [];
  if (parts.typeSwitcher || parts.reverseStops || parts.repeatingToggle) {
    lines.push(`${indent}<div className="flex items-center justify-between gap-2">`);
    if (parts.typeSwitcher)
      lines.push(`${indent}  <GradientPicker.TypeSwitcher />`);
    else lines.push(`${indent}  <span />`);
    if (parts.repeatingToggle || parts.reverseStops) {
      lines.push(`${indent}  <div className="flex items-center gap-1.5">`);
      if (parts.repeatingToggle)
        lines.push(`${indent}    <GradientPicker.RepeatingToggle />`);
      if (parts.reverseStops)
        lines.push(`${indent}    <GradientPicker.ReverseStops />`);
      lines.push(`${indent}  </div>`);
    }
    lines.push(`${indent}</div>`);
  }
  if (parts.bar) lines.push(`${indent}<GradientPicker.Bar />`);
  if (parts.area) lines.push(`${indent}<GradientPicker.Area />`);
  if (parts.shapeSwitcher) lines.push(`${indent}<GradientPicker.ShapeSwitcher />`);

  if (parts.positionGroup) {
    lines.push(`${indent}<GradientPicker.PositionGroup>`);
    if (parts.positionPad) lines.push(`${indent}  <GradientPicker.PositionPad />`);
    if (parts.positionInput) lines.push(`${indent}  <GradientPicker.PositionInput />`);
    if (parts.radiusInput) lines.push(`${indent}  <GradientPicker.RadiusInput />`);
    if (parts.ellipseRadiiInput) lines.push(`${indent}  <GradientPicker.EllipseRadiiInput />`);
    lines.push(`${indent}</GradientPicker.PositionGroup>`);
  } else {
    if (parts.positionPad) lines.push(`${indent}<GradientPicker.PositionPad />`);
    if (parts.positionInput) lines.push(`${indent}<GradientPicker.PositionInput />`);
    if (parts.radiusInput) lines.push(`${indent}<GradientPicker.RadiusInput />`);
    if (parts.ellipseRadiiInput) lines.push(`${indent}<GradientPicker.EllipseRadiiInput />`);
  }

  if (parts.angleGroup) {
    lines.push(`${indent}<GradientPicker.AngleGroup>`);
    if (parts.anglePad) lines.push(`${indent}  <GradientPicker.AnglePad />`);
    if (parts.angleInput) lines.push(`${indent}  <GradientPicker.AngleInput className="flex-1" />`);
    lines.push(`${indent}</GradientPicker.AngleGroup>`);
  } else {
    if (parts.anglePad) lines.push(`${indent}<GradientPicker.AnglePad />`);
    if (parts.angleInput) lines.push(`${indent}<GradientPicker.AngleInput />`);
  }

  if (parts.radialSizeSelect) lines.push(`${indent}<GradientPicker.RadialSizeSelect />`);
  if (parts.stopColor) {
    lines.push(`${indent}<GradientPicker.StopColor>`);
    stopColorChildren.forEach((c) => lines.push(`${indent}  ${c}`));
    lines.push(`${indent}</GradientPicker.StopColor>`);
  }
  if (parts.stopList) lines.push(`${indent}<GradientPicker.StopList />`);
  if (parts.interpSwitcher) lines.push(`${indent}<GradientPicker.InterpSwitcher />`);
  if (parts.presets) lines.push(`${indent}<GradientPicker.Presets />`);
  if (parts.cssInput) lines.push(`${indent}<GradientPicker.CssInput />`);
  return lines;
}

function stopColorChildren(includeSwatches: boolean): string[] {
  const lines = [
    "<ColorPicker.Area />",
    `<div className="flex flex-col gap-1.5">`,
    "  <ColorPicker.Hue />",
    "  <ColorPicker.Alpha />",
    "</div>",
    `<div className="flex items-center gap-2">`,
    `  <ColorPicker.FormatSwitcher className="flex-1" />`,
    `  <ColorPicker.EyeDropper className="h-8 w-full flex-1" />`,
    "</div>",
    "<ColorPicker.ChannelInput showFormat={false} />",
  ];
  if (includeSwatches)
    lines.push(`<ColorPicker.Swatches presets={["#fff", "#000", "oklch(0.7 0.18 30)"]} />`);
  return lines;
}

function buildGradientSnippet(
  parts: GradientPartsState,
  variant: "base" | "radix" = "radix",
): string {
  const importPath =
    variant === "base"
      ? "@/components/ui/fill-picker-base/gradient"
      : "@/components/ui/fill-picker/gradient-picker";
  const lines: string[] = [];
  lines.push(`import { GradientPicker } from "${importPath}";`);
  lines.push("");
  lines.push(`<GradientPicker.Root value={gradient} onValueChange={setGradient}>`);
  buildGradientPartsLines(parts, "  ", stopColorChildren(parts.stopSwatches)).forEach(
    (l) => lines.push(l),
  );
  lines.push(`</GradientPicker.Root>`);
  return lines.join("\n");
}

function buildFillSnippet(parts: GradientPartsState): string {
  const lines: string[] = [];
  lines.push(`<FillPicker.Root value={fill} onValueChange={setFill}>`);
  lines.push(`  <FillPicker.Tabs className="self-stretch">`);
  lines.push(`    <FillPicker.Tab mode="color" className="flex-1">Solid</FillPicker.Tab>`);
  lines.push(`    <FillPicker.Tab mode="gradient" className="flex-1">Gradient</FillPicker.Tab>`);
  lines.push(`  </FillPicker.Tabs>`);
  lines.push(`  <FillPicker.Pane mode="color" className="flex flex-col gap-2">`);
  lines.push(`    <ColorPicker.Area />`);
  lines.push(`    <ColorPicker.Hue />`);
  lines.push(`    <ColorPicker.Alpha />`);
  lines.push(`    <ColorPicker.ChannelInput />`);
  lines.push(`  </FillPicker.Pane>`);
  lines.push(`  <FillPicker.Pane mode="gradient" className="flex flex-col gap-2">`);
  buildGradientPartsLines(parts, "    ", stopColorChildren(parts.stopSwatches)).forEach(
    (l) => lines.push(l),
  );
  lines.push(`  </FillPicker.Pane>`);
  lines.push(`</FillPicker.Root>`);
  return lines.join("\n");
}

function clusterId(c: GradientCluster): string {
  return c.kind === "section" ? `section:${c.id}` : `group:${c.key}`;
}

function GradientPartCheckbox({
  checkbox,
  checked,
  onToggle,
  disabled = false,
}: {
  checkbox: GradientCheckbox;
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        "flex items-center gap-2",
        disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer",
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={onToggle}
        disabled={disabled}
      />
      <span className="font-mono text-xs">{checkbox.label}</span>
    </label>
  );
}

function Knob({
  label,
  labelId,
  children,
}: {
  label: string;
  /** Id for the label text, so a control can point `aria-labelledby` at it. */
  labelId?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span
        id={labelId}
        className="font-mono text-xs uppercase tracking-wider text-muted-foreground"
      >
        {label}
      </span>
      {children}
    </div>
  );
}

/** A knob whose control is a switch, named by the knob's visible label. */
function ToggleKnob({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  children?: React.ReactNode;
}) {
  const labelId = React.useId();
  return (
    <Knob label={label} labelId={labelId}>
      <Toggle labelledBy={labelId} value={value} onChange={onChange} />
      {children}
    </Knob>
  );
}

function Toggle({
  labelledBy,
  value,
  onChange,
}: {
  labelledBy: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-labelledby={labelledBy}
      aria-checked={value}
      onClick={() => onChange(!value)}
      className={cn(
        "inline-flex h-5 w-9 items-center rounded-full border border-border transition-colors",
        value ? "bg-foreground" : "bg-muted",
      )}
    >
      <span
        className={cn(
          "size-4 rounded-full bg-background shadow transition-transform",
          value ? "translate-x-4" : "translate-x-0.5",
        )}
      />
    </button>
  );
}
