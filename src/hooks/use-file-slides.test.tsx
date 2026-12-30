import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Song, SongFile } from "@/types";
import { useFileSlides } from "./use-file-slides";

const signPath = vi.hoisted(() => vi.fn());

vi.mock("@/lib/storage", () => ({ signSongFilePath: signPath }));
vi.mock("@/server/functions/chart-readings", () => ({
  listChartReadingsFn: vi.fn(async () => []),
  startChartReadingFn: vi.fn(),
  sendChartPageFn: vi.fn(),
  failChartReadingFn: vi.fn(),
}));

function makeFile(key: string): SongFile {
  return {
    id: `file-${key}`,
    name: `${key}.png`,
    path: `org/${key}.png`,
    type: "image/png",
    size: 1,
    createdAt: "",
    updatedAt: "",
  };
}

const song = {
  id: "song",
  title: "Song",
  artist: "",
  files: [],
  keyedFiles: { D: [makeFile("D")], G: [makeFile("G")] },
} as unknown as Song;
const songs = [song];
const showAll = () => true;

describe("useFileSlides", () => {
  beforeEach(() => signPath.mockReset());

  it("should keep the chart on screen when the one for a new key never arrives", async () => {
    signPath.mockImplementation(async (path?: string) => {
      if (path?.includes("G")) {
        throw new Error("offline");
      }

      return `https://example.test/${path}`;
    });

    const queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(
      ({ keyResolver }: { keyResolver: () => string }) =>
        useFileSlides({ songs, songFilter: showAll, keyResolver }),
      { wrapper, initialProps: { keyResolver: () => "D" } },
    );

    await waitFor(() => expect(result.current.flattenedSlides).toHaveLength(1));
    rerender({ keyResolver: () => "G" });
    await waitFor(() => expect(signPath.mock.calls.filter(([path]) => path?.includes("G"))).toHaveLength(3), {
      timeout: 6000,
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false), { timeout: 3000 });

    expect(result.current.flattenedSlides.map(({ id }) => id)).toEqual(["file-D"]);
  }, 12_000);
});
