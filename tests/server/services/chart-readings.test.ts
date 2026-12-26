// @vitest-environment node
import { randomUUID } from "node:crypto";
import jpeg from "jpeg-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { chartReadingCalls, chartReadings } from "@/db/schema";
import { MAX_CHART_READ_PAGES, MAX_PAGES_READ_PER_ORGANIZATION_PER_DAY } from "@/lib/limits";
import { setChartReaderForTests } from "@/server/chart-reader";
import type { PageFindings } from "@/server/chart-reader";
import type { Actor } from "@/server/services/access";
import {
  editChartChords,
  failChartReading,
  listChartReadings,
  readChartPage,
  setChartKey,
  startChartReading,
} from "@/server/services/chart-readings";
import { createSetlist, getSetlist, updateSetlist } from "@/server/services/setlists";
import { createSong, deleteSong, getSong } from "@/server/services/songs";
import { setStorageForTests } from "@/server/storage";
import type { SongFile } from "@/types";
import { createTestContext } from "../test-db";
import type { TestContext } from "../test-db";
import {
  addTestMember,
  createActor,
  createFakeStorage,
  createTestOrganization,
  createUploadedFile,
} from "./helpers";
import type { TestOrganization } from "./helpers";

const PAGE_WIDTH = 500;
const PAGE_HEIGHT = 800;

/** A yellow page with black bars where the chords sit. */
function createPageJpeg(width = PAGE_WIDTH, height = PAGE_HEIGHT): Uint8Array {
  const data = Buffer.alloc(width * height * 4, 255);

  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const isInk = row >= 100 && row < 120 && column >= 50 && column < 260 && column % 50 < 40;

      data.set(isInk ? [0, 0, 0, 255] : [255, 240, 150, 255], (row * width + column) * 4);
    }
  }

  return new Uint8Array(jpeg.encode({ width, height, data }, 95).data);
}

function createFindings(overrides: Partial<PageFindings> = {}): PageFindings {
  return {
    kind: "chords",
    key: "D",
    chords: [
      { chord: "D", box: [50, 100, 90, 120], erase: [], isSure: true },
      { chord: "A/C#", box: [200, 100, 260, 120], erase: [[270, 95, 300, 125]], isSure: true },
    ],
    ...overrides,
  };
}

describe("chart readings", () => {
  const pageJpeg = createPageJpeg();
  const findChords = vi.fn();
  let context: TestContext;
  let home: TestOrganization;
  let member: Actor;
  let outsider: Actor;

  beforeAll(async () => {
    context = await createTestContext();
    setStorageForTests(createFakeStorage().driver);
    home = await createTestOrganization(context);
    member = await addTestMember(context, home.organizationId);
    outsider = await createActor(context, "Outsider");
  });

  beforeEach(async () => {
    await context.database.delete(chartReadingCalls);
    findChords.mockReset();
    findChords.mockImplementation(async () => ({
      findings: createFindings(),
      usage: { inputTokens: 5000, outputTokens: 900 },
    }));
    setChartReaderForTests({ model: "test-model", findChords });
  });

  afterAll(() => {
    setChartReaderForTests(undefined);
    setStorageForTests(undefined);
  });

  /** Creates a song with one chart, filed under a key when one is given. */
  async function createChart(musicalKey?: string): Promise<{ songId: string; file: SongFile }> {
    const file = createUploadedFile(home.organizationId, "chart.jpg");
    const song = await createSong(context.database, home.owner, {
      organizationId: home.organizationId,
      title: "Build My Life",
      ...(musicalKey ? { keyedFiles: { [musicalKey]: [file] } } : { files: [file] }),
    });

    return { songId: song.id, file };
  }

  async function readChart(file: SongFile, ...pages: PageFindings[]): Promise<void> {
    const { runId } = await startChartReading(context.database, member, {
      songFileId: file.id,
      pageCount: Math.max(1, pages.length),
    });

    for (const [index, findings] of pages.entries()) {
      findChords.mockResolvedValueOnce({ findings, usage: { inputTokens: 1, outputTokens: 1 } });
      await readChartPage(context.database, member, {
        songFileId: file.id,
        runId,
        page: index + 1,
        jpeg: pageJpeg,
      });
    }
  }

  async function findReading(file: SongFile) {
    const [reading] = await listChartReadings(context.database, member, { songFileIds: [file.id] });

    return reading;
  }

  it("should file a new chart under the key its chords are in and store them in page units", async () => {
    const { songId, file } = await createChart();

    await readChart(file, createFindings());

    const song = await getSong(context.database, member, { songId });
    const reading = await findReading(file);

    expect(song.files).toEqual([]);
    expect(song.keyedFiles?.D?.[0].reading).toEqual({
      status: "ready",
      key: "D",
      unsureCount: 0,
      needsKeyCheck: false,
    });
    expect(reading.pages[0].chords[0].box).toEqual([100, 200, 180, 240]);
    expect(reading.pages[0].chords[1].erase).toEqual([[540, 190, 600, 250]]);
  });

  it("should sample the paper and ink colors around a chord", async () => {
    const { file } = await createChart();

    await readChart(file, createFindings());

    const [chord] = (await findReading(file)).pages[0].chords;
    const paper = [1, 3, 5].map((start) => Number.parseInt(chord.paper.slice(start, start + 2), 16));
    const ink = [1, 3, 5].map((start) => Number.parseInt(chord.ink.slice(start, start + 2), 16));

    expect(paper[0]).toBeGreaterThan(240);
    expect(paper[2]).toBeLessThan(180);
    expect(Math.max(...ink)).toBeLessThan(40);
  });

  it("should file a minor song under its own letter", async () => {
    const { songId, file } = await createChart();

    await readChart(file, createFindings({ key: "Em" }));

    const song = await getSong(context.database, member, { songId });

    expect(song.keyedFiles?.E?.[0].reading).toMatchObject({ status: "ready", key: "Em" });
  });

  it("should wait for every page before the chart counts as read", async () => {
    const { file } = await createChart();
    const { runId } = await startChartReading(context.database, member, {
      songFileId: file.id,
      pageCount: 2,
    });
    const page = { songFileId: file.id, runId, jpeg: pageJpeg };

    await readChartPage(context.database, member, { ...page, page: 2 });
    expect((await findReading(file)).status).toBe("reading");

    await readChartPage(context.database, member, { ...page, page: 1 });

    const reading = await findReading(file);

    expect(reading.status).toBe("ready");
    expect(reading.pages.map((saved) => saved.page)).toEqual([1, 2]);
  });

  it.each([
    ["sheet_music", [createFindings(), createFindings({ kind: "sheet_music", chords: [] })]],
    ["no_chords", [createFindings({ kind: "no_chords", chords: [] })]],
    ["no_chords", [createFindings({ chords: [] })]],
  ] as const)("should end as %s and leave the chart without a key", async (status, pages) => {
    const { songId, file } = await createChart();

    await readChart(file, ...pages);

    const song = await getSong(context.database, member, { songId });

    expect(song.files?.[0].reading).toMatchObject({ status, unsureCount: 0 });
    expect(song.files?.[0].reading?.key).toBeUndefined();
  });

  it("should ask a person about unsure chords and about names it cannot move, then become ready", async () => {
    const { file } = await createChart();

    await readChart(
      file,
      createFindings({
        chords: [
          { chord: "D", box: [50, 100, 90, 120], erase: [], isSure: false },
          { chord: "H7", box: [100, 100, 140, 120], erase: [], isSure: true },
          { chord: "G", box: [200, 100, 240, 120], erase: [], isSure: true },
        ],
      }),
    );

    const asked = await findReading(file);

    expect(asked).toMatchObject({ status: "review", unsureCount: 2 });

    const [first, second] = asked.pages[0].chords;

    await editChartChords(context.database, member, {
      songFileId: file.id,
      edits: [
        { type: "confirm", id: first.id },
        { type: "confirm", id: second.id },
      ],
    });
    expect(await findReading(file)).toMatchObject({ status: "review", unsureCount: 1 });

    await editChartChords(context.database, member, {
      songFileId: file.id,
      edits: [{ type: "rename", id: second.id, chord: "A7" }],
    });

    const answered = await findReading(file);

    expect(answered).toMatchObject({ status: "ready", unsureCount: 0 });
    expect(answered.pages[0].chords[1]).toMatchObject({ chord: "A7", isEdited: true });
  });

  it("should ask a person about a chord whose box holds only blank paper", async () => {
    const { file } = await createChart();

    await readChart(
      file,
      createFindings({
        chords: [
          { chord: "D", box: [50, 100, 90, 120], erase: [], isSure: true },
          { chord: "G", box: [50, 400, 90, 420], erase: [], isSure: true },
        ],
      }),
    );

    const [printed, blank] = (await findReading(file)).pages[0].chords;

    expect(printed.isSure).toBe(true);
    expect(blank.isSure).toBe(false);
  });

  it("should add and remove chords by hand and refuse a name that is not a chord", async () => {
    const { file } = await createChart();

    await readChart(file, createFindings());

    const [first] = (await findReading(file)).pages[0].chords;

    await editChartChords(context.database, member, {
      songFileId: file.id,
      edits: [
        { type: "remove", id: first.id },
        { type: "add", page: 1, chord: "Bm", box: [100, 300, 140, 320] },
      ],
    });

    const chords = (await findReading(file)).pages[0].chords;

    expect(chords.map((chord) => chord.chord)).toEqual(["A/C#", "Bm"]);
    await expect(
      editChartChords(context.database, member, {
        songFileId: file.id,
        edits: [{ type: "rename", id: chords[0].id, chord: "Verse" }],
      }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("should ask which key is right when the chords do not match the filed key, and carry the answer to setlists", async () => {
    const { songId, file } = await createChart("G");
    const created = await createSetlist(context.database, member, {
      organizationId: home.organizationId,
      name: "Sunday",
      date: "2027-01-03T16:00:00.000Z",
    });
    const setlist = await updateSetlist(context.database, member, {
      setlistId: created.id,
      payload: { songs: [{ songId, key: "G" }], expectedUpdatedAt: created.updatedAt },
    });

    await readChart(file, createFindings({ key: "D" }));
    expect(await findReading(file)).toMatchObject({ status: "review", needsKeyCheck: true });

    await setChartKey(context.database, member, { songFileId: file.id, musicalKey: "D" });

    const song = await getSong(context.database, member, { songId });
    const updated = await getSetlist(context.database, member, { setlistId: setlist.id });

    expect(song.keyedFiles?.D?.[0].reading).toMatchObject({ status: "ready", needsKeyCheck: false });
    expect(updated.songs[0].key).toBe("D");
    expect(updated.updatedAt > setlist.updatedAt).toBe(true);
  });

  it("should leave setlists alone when the filed key was right", async () => {
    const { songId, file } = await createChart("G");

    await readChart(file, createFindings({ key: "D" }));
    await setChartKey(context.database, member, { songFileId: file.id, musicalKey: "G" });

    const song = await getSong(context.database, member, { songId });

    expect(song.keyedFiles?.G?.[0].reading).toMatchObject({ status: "ready", needsKeyCheck: false });
  });

  it("should mark the chart failed when the reader fails, and read it on the next try", async () => {
    const { file } = await createChart();
    const { runId } = await startChartReading(context.database, member, {
      songFileId: file.id,
      pageCount: 1,
    });

    findChords.mockRejectedValueOnce(new Error("overloaded"));
    await expect(
      readChartPage(context.database, member, {
        songFileId: file.id,
        runId,
        page: 1,
        jpeg: pageJpeg,
      }),
    ).rejects.toThrow("overloaded");
    expect((await findReading(file)).status).toBe("failed");

    await readChart(file, createFindings());
    expect((await findReading(file)).status).toBe("ready");
  });

  it("should drop pages and failures from an older try", async () => {
    const { file } = await createChart();
    const older = await startChartReading(context.database, member, {
      songFileId: file.id,
      pageCount: 1,
    });

    await readChart(file, createFindings());
    await failChartReading(context.database, member, { songFileId: file.id, runId: older.runId });

    expect((await findReading(file)).status).toBe("ready");
    await expect(
      readChartPage(context.database, member, {
        songFileId: file.id,
        runId: older.runId,
        page: 1,
        jpeg: pageJpeg,
      }),
    ).rejects.toMatchObject({ code: "conflict" });
  });

  it("should count a reading that stopped halfway as failed after a few minutes", async () => {
    const { file } = await createChart();

    await startChartReading(context.database, member, { songFileId: file.id, pageCount: 1 });
    await context.database
      .update(chartReadings)
      .set({ startedAt: new Date(Date.now() - 6 * 60 * 1000) });

    expect((await findReading(file)).status).toBe("failed");
  });

  it("should stop at the daily limit, which deleting the song does not reset", async () => {
    const { songId, file } = await createChart();

    await readChart(file, createFindings());
    await deleteSong(context.database, member, { songId });

    const [call] = await context.database.select().from(chartReadingCalls);

    expect(call).toMatchObject({ organizationId: home.organizationId, model: "test-model" });

    await context.database.insert(chartReadingCalls).values(
      Array.from({ length: MAX_PAGES_READ_PER_ORGANIZATION_PER_DAY - 1 }, () => ({
        organizationId: home.organizationId,
        model: "test-model",
      })),
    );

    const next = await createChart();

    await expect(
      startChartReading(context.database, member, { songFileId: next.file.id, pageCount: 1 }),
    ).rejects.toMatchObject({ code: "invalid", message: expect.stringContaining("tomorrow") });
  });

  it("should refuse charts with too many pages, images that are not JPEGs and images too large to read", async () => {
    const { file } = await createChart();

    await expect(
      startChartReading(context.database, member, {
        songFileId: file.id,
        pageCount: MAX_CHART_READ_PAGES + 1,
      }),
    ).rejects.toMatchObject({ code: "invalid" });

    const { runId } = await startChartReading(context.database, member, {
      songFileId: file.id,
      pageCount: 1,
    });
    const page = { songFileId: file.id, runId, page: 1 };

    await expect(
      readChartPage(context.database, member, { ...page, jpeg: new Uint8Array([1, 2, 3]) }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      readChartPage(context.database, member, { ...page, jpeg: createPageJpeg(10, 2600) }),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(findChords).not.toHaveBeenCalled();
  });

  it("should say so when the server has no key for the reader", async () => {
    const { file } = await createChart();

    vi.stubEnv("ANTHROPIC_API_KEY", "");
    setChartReaderForTests(undefined);

    await expect(
      startChartReading(context.database, member, { songFileId: file.id, pageCount: 1 }),
    ).rejects.toMatchObject({ code: "invalid" });
    vi.unstubAllEnvs();
  });

  it("should hide charts from people outside the organization", async () => {
    const { file } = await createChart();

    await readChart(file, createFindings());

    const chart = { songFileId: file.id };
    const calls = [
      startChartReading(context.database, outsider, { ...chart, pageCount: 1 }),
      readChartPage(context.database, outsider, {
        ...chart,
        runId: randomUUID(),
        page: 1,
        jpeg: pageJpeg,
      }),
      failChartReading(context.database, outsider, { ...chart, runId: randomUUID() }),
      editChartChords(context.database, outsider, {
        ...chart,
        edits: [{ type: "remove", id: "1-0" }],
      }),
      setChartKey(context.database, outsider, { ...chart, musicalKey: "E" }),
    ];
    const results = await Promise.allSettled(calls);

    results.forEach((result) => {
      expect(result).toMatchObject({ status: "rejected", reason: { code: "not_found" } });
    });
    expect(
      await listChartReadings(context.database, outsider, { songFileIds: [file.id] }),
    ).toEqual([]);
  });
});
