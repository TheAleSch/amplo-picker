import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Hero } from "./hero";

type Stats = { fps: number; gpuMs: number | null };
const canvas = vi.hoisted(() => ({
  onFrameStats: undefined as ((s: Stats) => void) | undefined,
}));

vi.mock("./godray-canvas", () => ({
  GodRayCanvas: (props: { onFrameStats?: (s: Stats) => void }) => {
    canvas.onFrameStats = props.onFrameStats;
    return null;
  },
}));

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Hero frame stats", () => {
  it("requests stats only while the tuner panel is open", () => {
    render(<Hero />);
    expect(canvas.onFrameStats).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: "tune halo" }));
    expect(canvas.onFrameStats).toBeTypeOf("function");
    act(() => canvas.onFrameStats?.({ fps: 60, gpuMs: null }));
    expect(screen.getByText(/60 fps/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "close tuner" }));
    expect(canvas.onFrameStats).toBeUndefined();

    // Reopening must not flash the reading from the previous session.
    fireEvent.click(screen.getByRole("button", { name: "tune halo" }));
    expect(screen.getByText("measuring…")).toBeInTheDocument();
  });

  it("stays off in production until the tuner is unlocked", () => {
    vi.stubEnv("NODE_ENV", "production");
    render(<Hero />);
    expect(screen.queryByRole("button", { name: "tune halo" })).toBeNull();
    expect(canvas.onFrameStats).toBeUndefined();

    for (const key of "tunehalo") fireEvent.keyDown(document.body, { key });
    expect(screen.getByRole("button", { name: "close tuner" })).toBeVisible();
    expect(canvas.onFrameStats).toBeTypeOf("function");
  });
});
