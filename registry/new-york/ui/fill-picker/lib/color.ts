import {
  parse as culoriParse,
  converter,
  formatHex,
  formatHex8,
  formatRgb,
  toGamut as culoriToGamut,
  wcagContrast,
  type Color,
} from "culori";
import type { ColorFormat, ContrastResult, Gamut, GamutInfo, OklchColor } from "./types";
import { COLOR_FORMATS } from "./constants";
import { clamp, round, wrapHue } from "./math";

// Shared culori converters — `channels.ts` imports these rather than
// building its own. Not re-exported from the public barrel.
export const toOklch = converter("oklch");
export const toRgb = converter("rgb");
export const toHsl = converter("hsl");
export const toHsv = converter("hsv");
export const toOklab = converter("oklab");
export const toP3 = converter("p3");

const GAMUT_EPSILON = 1e-4;
/** Chroma / lightness-edge threshold below which hue is meaningless. */
const ACHROMATIC_EPS = 1e-4;

function channelsInRange(c: { r?: number; g?: number; b?: number } | undefined): boolean {
  if (!c) return false;
  const r = c.r ?? 0;
  const g = c.g ?? 0;
  const b = c.b ?? 0;
  return (
    r >= -GAMUT_EPSILON && r <= 1 + GAMUT_EPSILON &&
    g >= -GAMUT_EPSILON && g <= 1 + GAMUT_EPSILON &&
    b >= -GAMUT_EPSILON && b <= 1 + GAMUT_EPSILON
  );
}

const toRec2020 = converter("rec2020");

function isInSrgb(ok: { mode: "oklch"; l: number; c: number; h: number; alpha: number }) {
  return channelsInRange(toRgb(ok));
}
function isInP3(ok: { mode: "oklch"; l: number; c: number; h: number; alpha: number }) {
  return channelsInRange(toP3(ok));
}
function isInRec2020(ok: { mode: "oklch"; l: number; c: number; h: number; alpha: number }) {
  return channelsInRange(toRec2020(ok));
}

export interface ParsedColor {
  color: OklchColor;
  /**
   * True when the source string carried no OKLCH-scale hue — an achromatic
   * hex/rgb/hsl/p3 where the round-trip loses hue and `color.h` is a
   * defaulted 0 or conversion noise (a p3 gray lands on c ≈ 1e-16, h 180).
   * False whenever the hue is meaningful: chromatic colors, and OKLCH
   * strings that author a hue even at zero chroma.
   */
  hueMissing: boolean;
}

/**
 * Parse a CSS color string into the canonical OKLCH form, reporting whether
 * the hue survived the round-trip. Returns null when the string can't be
 * parsed.
 */
export function parseColorDetailed(input: string): ParsedColor | null {
  if (!input || typeof input !== "string") return null;
  const parsed = culoriParse(input.trim());
  if (!parsed) return null;
  const oklch = toOklch(parsed);
  if (!oklch) return null;
  // Only OKLCH strings can author a hue at zero chroma; any other space's
  // near-zero chroma is a neutral whose finite hue is float noise.
  const hueMissing =
    !Number.isFinite(oklch.h) ||
    (parsed.mode !== "oklch" && (oklch.c ?? 0) <= ACHROMATIC_EPS);
  return {
    color: {
      l: clamp(oklch.l ?? 0, 0, 1),
      c: Math.max(oklch.c ?? 0, 0),
      h: hueMissing ? 0 : wrapHue(oklch.h as number),
      alpha: oklch.alpha ?? 1,
    },
    hueMissing,
  };
}

/**
 * Parse a CSS color string into the canonical OKLCH form.
 * Returns null when the string can't be parsed.
 */
export function parseColor(input: string): OklchColor | null {
  return parseColorDetailed(input)?.color ?? null;
}

export function isValidColor(input: string): boolean {
  return parseColor(input) !== null;
}

/**
 * Serialize a canonical OKLCH color to a CSS string in the chosen format.
 * For sRGB-targeted formats (hex/rgb/hsl/hsb) the color is gamut-mapped to sRGB first.
 * For P3 the color is gamut-mapped to P3.
 * OKLCH/OKLab outputs are unbounded.
 *
 * Numeric output is rounded (hue/percentages to 2 decimals, unit-range
 * channels to 4) so strings stay readable and a parent echoing `formatted`
 * back as a controlled `value` settles after one re-parse instead of
 * carrying float noise like `1.1e-14%`.
 */
export function formatColor(color: OklchColor, format: ColorFormat): string {
  return serialize(color, format, () => srgbMapped(color));
}

/**
 * `mappedRgb` supplies `srgbMapped(color)`, so `formatAll` can share one
 * mapping between the four sRGB formats and the others never pay for it.
 */
function serialize(
  color: OklchColor,
  format: ColorFormat,
  mappedRgb: () => ReturnType<typeof srgbMapped>,
): string {
  switch (format) {
    case "hex": {
      const rgb = mappedRgb();
      if (!rgb) return "#000000";
      return (color.alpha < 1 ? formatHex8(rgb) : formatHex(rgb)).toUpperCase();
    }
    case "rgb": {
      const rgb = mappedRgb();
      return rgb ? formatRgb(rgb) : "rgb(0 0 0)";
    }
    case "hsl": {
      const hsl = toHsl(clampRgb(mappedRgb()));
      if (!hsl) return "hsl(0 0% 0%)";
      return `hsl(${fmtHue(hsl.h)} ${round(hsl.s * 100, 2)}% ${round(hsl.l * 100, 2)}%${fmtAlpha(color.alpha)})`;
    }
    case "hsb": {
      // CSS has no hsb()/hsv() function. Emit culori's `color(--hsv h s v)`
      // (s/v in 0..1): not paintable by browsers, but it is the one HSB
      // syntax `parseColor` reads back, so the Input field round-trips.
      const hsv = toHsv(clampRgb(mappedRgb()));
      if (!hsv) return "color(--hsv 0 0 0)";
      return `color(--hsv ${fmtHue(hsv.h)} ${round(hsv.s, 4)} ${round(hsv.v, 4)}${fmtAlpha(color.alpha)})`;
    }
    case "oklch": {
      const { l, c, h, alpha } = color;
      const lStr = round(l, 4);
      const cStr = round(c, 4);
      const hStr = round(h, 2);
      return `oklch(${lStr} ${cStr} ${hStr}${fmtAlpha(alpha)})`;
    }
    case "oklab": {
      const lab = toOklab({ mode: "oklch", ...oklchObj(color) });
      if (!lab) return "oklab(0 0 0)";
      return `oklab(${round(lab.l, 4)} ${round(lab.a, 4)} ${round(lab.b, 4)}${fmtAlpha(color.alpha)})`;
    }
    case "p3": {
      const mapped = mapToGamutColor(color, "p3");
      const p3 = toP3({ mode: "oklch", ...oklchObj(mapped) });
      if (!p3) return "color(display-p3 0 0 0)";
      return `color(display-p3 ${round(p3.r, 4)} ${round(p3.g, 4)} ${round(p3.b, 4)}${fmtAlpha(color.alpha)})`;
    }
  }
}

/** Hue for hsl/hsb output: undefined (achromatic) → 0, wrapped after rounding. */
function fmtHue(h: number | undefined): number {
  if (!Number.isFinite(h)) return 0;
  const r = round(wrapHue(h as number), 2);
  return r >= 360 ? 0 : r;
}

/** Alpha suffix for space-separated CSS syntax; empty when opaque. */
function fmtAlpha(alpha: number): string {
  return alpha < 1 ? ` / ${round(alpha, 3)}` : "";
}

/** Convenience: pull bare OKLCH numeric fields. */
function oklchObj(c: OklchColor) {
  return { l: c.l, c: c.c, h: c.h, alpha: c.alpha };
}

/**
 * Serialize an OKLCH color to every supported output format at once.
 * Useful when consumers need both the canonical lossless form (oklch) and
 * a fallback string (hex) without re-running format selection.
 *
 * The last result is remembered: the hook formats a color once to emit it
 * and again to render it. Callers get a copy, so they may mutate it.
 */
export function formatAll(color: OklchColor): Record<ColorFormat, string> {
  const { l, c, h, alpha } = color;
  const last = lastFormatAll;
  if (
    last &&
    Object.is(last.l, l) &&
    Object.is(last.c, c) &&
    Object.is(last.h, h) &&
    Object.is(last.alpha, alpha)
  ) {
    return { ...last.strings };
  }
  const rgb = srgbMapped(color);
  const strings = {} as Record<ColorFormat, string>;
  for (const f of COLOR_FORMATS) strings[f] = serialize(color, f, () => rgb);
  lastFormatAll = { l, c, h, alpha, strings };
  return { ...strings };
}

let lastFormatAll:
  | (OklchColor & { strings: Record<ColorFormat, string> })
  | null = null;

/**
 * Continuous signed distance from the target gamut surface.
 *  - 0 on the boundary
 *  - <0 inside the gamut (any channel exceeds [0,1] by the most-negative amount)
 *  - >0 outside the gamut (channels exceed by the most-positive amount)
 *
 * Drives the marching-squares boundary line. We use inline OKLab → linear RGB
 * math (zero crossings unchanged from gamma-encoded RGB) so the per-grid-point
 * cost stays under a microsecond — at 128² × 2 lines per OKLCH-mode repaint
 * the culori path was the new perf hot spot.
 */
export function gamutSignedDistance(color: OklchColor, gamut: Gamut): number {
  const lin = oklchToLinearSrgb(color.l, color.c, color.h);
  const target =
    gamut === "srgb"
      ? lin
      : gamut === "p3"
        ? linSrgbToLinP3(lin)
        : linSrgbToLinRec2020(lin);
  const lo = -Math.min(target.r, target.g, target.b);
  const hi = Math.max(target.r, target.g, target.b) - 1;
  return Math.max(lo, hi);
}

/**
 * OKLCH → linear sRGB via Björn Ottosson's OKLab matrix. Output channels can
 * be negative or >1 for colors outside sRGB; that's the point — wider gamuts
 * are just `linSrgbToLinP3` / `linSrgbToLinRec2020` away.
 */
export function oklchToLinearSrgb(
  l: number,
  c: number,
  hDeg: number,
): { r: number; g: number; b: number } {
  const h = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);

  const lp = l + 0.3963377774 * a + 0.2158037573 * b;
  const mp = l - 0.1055613458 * a - 0.0638541728 * b;
  const sp = l - 0.0894841775 * a - 1.291485548 * b;

  const L = lp * lp * lp;
  const M = mp * mp * mp;
  const S = sp * sp * sp;

  return {
    r: 4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    g: -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    b: -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  };
}

/* Linear sRGB → linear Display-P3 (CSS Color 4 reference matrix). */
export function linSrgbToLinP3(c: {
  r: number;
  g: number;
  b: number;
}): { r: number; g: number; b: number } {
  return {
    r: 0.8224621 * c.r + 0.1775380 * c.g + 0.0 * c.b,
    g: 0.0331942 * c.r + 0.9668058 * c.g + 0.0 * c.b,
    b: 0.0170828 * c.r + 0.0723976 * c.g + 0.9105196 * c.b,
  };
}

/* Linear sRGB → linear Rec.2020 (CSS Color 4 reference matrix). */
export function linSrgbToLinRec2020(c: {
  r: number;
  g: number;
  b: number;
}): { r: number; g: number; b: number } {
  return {
    r: 0.6274039 * c.r + 0.3292830 * c.g + 0.0433131 * c.b,
    g: 0.0690973 * c.r + 0.9195404 * c.g + 0.0113623 * c.b,
    b: 0.0163914 * c.r + 0.0880133 * c.g + 0.8955953 * c.b,
  };
}

/**
 * Bisect for the maximum OKLCH chroma at this lightness and hue that still
 * fits inside the target gamut. Returns 0 at L=0 or L=1 (those are achromatic
 * by definition). Cost: ~12 iterations × 3 matrix-mults per call.
 *
 * `epsilon` controls the bisection's strictness — a positive value relaxes
 * the in-gamut check (allows channels out by `epsilon`); zero is strict; a
 * negative value shrinks the gamut. Default 0 is strict so the returned
 * chroma is *guaranteed* in-gamut; the area's bead-clamp re-pin and
 * culori-based `gamutInfo` (which use their own `GAMUT_EPSILON` tolerance)
 * will then never tip the picked color out.
 *
 * The `marginalChroma` knob trims an absolute amount off the final result
 * to absorb bisection precision (~5e-5) plus OKLab matrix drift. Without it,
 * the result can sit on the strict surface where the round-trip via culori's
 * `toGamut` and the area's hue re-pin can push it out by float ULPs.
 */
export function findMaxChroma(
  l: number,
  hDeg: number,
  gamut: Gamut,
  options: { iterations?: number; epsilon?: number; marginalChroma?: number } = {},
): number {
  if (l <= 0 || l >= 1) return 0;
  const iterations = options.iterations ?? 14;
  const eps = options.epsilon ?? 0;
  const marginalChroma = options.marginalChroma ?? 1e-3;

  const inGamut = (c: number): boolean => {
    const lin = oklchToLinearSrgb(l, c, hDeg);
    const target =
      gamut === "srgb"
        ? lin
        : gamut === "p3"
          ? linSrgbToLinP3(lin)
          : linSrgbToLinRec2020(lin);
    return (
      target.r >= -eps && target.r <= 1 + eps &&
      target.g >= -eps && target.g <= 1 + eps &&
      target.b >= -eps && target.b <= 1 + eps
    );
  };

  // Find an upper bound that is definitely outside. 0.5 covers Rec.2020 reds
  // (max chroma ≈ 0.4 in OKLCH); double until out, capped at 2.0 for safety.
  let hi = 0.5;
  while (inGamut(hi) && hi < 2) hi *= 2;
  let lo = 0;
  for (let i = 0; i < iterations; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(mid)) lo = mid;
    else hi = mid;
  }
  return Math.max(0, lo - marginalChroma);
}

/**
 * Mildly saturated OKLCH (l, c) at which an achromatic color's hue is read
 * on the HSL/HSV scale. A gray's own HSL/HSV hue is undefined or float
 * noise, so the slider, the channel input's H field (`lib/channels.ts`), and
 * hue writes all read it off this probe on the stored OKLCH hue instead —
 * sharing one constant keeps the three in agreement.
 */
export const ACHROMATIC_HUE_PROBE = { l: 0.6, c: 0.08 } as const;

function isAchromatic(color: OklchColor): boolean {
  return (
    color.c <= ACHROMATIC_EPS ||
    color.l <= ACHROMATIC_EPS ||
    color.l >= 1 - ACHROMATIC_EPS
  );
}

/**
 * Hue of an OKLCH color in HSL's hue scale (degrees). Used by the Hue slider
 * when the active format is `hsl` so the slider position matches what the
 * channel input shows — OKLCH hue and HSL hue diverge for the same color
 * (red is OKLCH ~29° but HSL 0°). Achromatic colors are read through
 * `ACHROMATIC_HUE_PROBE` so the slider tracks the stored hue.
 */
export function hslHue(color: OklchColor): number {
  const src = isAchromatic(color) ? { ...color, ...ACHROMATIC_HUE_PROBE } : color;
  const c = toHsl({ mode: "oklch", l: src.l, c: src.c, h: src.h });
  return c?.h ?? color.h;
}

/**
 * Hue of an OKLCH color in HSB/HSV's hue scale (degrees). See `hslHue`.
 */
export function hsbHue(color: OklchColor): number {
  const src = isAchromatic(color) ? { ...color, ...ACHROMATIC_HUE_PROBE } : color;
  const c = toHsv({ mode: "oklch", l: src.l, c: src.c, h: src.h });
  return c?.h ?? color.h;
}

/**
 * Map an output format to the gamut whose surface fills the picker's area
 * and bounds the lossless saturation-preserving updates from the hue and
 * lightness sliders. OKLCH and OKLab are unbounded as serialization formats
 * but still need a finite picking gamut — Rec.2020 covers everything that
 * fits inside `<canvas colorSpace="display-p3">` plus the slice that won't
 * paint accurately on any current monitor.
 */
export function gamutFromFormat(f: ColorFormat): Gamut {
  switch (f) {
    case "hex":
    case "rgb":
    case "hsl":
    case "hsb":
      return "srgb";
    case "p3":
      return "p3";
    case "oklch":
    case "oklab":
      return "rec2020";
  }
}

/**
 * Find the OKLCH "cusp" for a given hue and gamut — the (L, C) point of
 * maximum chroma. Used by the `hsv-sv` Area mode to map (S, V) onto a fully
 * gamut-filling square: V=1, S=1 lands on the cusp; V=1, S=0 is white;
 * V=0 is black.
 *
 * Two-stage search: a 32-step coarse sweep over L, then a 20-step fine sweep
 * around the best candidate. ~52 `findMaxChroma` calls per cusp lookup,
 * which is cheap enough to call once per repaint per active hue.
 */
export function findCusp(
  hDeg: number,
  gamut: Gamut,
): { l: number; c: number } {
  let bestL = 0.5;
  let bestC = 0;
  for (let i = 1; i < 32; i++) {
    const l = i / 32;
    const c = findMaxChroma(l, hDeg, gamut);
    if (c > bestC) {
      bestC = c;
      bestL = l;
    }
  }
  const lo = Math.max(0.001, bestL - 1 / 32);
  const hi = Math.min(0.999, bestL + 1 / 32);
  for (let i = 0; i <= 20; i++) {
    const l = lo + ((hi - lo) * i) / 20;
    const c = findMaxChroma(l, hDeg, gamut);
    if (c > bestC) {
      bestC = c;
      bestL = l;
    }
  }
  return { l: bestL, c: bestC };
}

export function gamutInfo(color: OklchColor): GamutInfo {
  const ok = { mode: "oklch" as const, ...oklchObj(color) };
  return {
    inSrgb: isInSrgb(ok),
    inP3: isInP3(ok),
    inRec2020: isInRec2020(ok),
  };
}

/**
 * Gamut-map an OKLCH color to the target gamut using CSS Color 4's
 * chroma-reduction-in-OKLCH algorithm (culori `toGamut`).
 * Returns canonical OKLCH form.
 */
export function toGamut(color: OklchColor, gamut: Gamut): OklchColor {
  return mapToGamutColor(color, gamut);
}

/**
 * sRGB channels of `color` after gamut mapping, clamped to [0, 1]. The
 * mapper tolerates `GAMUT_EPSILON` of channel slack, which near black is a
 * large relative error: fed to HSL/HSV it becomes saturation in the
 * millions. Channels are also snapped to 1e-6 (far below 8-bit precision):
 * near white HSL saturation divides by 1 - |2L - 1| ≈ 0, so 1e-7 of
 * conversion noise on #fff would otherwise read as 50%. HSL/HSV output
 * strings and channel readouts read through this.
 */
export function srgbClamped(color: OklchColor) {
  return clampRgb(srgbMapped(color));
}

/** Gamut-mapped sRGB, still carrying up to `GAMUT_EPSILON` of slack. */
function srgbMapped(color: OklchColor) {
  return toRgb({ mode: "oklch", ...oklchObj(mapToGamutColor(color, "srgb")) });
}

function clampRgb(rgb: ReturnType<typeof srgbMapped>) {
  const ch = (v: number | undefined) => round(clamp(v ?? 0, 0, 1), 6);
  return { mode: "rgb" as const, r: ch(rgb?.r), g: ch(rgb?.g), b: ch(rgb?.b) };
}

// Built once: constructing a mapper costs several converter lookups, and
// mapping runs on every drag frame. Mappers hold no state between calls.
const GAMUT_MAPPERS = {
  srgb: culoriToGamut("rgb", "oklch"),
  p3: culoriToGamut("p3", "oklch"),
  rec2020: culoriToGamut("rec2020", "oklch"),
} satisfies Record<Gamut, unknown>;

function mapToGamutColor(color: OklchColor, gamut: Gamut): OklchColor {
  const ok = { mode: "oklch" as const, ...oklchObj(color) };
  // culori's gamut test is strict, so an in-gamut color whose OKLCH
  // round-trip leaves a channel at -1e-14 gets chroma-reduced, nudging it
  // off its own value (#008197 → #018197). Honor the same tolerance as
  // `gamutInfo` and leave such colors untouched (`srgbClamped` clamps the
  // leftover slack for HSL/HSV output).
  const inGamut =
    gamut === "srgb" ? isInSrgb(ok) : gamut === "p3" ? isInP3(ok) : isInRec2020(ok);
  if (inGamut) return color;
  const mapped = GAMUT_MAPPERS[gamut](ok) as Color | undefined;
  if (!mapped) return color;
  const back = toOklch(mapped);
  if (!back) return color;
  return {
    l: back.l ?? color.l,
    c: Math.max(back.c ?? 0, 0),
    h: Number.isFinite(back.h) ? (back.h as number) : color.h,
    alpha: color.alpha,
  };
}

/**
 * Composite fg (with alpha) over an opaque bg in gamma-encoded sRGB — the
 * same space browsers blend in by default, so the result matches what's
 * painted.
 */
function compositeOnBg(fg: OklchColor, bg: OklchColor): OklchColor {
  if (fg.alpha >= 1) return fg;
  const fgRgb = toRgb({ mode: "oklch", ...oklchObj(fg) });
  const bgRgb = toRgb({ mode: "oklch", ...oklchObj(bg) });
  if (!fgRgb || !bgRgb) return fg;
  const a = fg.alpha;
  const out = {
    mode: "rgb" as const,
    r: (fgRgb.r ?? 0) * a + (bgRgb.r ?? 0) * (1 - a),
    g: (fgRgb.g ?? 0) * a + (bgRgb.g ?? 0) * (1 - a),
    b: (fgRgb.b ?? 0) * a + (bgRgb.b ?? 0) * (1 - a),
    alpha: 1,
  };
  const oklch = toOklch(out)!;
  return {
    l: oklch.l ?? 0,
    c: Math.max(oklch.c ?? 0, 0),
    h: Number.isFinite(oklch.h) ? (oklch.h as number) : 0,
    alpha: 1,
  };
}

export function contrast(fg: OklchColor, bg: OklchColor): ContrastResult {
  const composedFg = compositeOnBg(fg, { ...bg, alpha: 1 });
  const fgC = toRgb({ mode: "oklch", ...oklchObj(composedFg) });
  const bgC = toRgb({ mode: "oklch", ...oklchObj({ ...bg, alpha: 1 }) });
  const ratio = fgC && bgC ? wcagContrast(fgC, bgC) : 1;
  const safe = Number.isFinite(ratio) ? ratio : 1;
  return {
    wcag: round(safe, 2),
    wcagLevel: {
      aaNormal: safe >= 4.5,
      aaLarge: safe >= 3,
      aaaNormal: safe >= 7,
      aaaLarge: safe >= 4.5,
    },
    apca: apcaContrast(composedFg, { ...bg, alpha: 1 }),
  };
}

/**
 * APCA Lc value per APCA-W3 0.1.9 (SACAM 0.98G).
 * Reference: https://github.com/Myndex/SAPC-APCA
 * Returned value is rounded to 2 decimals.
 *  - Positive Lc: dark text on light bg
 *  - Negative Lc: light text on dark bg
 */
export function apcaContrast(fg: OklchColor, bg: OklchColor): number {
  const fgRgb = toRgb({ mode: "oklch", ...oklchObj(fg) });
  const bgRgb = toRgb({ mode: "oklch", ...oklchObj(bg) });
  if (!fgRgb || !bgRgb) return 0;

  const Ytxt = sapcLuminance(fgRgb.r ?? 0, fgRgb.g ?? 0, fgRgb.b ?? 0);
  const Ybg = sapcLuminance(bgRgb.r ?? 0, bgRgb.g ?? 0, bgRgb.b ?? 0);

  return round(sapcContrast(Ytxt, Ybg), 2);
}

const SA98G = {
  mainTRC: 2.4,
  Rco: 0.2126729,
  Gco: 0.7151522,
  Bco: 0.072175,
  normBG: 0.56,
  normTXT: 0.57,
  revTXT: 0.62,
  revBG: 0.65,
  blkThrs: 0.022,
  blkClmp: 1.414,
  scaleBoW: 1.14,
  scaleWoB: 1.14,
  loBoWoffset: 0.027,
  loWoBoffset: 0.027,
  deltaYmin: 0.0005,
  loClip: 0.1,
};

function sapcLuminance(r: number, g: number, b: number): number {
  const R = clamp(r, 0, 1) ** SA98G.mainTRC;
  const G = clamp(g, 0, 1) ** SA98G.mainTRC;
  const B = clamp(b, 0, 1) ** SA98G.mainTRC;
  return SA98G.Rco * R + SA98G.Gco * G + SA98G.Bco * B;
}

function sapcContrast(Ytxt: number, Ybg: number): number {
  const txt = Ytxt < SA98G.blkThrs
    ? Ytxt + (SA98G.blkThrs - Ytxt) ** SA98G.blkClmp
    : Ytxt;
  const bg = Ybg < SA98G.blkThrs
    ? Ybg + (SA98G.blkThrs - Ybg) ** SA98G.blkClmp
    : Ybg;

  if (Math.abs(bg - txt) < SA98G.deltaYmin) return 0;

  let SAPC = 0;
  let outputContrast = 0;

  if (bg > txt) {
    // Dark text on light background
    SAPC = (bg ** SA98G.normBG - txt ** SA98G.normTXT) * SA98G.scaleBoW;
    outputContrast = SAPC < SA98G.loClip ? 0 : SAPC - SA98G.loBoWoffset;
  } else {
    // Light text on dark background
    SAPC = (bg ** SA98G.revBG - txt ** SA98G.revTXT) * SA98G.scaleWoB;
    outputContrast = SAPC > -SA98G.loClip ? 0 : SAPC + SA98G.loWoBoffset;
  }

  return outputContrast * 100;
}

