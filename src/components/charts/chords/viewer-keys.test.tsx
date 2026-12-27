import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { ViewerKeys } from "./viewer-keys";

const penTap = {
  onPointerUp: vi.fn(),
  onClickCapture: vi.fn(),
  style: {},
} as unknown as ComponentProps<typeof ViewerKeys>["penTap"];

function renderKeys(overrides: Partial<ComponentProps<typeof ViewerKeys>> = {}) {
  const onPickKey = vi.fn();

  render(
    <ViewerKeys
      keyOnScreen="C"
      doubtfulKeys={[]}
      askedKey="C"
      teamKey="E"
      originalKey="G"
      uploadedKeys={["G"]}
      isChanging={false}
      isOpen
      onOpenChange={vi.fn()}
      onPickKey={onPickKey}
      penTap={penTap}
      {...overrides}
    />,
  );

  return { onPickKey };
}

describe("ViewerKeys", () => {
  it("should go back to the team's key and to the original from the keys themselves", async () => {
    const { onPickKey } = renderKeys();

    await userEvent.click(screen.getByRole("button", { name: "E, team" }));
    expect(onPickKey).toHaveBeenLastCalledWith("E");

    await userEvent.click(screen.getByRole("button", { name: /^G, .*original/ }));
    expect(onPickKey).toHaveBeenLastCalledWith("G");
  });

  it("should light the key that is on the page when the picked one could not be shown", () => {
    renderKeys({ keyOnScreen: "G", askedKey: "C" });

    expect(screen.getByRole("button", { name: /^G,/, pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^C,/, pressed: false })).toBeInTheDocument();
  });

  it("should light the picked key while the chart is on its way to it", () => {
    renderKeys({ keyOnScreen: "G", askedKey: "C", isChanging: true, waitText: "Changing to C." });

    expect(screen.getByRole("button", { name: /^C,/, pressed: true })).toBeInTheDocument();
  });

  it("should mark both keys in doubt and call neither the original", () => {
    renderKeys({ keyOnScreen: "G", askedKey: "E", doubtfulKeys: ["G", "D"] });

    expect(screen.getByRole("button", { name: "G, chart?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "D, chart?" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /original$/i })).not.toBeInTheDocument();
  });

  it.each([
    ["the key on its way", { keyOnScreen: "G", askedKey: "C", isChanging: true }, "C"],
    ["no key while the page's own is in doubt", { keyOnScreen: "G", doubtfulKeys: ["G", "D"] }, undefined],
  ])("should start a change for the team with %s", async (_name, overrides, expected) => {
    const onEditTeamKey = vi.fn();

    renderKeys({ ...overrides, onEditTeamKey });
    await userEvent.click(screen.getByRole("button", { name: "Change the team's key" }));

    expect(onEditTeamKey).toHaveBeenCalledWith(expected);
  });

  it("should say on the key that a message is put away", () => {
    renderKeys({ isOpen: false, isNoticeResting: true });

    expect(screen.getByRole("button", { name: /has a message/ })).toBeInTheDocument();
  });
});
