import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Hero } from "./hero";
import { InstallTabs } from "./install-tabs";
import { PreviewTabs } from "./preview-tabs";

vi.mock("./godray-canvas", () => ({ GodRayCanvas: () => null }));

beforeAll(() => {
  // happy-dom has no layout, so observers never need to fire.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

function expectPanelFor(tabName: string) {
  const tab = screen.getByRole("tab", { name: tabName });
  const panel = screen.getByRole("tabpanel", { name: tabName });
  expect(tab).toHaveAttribute("aria-selected", "true");
  expect(tab).toHaveAttribute("aria-controls", panel.id);
  return panel;
}

describe("InstallTabs", () => {
  it("links the active tab to a panel and follows arrow keys", async () => {
    render(<InstallTabs url="https://example.com/x.json" />);
    expect(expectPanelFor("pnpm")).toHaveTextContent("pnpm dlx");

    const pnpm = screen.getByRole("tab", { name: "pnpm" });
    pnpm.focus();
    fireEvent.keyDown(pnpm, { key: "ArrowRight" });
    await waitFor(() =>
      expect(expectPanelFor("yarn")).toHaveTextContent("yarn dlx"),
    );
    expect(screen.getByRole("tab", { name: "yarn" })).toHaveFocus();
  });
});

describe("PreviewTabs", () => {
  it("links tabs to panels, follows arrow keys and keeps the preview mounted", async () => {
    render(<PreviewTabs preview={<input aria-label="demo" />} code="const a = 1" />);
    const demo = screen.getByLabelText("demo");
    expect(expectPanelFor("Preview")).toContainElement(demo);
    expect(screen.queryByText("const a = 1")).toBeNull();

    const preview = screen.getByRole("tab", { name: "Preview" });
    preview.focus();
    fireEvent.keyDown(preview, { key: "ArrowRight" });
    await waitFor(() =>
      expect(expectPanelFor("Code")).toHaveTextContent("const a = 1"),
    );
    expect(demo).toBeInTheDocument();
    expect(demo).not.toBeVisible();
  });
});

describe("Hero variant switch", () => {
  it("is a labelled group of toggle buttons", () => {
    render(<Hero />);
    const group = screen.getByRole("group", { name: "Component variant" });
    const base = screen.getByRole("button", { name: /Base UI/ });
    const radix = screen.getByRole("button", { name: "Radix UI" });
    expect(group).toContainElement(base);
    expect(base).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(radix);
    expect(radix).toHaveAttribute("aria-pressed", "true");
    expect(base).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText(/fill-picker-radix\.json/)).toBeInTheDocument();
  });
});
