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
      askedKey="C"
      teamKey="E"
      originalKey="G"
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
  it("should name the team's key first, and offer a capo but no other key", () => {
    renderKeys({ onEditTeamKey: vi.fn() });

    expect(screen.getByText("Team's key")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Your capo" })).toBeInTheDocument();
    expect(screen.getByText("Only you see what you pick here")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Keys" })).not.toBeInTheDocument();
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

  it("should offer all keys and no capo where no team plays the song", async () => {
    const { onPickKey } = renderKeys({ teamKey: undefined });

    expect(screen.queryByRole("group", { name: "Your capo" })).not.toBeInTheDocument();
    expect(screen.getByText("Only you see it in C, until you close this chart.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "G, the original key" }));
    expect(onPickKey).toHaveBeenLastCalledWith("G");
  });

  it("should pick no capo when the chart could not be shown in the asked key", () => {
    renderKeys({ keyOnScreen: "G", askedKey: "C" });

    expect(screen.getByText("The chart is still in G.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { pressed: true })).not.toBeInTheDocument();
  });

  it("should offer the page as uploaded and close to show it", async () => {
    const onShow = vi.fn();
    const onOpenChange = vi.fn();

    renderKeys({ original: { isShown: false, onShow }, onOpenChange });
    await userEvent.click(screen.getByRole("button", { name: "Show original, in G" }));

    expect(onShow).toHaveBeenCalledOnce();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("should show the picked capo while the chart is on its way to it", () => {
    renderKeys({ keyOnScreen: "G", askedKey: "C", isChanging: true, waitText: "Changing to C." });

    expect(screen.getByRole("button", { name: "Capo 4 C shapes", pressed: true })).toBeInTheDocument();
    expect(screen.getByText("Changing to C.")).toBeInTheDocument();
  });

  it("should say why in place of capos when the chart can't change", () => {
    renderKeys({
      keyOnScreen: "G",
      askedKey: "E",
      fixedReason: "The app can't change printed notes to E.",
    });

    expect(screen.getByText("The app can't change printed notes to E.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Your capo" })).not.toBeInTheDocument();
  });

  it("should open the team's key from beside its letter, saying who that is for", async () => {
    const onEditTeamKey = vi.fn();

    renderKeys({ onEditTeamKey });
    await userEvent.click(screen.getByRole("button", { name: "Change for everyone" }));

    expect(onEditTeamKey).toHaveBeenCalledOnce();
  });

  it.each([
    ["the team's key alone", { keyOnScreen: "E", askedKey: "E" }, "Team's key E"],
    ["the capo beside the team's key", {}, "Team's key E, capo 4, C shapes"],
    ["a chart that is not in the team's key", { keyOnScreen: "G", askedKey: "E" }, "Team's key E, chart in G"],
    ["the key on screen where there is no team", { teamKey: undefined }, "Key C"],
    ["a change on its way where there is no team", { teamKey: undefined, keyOnScreen: "G", isChanging: true }, "Key G, changing to C"],
  ])("should show %s on the button", (_name, overrides, label) => {
    renderKeys({ ...overrides, isOpen: false });

    expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
  });

  it("should say on the key that a message is put away", () => {
    renderKeys({ isOpen: false, isNoticeResting: true });

    expect(screen.getByRole("button", { name: /has a message/ })).toBeInTheDocument();
  });
});
