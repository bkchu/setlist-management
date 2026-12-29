import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { SetlistSong, SongFile } from "@/types";
import { SetlistSongList } from "./SetlistSongList";

const song = {
  id: "entry",
  songId: "song",
  order: 0,
  key: "E",
  notes: "",
  song: { id: "song", title: "Cornerstone" },
} as unknown as SetlistSong;

function renderList(overrides: Partial<ComponentProps<typeof SetlistSongList>> = {}) {
  render(
    <TooltipProvider>
      <SetlistSongList
        songs={[song]}
        onReorder={vi.fn()}
        onEdit={vi.fn()}
        onRemove={vi.fn()}
        rowsBySetlistSongId={
          new Map([["entry", { readiness: { kind: "ready", key: "E" }, memo: { kind: "none" } }]])
        }
        {...overrides}
      />
    </TooltipProvider>,
  );
}

describe("SetlistSongList", () => {
  it("should give a key back to everyone where there is a way back", async () => {
    const onUndoKey = vi.fn();

    renderList({
      keyChanges: new Map([
        ["song", { text: "You changed the key from D to E today.", undoKey: "D", isOld: false }],
      ]),
      onUndoKey,
    });
    await userEvent.click(screen.getByRole("button", { name: "Back to D for everyone" }));

    expect(onUndoKey).toHaveBeenCalledWith("song", "D");
  });

  it("should offer no way back from a change that only has news", () => {
    renderList({
      keyChanges: new Map([
        ["song", { text: "Sarah Kim changed the key from D to E today.", isOld: false }],
      ]),
    });

    expect(screen.getByText("Sarah Kim changed the key from D to E today.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Back to/ })).not.toBeInTheDocument();
  });

  it("should say which capo this person picked, and take it off with one tap", async () => {
    const onUseTeamKey = vi.fn();

    renderList({
      ownCharts: new Map([
        ["song", { text: "You picked capo 4 (C shapes), just for you.", undoLabel: "Back to no capo" }],
      ]),
      onUseTeamKey,
    });
    await userEvent.click(screen.getByRole("button", { name: "Back to no capo" }));

    expect(onUseTeamKey).toHaveBeenCalledWith("song");
  });

  it("should open the chords the app guessed at from the row", async () => {
    const onCheckChords = vi.fn();

    renderList({
      rowsBySetlistSongId: new Map([
        [
          "entry",
          {
            readiness: { kind: "ready", key: "E" },
            memo: { kind: "none" },
            doubt: { chart: { id: "chart" } as SongFile, count: 4 },
          },
        ],
      ]),
      onCheckChords,
    });
    await userEvent.click(screen.getByRole("button", { name: "Check them" }));

    expect(onCheckChords).toHaveBeenCalledWith("entry");
  });
});
