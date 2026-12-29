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

/** Opens the 12 keys, which only few people need. */
async function openKeys() {
  await openSection("More");
  await userEvent.click(screen.getByRole("button", { name: "See it in another key" }));
}

describe("ViewerKeys", () => {
  it("should name the song's key first and keep the other keys away until they are asked for", async () => {
    renderKeys({ onEditTeamKey: vi.fn() });

    expect(screen.getByText("The team plays in E.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Keys" })).not.toBeInTheDocument();

    await openKeys();
    expect(screen.getByRole("group", { name: "Keys" })).toBeInTheDocument();
  });

  it("should say what to do with the capo and that the song still sounds in the team's key", () => {
    renderKeys();

    expect(screen.getByRole("button", { name: "Capo 4 C shapes", pressed: true })).toBeInTheDocument();
    expect(
      screen.getByText("Put the capo on fret 4 and play what you see. It sounds in E."),
    ).toBeInTheDocument();
  });

  it("should go back to the team's key with one tap", async () => {
    const { onPickKey } = renderKeys();

    await userEvent.click(screen.getByRole("button", { name: "No capo", pressed: false }));
    expect(onPickKey).toHaveBeenLastCalledWith(undefined);
  });

  it("should show no capo as picked while the team's key is on screen", () => {
    renderKeys({ keyOnScreen: "E", askedKey: "E" });

    expect(screen.getByRole("button", { name: "No capo", pressed: true })).toBeInTheDocument();
  });

  it("should go to the shapes a capo is picked for", async () => {
    const { onPickKey } = renderKeys();

    await userEvent.click(screen.getByRole("button", { name: "Capo 2 D shapes" }));

    expect(onPickKey).toHaveBeenLastCalledWith("D");
  });

  it("should offer a picked capo that is not among the open shapes too", () => {
    renderKeys({ keyOnScreen: "Eb", askedKey: "Eb" });

    expect(screen.getByRole("button", { name: "Capo 1 Eb shapes", pressed: true })).toBeInTheDocument();
  });

  it("should call it another key, not a capo, when no capo gets there", () => {
    renderKeys({ keyOnScreen: "F", askedKey: "F" });

    expect(screen.getByText("You switched your chart to F.")).toBeInTheDocument();
  });

  it("should offer the way back by name from a key no capo reaches", async () => {
    const { onPickKey } = renderKeys({ keyOnScreen: "F", askedKey: "F" });

    await userEvent.click(screen.getByRole("button", { name: "Back to E" }));
    expect(onPickKey).toHaveBeenLastCalledWith(undefined);
  });

  it("should offer no capo where no team plays the song", () => {
    renderKeys({ teamKey: undefined });

    expect(screen.queryByRole("group", { name: "Capo" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "C, all keys" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to G" })).toBeInTheDocument();
  });

  it("should light the key that is on the page when the picked one could not be shown", async () => {
    renderKeys({ keyOnScreen: "G", askedKey: "C" });
    expect(screen.getByText("The chart is still in G.")).toBeInTheDocument();
    await openKeys();

    expect(screen.getByRole("button", { name: "G, original", pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "C", pressed: false })).toBeInTheDocument();
  });

  it("should show the picked capo while the chart is on its way to it", () => {
    renderKeys({ keyOnScreen: "G", askedKey: "C", isChanging: true, waitText: "Changing to C." });

    expect(screen.getByRole("button", { name: "Capo 4 C shapes", pressed: true })).toBeInTheDocument();
    expect(screen.getByText("Changing to C.")).toBeInTheDocument();
  });

  it("should offer no keys while the page's own is in doubt", async () => {
    renderKeys({ keyOnScreen: "G", askedKey: "E", doubtfulKeys: ["G", "D"], notice: "G or D?" });

    expect(screen.getByText("G or D?")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Capo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "More" })).not.toBeInTheDocument();
  });

  it("should not suggest a guitarist's shapes as the team's new key", async () => {
    const onEditTeamKey = vi.fn();

    renderKeys({ onEditTeamKey });
    await userEvent.click(screen.getByRole("button", { name: "Change the key for the whole team" }));
    expect(onEditTeamKey).toHaveBeenLastCalledWith(undefined);

    await openKeys();
    await userEvent.click(screen.getByRole("button", { name: "Change the whole team to C" }));
    expect(onEditTeamKey).toHaveBeenLastCalledWith("C");
  });

  it.each([
    ["the team's key alone", { keyOnScreen: "E", askedKey: "E" }, "Key E"],
    ["the capo beside the song's key", {}, "Key E, capo 4, C shapes"],
    ["a key no capo reaches", { keyOnScreen: "F", askedKey: "F" }, "Key E, shown in F, You changed it"],
    ["a chart that is not in the key", { keyOnScreen: "G", askedKey: "E" }, "Key E, chart in G"],
    ["a change on its way", { keyOnScreen: "G", isChanging: true }, "Key E, changing"],
    ["the key on screen where there is no team key", { teamKey: undefined }, "Key C"],
  ])("should show %s on the button", (_name, overrides, label) => {
    renderKeys({ ...overrides, isOpen: false });

    expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
  });

  it("should say on the key that a message is put away", () => {
    renderKeys({ isOpen: false, isNoticeResting: true });

    expect(screen.getByRole("button", { name: /has a message/ })).toBeInTheDocument();
  });
});
