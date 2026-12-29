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

/** Opens one of the parts that stay away until they are asked for. */
function openSection(name: string | RegExp) {
  return userEvent.click(screen.getByRole("button", { name, expanded: false }));
}

describe("ViewerKeys", () => {
  it("should start with one key and keep the rest away until it is asked for", async () => {
    renderKeys({ onEditTeamKey: vi.fn() });

    expect(screen.getByRole("button", { name: "C, all keys" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Keys" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Change the team's key" })).not.toBeInTheDocument();

    await openSection(/all keys/);
    expect(screen.getByRole("group", { name: "Keys" })).toBeInTheDocument();

    await openSection("More");
    expect(screen.queryByRole("group", { name: "Keys" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change the team's key" })).toBeInTheDocument();
  });

  it("should go back to the team's key with one tap", async () => {
    const { onPickKey } = renderKeys();

    await userEvent.click(screen.getByRole("button", { name: "Back to E" }));
    expect(onPickKey).toHaveBeenLastCalledWith(undefined);
  });

  it("should offer no way back while the team's key is on screen", () => {
    renderKeys({ keyOnScreen: "E", askedKey: "E" });

    expect(screen.queryByRole("button", { name: /^Back to/ })).not.toBeInTheDocument();
  });

  it("should go to the key a capo is picked for", async () => {
    const { onPickKey } = renderKeys();

    await openSection("Capo");
    await userEvent.click(screen.getByRole("button", { name: "Capo 2, play in D" }));

    expect(onPickKey).toHaveBeenLastCalledWith("D");
  });

  it("should offer no capo where no team plays the song", () => {
    renderKeys({ teamKey: undefined });

    expect(screen.queryByRole("button", { name: "Capo" })).not.toBeInTheDocument();
  });

  it("should light the key that is on the page when the picked one could not be shown", async () => {
    renderKeys({ keyOnScreen: "G", askedKey: "C" });
    await openSection("G, all keys");

    expect(screen.getByRole("button", { name: "G, original", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "C", pressed: false })).toBeInTheDocument();
  });

  it("should show the picked key while the chart is on its way to it", () => {
    renderKeys({ keyOnScreen: "G", askedKey: "C", isChanging: true, waitText: "Changing to C." });

    expect(screen.getByRole("button", { name: "C, all keys" })).toBeInTheDocument();
    expect(screen.getByText("Changing to C.")).toBeInTheDocument();
  });

  it("should offer no keys while the page's own is in doubt", () => {
    renderKeys({ keyOnScreen: "G", askedKey: "E", doubtfulKeys: ["G", "D"], notice: "G or D?" });

    expect(screen.getByText("G or D?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /all keys/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Capo" })).not.toBeInTheDocument();
  });

  it.each([
    ["the key on its way", { keyOnScreen: "G", askedKey: "C", isChanging: true }, "C"],
    ["no key while the page's own is in doubt", { keyOnScreen: "G", doubtfulKeys: ["G", "D"] }, undefined],
  ])("should start a change for the team with %s", async (_name, overrides, expected) => {
    const onEditTeamKey = vi.fn();

    renderKeys({ ...overrides, onEditTeamKey });
    await openSection("More");
    await userEvent.click(screen.getByRole("button", { name: "Change the team's key" }));

    expect(onEditTeamKey).toHaveBeenCalledWith(expected);
  });

  it("should say on the key that a message is put away", () => {
    renderKeys({ isOpen: false, isNoticeResting: true });

    expect(screen.getByRole("button", { name: /has a message/ })).toBeInTheDocument();
  });
});
