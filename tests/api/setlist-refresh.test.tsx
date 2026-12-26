import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGetSetlist } from "@/api/setlists/get";
import { useGetSetlistsByOrganization } from "@/api/setlists/list";
import { useUpdateSetlist, useUpdateSetlistSong, useUpdateSetlistSongs } from "@/api/setlists/put";
import { useGetSongsByOrganization } from "@/api/songs/list";
import { ServerFnError } from "@/lib/server-fn-error";
import type { Setlist, SetlistSong } from "@/types";

const server = vi.hoisted(() => ({
  getSetlistFn: vi.fn(),
  listSetlistsFn: vi.fn(),
  updateSetlistFn: vi.fn(),
  updateSetlistSongFn: vi.fn(),
  listSongsFn: vi.fn(),
}));

vi.mock("@/server/functions/setlists", () => server);
vi.mock("@/server/functions/songs", () => server);

const SETLIST_ID = "setlist-1";

function buildSong(id: string, key: string): SetlistSong {
  return {
    id,
    songId: `song-${id}`,
    order: 1,
    key,
    notes: "",
    title: id,
    artist: "",
    song: { id: `song-${id}`, title: id, artist: "" },
  };
}

function buildSetlist(updatedAt: string, songs: SetlistSong[]): Setlist {
  return { id: SETLIST_ID, name: "Sunday", date: updatedAt, createdAt: updatedAt, updatedAt, songs };
}

/** Acts like the device being put to sleep and woken up. */
function wakeDevice() {
  act(() => {
    window.dispatchEvent(new Event("visibilitychange"));
  });
}

describe("setlist data on a device left open", () => {
  let queryClient: QueryClient;
  let stored: Setlist;

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    queryClient = new QueryClient();
    stored = buildSetlist("2026-01-01T00:00:00.000Z", [buildSong("a", "D"), buildSong("b", "G")]);
    server.getSetlistFn.mockImplementation(async () => stored);
    server.listSetlistsFn.mockImplementation(async () => [stored]);
    server.listSongsFn.mockResolvedValue([]);
    server.updateSetlistFn.mockImplementation(async ({ data }) => {
      const { payload } = data;

      if (payload.songs && payload.expectedUpdatedAt !== stored.updatedAt) {
        throw new ServerFnError("conflict", "This setlist changed. Try again.");
      }

      stored = {
        ...stored,
        songs: payload.songs ?? stored.songs,
        updatedAt: new Date(Date.parse(stored.updatedAt) + 1).toISOString(),
      };

      return stored;
    });
    server.updateSetlistSongFn.mockImplementation(async () => stored);
  });

  afterEach(() => {
    queryClient.clear();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("should show a key changed elsewhere after the device wakes, keeping the old copy on screen meanwhile", async () => {
    const { result } = renderHook(() => useGetSetlist({ setlistId: SETLIST_ID }), { wrapper });

    await waitFor(() => expect(result.current.data?.songs[0].key).toBe("D"));
    stored = buildSetlist("2026-01-02T00:00:00.000Z", [buildSong("a", "E")]);
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    wakeDevice();

    expect(result.current.data?.songs[0].key).toBe("D");
    await waitFor(() => expect(result.current.data?.songs[0].key).toBe("E"));
  });

  it("should not ask the server again when the device wakes within 30 seconds", async () => {
    const { result } = renderHook(() => useGetSetlist({ setlistId: SETLIST_ID }), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    wakeDevice();
    await act(() => vi.advanceTimersByTimeAsync(100));

    expect(server.getSetlistFn).toHaveBeenCalledTimes(1);
  });

  it("should check again when a setlist is reopened", async () => {
    const first = renderHook(() => useGetSetlist({ setlistId: SETLIST_ID }), { wrapper });

    await waitFor(() => expect(first.result.current.data).toBeDefined());
    first.unmount();
    stored = buildSetlist("2026-01-02T00:00:00.000Z", [buildSong("a", "E")]);
    await act(() => vi.advanceTimersByTimeAsync(31_000));

    const second = renderHook(() => useGetSetlist({ setlistId: SETLIST_ID }), { wrapper });

    await waitFor(() => expect(second.result.current.data?.songs[0].key).toBe("E"));
  });

  it("should also refresh the setlist list and the song list, where charts come from", async () => {
    const { result } = renderHook(
      () => ({
        setlists: useGetSetlistsByOrganization("org-1"),
        songs: useGetSongsByOrganization("org-1"),
      }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.songs.isSuccess).toBe(true));
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    wakeDevice();

    await waitFor(() => expect(server.listSongsFn).toHaveBeenCalledTimes(2));
    expect(server.listSetlistsFn).toHaveBeenCalledTimes(2);
  });

  it("should send only the setlist's name and date when it is renamed", async () => {
    const { result } = renderHook(() => useUpdateSetlist(), { wrapper });

    await act(() => result.current.mutateAsync({ id: SETLIST_ID, payload: { name: "Easter" } }));

    expect(server.updateSetlistFn.mock.calls[0][0].data.payload).toEqual({
      name: "Easter",
      date: undefined,
    });
  });

  it("should send only the edited field of a song", async () => {
    const { result } = renderHook(() => useUpdateSetlistSong(), { wrapper });

    await act(() =>
      result.current.mutateAsync({ id: SETLIST_ID, setlistSongId: "b", changes: { notes: "Hi" } }),
    );

    expect(JSON.parse(JSON.stringify(server.updateSetlistSongFn.mock.calls[0][0].data))).toEqual({
      setlistId: SETLIST_ID,
      setlistSongId: "b",
      changes: { notes: "Hi" },
    });
  });

  it("should load the newest setlist after a refusal, so the second try works", async () => {
    const { result } = renderHook(
      () => ({
        setlist: useGetSetlist({ setlistId: SETLIST_ID }),
        songs: useUpdateSetlistSongs(),
      }),
      { wrapper },
    );
    const removeB = () =>
      result.current.songs.mutateAsync({
        id: SETLIST_ID,
        change: (songs) => songs.filter((song) => song.id !== "b"),
      });

    await waitFor(() => expect(result.current.setlist.data).toBeDefined());
    stored = buildSetlist("2026-01-02T00:00:00.000Z", [
      buildSong("a", "E"),
      buildSong("b", "G"),
      buildSong("c", "A"),
    ]);

    await act(() => expect(removeB()).rejects.toMatchObject({ code: "conflict" }));
    await waitFor(() => expect(result.current.setlist.data?.songs).toHaveLength(3));

    await act(removeB);
    expect(stored.songs.map((song) => [song.id, song.key])).toEqual([
      ["a", "E"],
      ["c", "A"],
    ]);
  });

  it("should let two quick changes build on each other", async () => {
    const { result } = renderHook(
      () => ({
        setlist: useGetSetlist({ setlistId: SETLIST_ID }),
        songs: useUpdateSetlistSongs(),
      }),
      { wrapper },
    );
    const add = (id: string) =>
      result.current.songs.mutateAsync({
        id: SETLIST_ID,
        change: (songs) => [...songs, buildSong(id, "C")],
      });

    await waitFor(() => expect(result.current.setlist.data).toBeDefined());
    await act(() => Promise.all([add("c"), add("d")]));

    expect(stored.songs.map((song) => song.id)).toEqual(["a", "b", "c", "d"]);
  });
});
