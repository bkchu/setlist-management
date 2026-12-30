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
  getChartProgress,
  listChartReadings,
  queueChartPage,
  readQueuedChartPage,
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

/** Sends a page and reads it at once, the way the background job does later. */
async function readChartPage(...input: Parameters<typeof queueChartPage>): Promise<void> {
  await readQueuedChartPage(input[0], await queueChartPage(...input));
}

describe("chart readings", () => {
  const pageJpeg = createPageJpeg();
  const findChords = vi.fn();
  const storage = createFakeStorage();
  let context: TestContext;
  let home: TestOrganization;
  let member: Actor;
  let outsider: Actor;

  beforeAll(async () => {
    context = await createTestContext();
    setStorageForTests(storage.driver);
    home = await createTestOrganization(context);
    member = await addTestMember(context, home.organizationId);
    outsider = await createActor(context, "Outsider");
  });

  beforeEach(async () => {
    await context.database.delete(chartReadingCalls);
    await context.database.delete(chartReadings);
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

  /** Creates a song with a few pages, filed under a key when one is given. */
  async function createPages(
    title: string,
    names: string[],
    musicalKey?: string,
  ): Promise<{ songId: string; files: SongFile[] }> {
    const files = names.map((name) => createUploadedFile(home.organizationId, name));
    const song = await createSong(context.database, home.owner, {
      organizationId: home.organizationId,
      title,
      ...(musicalKey ? { keyedFiles: { [musicalKey]: files } } : { files }),
    });

    return { songId: song.id, files };
  }

  async function readChart(file: SongFile, ...pages: PageFindings[]): Promise<void> {
    const { runId } = await startChartReading(context.database, member, {
      songFileId: file.id,
      pageCount: Math.max(1, pages.length),
      isRetry: true,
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
      readKey: "D",
      unsureCount: 0,
      misprintCount: 0,
    });
    expect(reading.pages[0].chords[0].box).toEqual([100, 200, 180, 240]);
    expect(reading.pages[0].chords[1].erase).toEqual([[532, 182, 608, 258]]);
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

  it("should end as sheet_music when one page is, and still file the chart under its key", async () => {
    const { songId, file } = await createChart();

    await readChart(file, createFindings(), createFindings({ kind: "sheet_music", chords: [] }));

    const song = await getSong(context.database, member, { songId });

    expect(song.keyedFiles?.D?.[0].reading).toMatchObject({ status: "sheet_music", unsureCount: 0 });
  });

  it.each([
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

  it("should put chords back the way they were when an answer is undone, a removed one included", async () => {
    const { file } = await createChart();

    await readChart(file, createFindings());

    const before = (await findReading(file)).pages[0].chords;

    await editChartChords(context.database, member, {
      songFileId: file.id,
      edits: [
        { type: "rename", id: before[0].id, chord: "Bm" },
        { type: "remove", id: before[1].id },
      ],
    });
    await editChartChords(context.database, member, {
      songFileId: file.id,
      edits: [
        { type: "restore", page: 1, chord: before[0], left: { chord: "Bm", isSure: true } },
        { type: "restore", page: 1, chord: before[1] },
      ],
    });

    expect((await findReading(file)).pages[0].chords).toEqual(before);
    await expect(
      editChartChords(context.database, member, {
        songFileId: file.id,
        edits: [{ type: "restore", page: 1, chord: { ...before[0], box: [5, 5, 5, 5] } }],
      }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("should keep what someone else made of a chord when an older answer is undone", async () => {
    const { file } = await createChart();

    await readChart(file, createFindings());

    const before = (await findReading(file)).pages[0].chords;

    await editChartChords(context.database, member, {
      songFileId: file.id,
      edits: [
        { type: "rename", id: before[0].id, chord: "G" },
        { type: "remove", id: before[1].id },
      ],
    });
    await editChartChords(context.database, member, {
      songFileId: file.id,
      edits: [
        { type: "restore", page: 1, chord: before[0], left: { chord: "Bm", isSure: true } },
        { type: "restore", page: 1, chord: before[1], left: { chord: "A/C#", isSure: true } },
      ],
    });

    expect((await findReading(file)).pages[0].chords.map(({ chord }) => chord)).toEqual(["G"]);
  });

  it("should settle a page read in the minor key and one with only lyrics along with the page that was asked about", async () => {
    const { songId, files } = await createPages("Two readings", ["one.jpg", "two.jpg", "lyrics.jpg"], "G");

    await readChart(files[0], createFindings({ key: "D" }));
    await readChart(files[1], createFindings({ key: "Bm" }));
    await readChart(files[2], createFindings({ kind: "no_chords", key: undefined, chords: [] }));
    await setChartKey(context.database, member, { songFileId: files[0].id, musicalKey: "D" });

    const { keyedFiles } = await getSong(context.database, member, { songId });

    expect(keyedFiles?.D).toHaveLength(3);
    expect(keyedFiles?.G ?? []).toHaveLength(0);
  });

  it("should give both pages of sheet music the key someone names for one", async () => {
    const { songId, files } = await createPages("Hymn", ["one.jpg", "two.jpg"]);

    for (const file of files) {
      await readChart(file, createFindings({ kind: "sheet_music", key: undefined, chords: [] }));
    }

    await setChartKey(context.database, member, { songFileId: files[0].id, musicalKey: "F" });

    const { keyedFiles } = await getSong(context.database, member, { songId });

    expect(keyedFiles?.F).toHaveLength(2);
  });

  it.each([
    ["before", ["lyrics.jpg", "chords.jpg"]],
    ["after", ["chords.jpg", "lyrics.jpg"]],
  ])("should file a page with only lyrics with the chords when it is read %s them", async (_when, order) => {
    const { songId, files } = await createPages("Lyrics page", order);

    for (const file of files) {
      await readChart(
        file,
        file.name === "lyrics.jpg"
          ? createFindings({ kind: "no_chords", key: undefined, chords: [] })
          : createFindings(),
      );
    }

    const { keyedFiles } = await getSong(context.database, member, { songId });

    expect(keyedFiles?.D).toHaveLength(2);
  });

  it("should settle every page of a song that asks the same question about its key", async () => {
    const files = ["one.jpg", "two.jpg", "other.jpg"].map((name) =>
      createUploadedFile(home.organizationId, name),
    );
    const song = await createSong(context.database, home.owner, {
      organizationId: home.organizationId,
      title: "Two pages",
      keyedFiles: { G: files },
    });

    await readChart(files[0], createFindings({ key: "D" }));
    await readChart(files[1], createFindings({ key: "D" }));
    await readChart(files[2], createFindings({ key: "F" }));
    await setChartKey(context.database, member, { songFileId: files[0].id, musicalKey: "D" });

    const { keyedFiles } = await getSong(context.database, member, { songId: song.id });

    expect(keyedFiles?.D?.map(({ id }) => id).sort()).toEqual([files[0].id, files[1].id].sort());
    expect(keyedFiles?.D?.every(({ reading }) => reading?.key === "D")).toBe(true);
    expect(keyedFiles?.G?.[0]).toMatchObject({ id: files[2].id, reading: { key: "F" } });
  });

  it.each([
    ["never read", undefined],
    ["sheet music", createFindings({ kind: "sheet_music", key: undefined, chords: [] })],
  ])("should move a page that is %s along with the page whose key was wrong", async (_state, findings) => {
    const { songId, files } = await createPages("Second page", ["one.jpg", "two.jpg"], "G");

    if (findings) {
      await readChart(files[1], findings);
    }

    await readChart(files[0], createFindings({ key: "D" }));
    await setChartKey(context.database, member, { songFileId: files[0].id, musicalKey: "D" });

    expect((await getSong(context.database, member, { songId })).keyedFiles?.D).toHaveLength(2);
  });

  it("should leave a page whose own chords are in the old key where it is", async () => {
    const { songId, files } = await createPages("Two keys", ["one.jpg", "two.jpg", "lyrics.jpg"], "G");

    await readChart(files[0], createFindings({ key: "D" }));
    await readChart(files[1], createFindings({ key: "G" }));
    await readChart(files[2], createFindings({ kind: "no_chords", key: undefined, chords: [] }));
    await setChartKey(context.database, member, { songFileId: files[0].id, musicalKey: "D" });

    const { keyedFiles } = await getSong(context.database, member, { songId });

    expect(keyedFiles?.D).toHaveLength(1);
    expect(keyedFiles?.G).toHaveLength(2);
  });

  it("should name the key the chords are in whatever the chart is filed under, and leave the team's keys alone", async () => {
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
    expect(await findReading(file)).toMatchObject({ status: "ready", key: "D" });

    await setChartKey(context.database, member, { songFileId: file.id, musicalKey: "D" });

    const song = await getSong(context.database, member, { songId });
    const updated = await getSetlist(context.database, member, { setlistId: setlist.id });

    expect(song.keyedFiles?.D?.[0].reading).toMatchObject({ status: "ready", key: "D" });
    expect(updated.songs[0].key).toBe("G");
    expect(updated.updatedAt).toBe(setlist.updatedAt);
  });

  it("should give the person the last word on the key, and find the read one again when they correct it", async () => {
    const { songId, file } = await createChart("G");

    await readChart(file, createFindings({ key: "D" }));
    // The doubt only shows once this chart's chords are known on the person's device.
    await expect(
      setChartKey(context.database, member, { songFileId: file.id, musicalKey: "G" }),
    ).rejects.toMatchObject({ code: "conflict" });
    await setChartKey(context.database, member, {
      songFileId: file.id,
      musicalKey: "G",
      isOverruling: true,
    });

    const kept = await getSong(context.database, member, { songId });

    expect(kept.keyedFiles?.G?.[0].reading).toMatchObject({
      status: "ready",
      key: "G",
      readKey: "D",
    });

    await setChartKey(context.database, member, { songFileId: file.id, musicalKey: "D" });

    const corrected = await getSong(context.database, member, { songId });

    expect(corrected.keyedFiles?.D?.[0].reading).toMatchObject({ status: "ready", key: "D" });
  });

  it("should move sheet music along with another page of it that was saved under the wrong key", async () => {
    const { songId, files } = await createPages("Score", ["one.jpg", "two.jpg"], "G");
    const notes = createFindings({ kind: "sheet_music", key: undefined, chords: [] });

    await readChart(files[0], notes);
    await readChart(files[1], notes);
    await setChartKey(context.database, member, { songFileId: files[0].id, musicalKey: "D" });

    expect((await getSong(context.database, member, { songId })).keyedFiles?.D).toHaveLength(2);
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

    // Reading ahead never pays for a failed chart again. Only a person's tap does.
    await expect(
      startChartReading(context.database, member, { songFileId: file.id, pageCount: 1 }),
    ).rejects.toMatchObject({ code: "conflict" });
    await readChart(file, createFindings());
    expect((await findReading(file)).status).toBe("ready");
  });

  it("should tell how far a chart has come and leave no page image behind", async () => {
    const { file } = await createChart();
    const { runId } = await startChartReading(context.database, member, {
      songFileId: file.id,
      pageCount: 2,
    });
    const run = { songFileId: file.id, runId };
    const first = await queueChartPage(context.database, member, {
      ...run,
      page: 1,
      jpeg: pageJpeg,
    });

    expect(findChords).not.toHaveBeenCalled();
    expect(await getChartProgress(context.database, member, run)).toEqual({
      status: "reading",
      pagesRead: [],
    });

    await readQueuedChartPage(context.database, first);
    expect(await getChartProgress(context.database, member, run)).toEqual({
      status: "reading",
      pagesRead: [1],
    });
    await expect(storage.driver.read(`chart-pages/${runId}/1.jpg`)).rejects.toThrow();

    await readChartPage(context.database, member, { ...run, page: 2, jpeg: pageJpeg });
    expect(await getChartProgress(context.database, member, run)).toEqual({
      status: "ready",
      pagesRead: [1, 2],
    });
    await expect(getChartProgress(context.database, outsider, run)).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(
      getChartProgress(context.database, member, { ...run, runId: randomUUID() }),
    ).rejects.toMatchObject({ code: "conflict" });
  });

  it("should not pay for a page twice when its job runs again or its chart was given up", async () => {
    const { file } = await createChart();
    const { runId } = await startChartReading(context.database, member, {
      songFileId: file.id,
      pageCount: 1,
    });
    const run = { songFileId: file.id, runId };
    const job = await queueChartPage(context.database, member, { ...run, page: 1, jpeg: pageJpeg });

    await readQueuedChartPage(context.database, job);
    await readQueuedChartPage(context.database, job);
    expect(findChords).toHaveBeenCalledTimes(1);

    const other = await createChart();
    const started = await startChartReading(context.database, member, {
      songFileId: other.file.id,
      pageCount: 1,
    });
    const otherRun = { songFileId: other.file.id, runId: started.runId };
    const given = await queueChartPage(context.database, member, {
      ...otherRun,
      page: 1,
      jpeg: pageJpeg,
    });

    await failChartReading(context.database, member, otherRun);
    await readQueuedChartPage(context.database, given);
    expect(findChords).toHaveBeenCalledTimes(1);
    expect((await findReading(other.file)).status).toBe("failed");
  });

  it("should mark the chart failed when its page can't be stored", async () => {
    const { file } = await createChart();
    const { runId } = await startChartReading(context.database, member, {
      songFileId: file.id,
      pageCount: 1,
    });

    vi.spyOn(storage.driver, "put").mockRejectedValueOnce(new Error("storage is down"));
    await expect(
      queueChartPage(context.database, member, {
        songFileId: file.id,
        runId,
        page: 1,
        jpeg: pageJpeg,
      }),
    ).rejects.toThrow("storage is down");
    expect((await findReading(file)).status).toBe("failed");
  });

  it("should never read a finished chart again, so nobody's fixes are lost", async () => {
    const { file } = await createChart();

    await readChart(file, createFindings());

    const [first] = (await findReading(file)).pages[0].chords;

    await editChartChords(context.database, member, {
      songFileId: file.id,
      edits: [{ type: "rename", id: first.id, chord: "Bm" }],
    });
    await expect(
      startChartReading(context.database, member, {
        songFileId: file.id,
        pageCount: 1,
        isRetry: true,
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect((await findReading(file)).pages[0].chords[0].chord).toBe("Bm");
  });

  it("should keep what the page prints for a chord left in another key, and count it until someone answers", async () => {
    const { songId, file } = await createChart();

    await readChart(
      file,
      createFindings({
        chords: [
          { chord: "A", box: [50, 100, 90, 120], erase: [], isSure: true, printed: "G" },
          { chord: "D", box: [100, 100, 140, 120], erase: [], isSure: false },
        ],
      }),
    );

    const asked = await findReading(file);
    const song = await getSong(context.database, member, { songId });

    expect(asked).toMatchObject({ status: "review", unsureCount: 2, misprintCount: 1 });
    expect(song.keyedFiles?.D?.[0].reading).toMatchObject({ unsureCount: 2, misprintCount: 1 });

    const [leftOver] = asked.pages[0].chords;

    await editChartChords(context.database, member, {
      songFileId: file.id,
      edits: [{ type: "confirm", id: leftOver.id }],
    });

    const answered = await findReading(file);

    expect(answered).toMatchObject({ unsureCount: 1, misprintCount: 0 });
    expect(answered.pages[0].chords[0]).toMatchObject({ chord: "A", isSure: true, printed: "G" });
  });

  it("should drop pages and failures from an older try", async () => {
    const { file } = await createChart();
    const older = await startChartReading(context.database, member, {
      songFileId: file.id,
      pageCount: 1,
    });

    await context.database
      .update(chartReadings)
      .set({ updatedAt: new Date(Date.now() - 6 * 60 * 1000) });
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

  it("should refuse to read a chart twice at once", async () => {
    const { file } = await createChart();
    const input = { songFileId: file.id, pageCount: 1 };

    await startChartReading(context.database, member, input);

    await expect(startChartReading(context.database, member, input)).rejects.toMatchObject({
      code: "conflict",
    });
  });

  it("should count a reading that stopped halfway as failed after a few minutes", async () => {
    const { file } = await createChart();

    await startChartReading(context.database, member, { songFileId: file.id, pageCount: 1 });
    await context.database
      .update(chartReadings)
      .set({ updatedAt: new Date(Date.now() - 6 * 60 * 1000) });

    expect((await findReading(file)).status).toBe("failed");
  });

  it("should still count a stopped reading as failed after someone sets the page's key", async () => {
    const { songId, file } = await createChart("G");

    await startChartReading(context.database, member, { songFileId: file.id, pageCount: 1 });
    await context.database
      .update(chartReadings)
      .set({ updatedAt: new Date(Date.now() - 6 * 60 * 1000) });
    await setChartKey(context.database, member, { songFileId: file.id, musicalKey: "A" });

    expect((await findReading(file)).status).toBe("failed");
    expect(await getSong(context.database, member, { songId })).toMatchObject({
      keyedFiles: { A: [{ id: file.id }] },
    });
  });

  it("should give a long chart more time with every page that comes in", async () => {
    const { file } = await createChart();
    const { runId } = await startChartReading(context.database, member, {
      songFileId: file.id,
      pageCount: 2,
    });
    const longAgo = new Date(Date.now() - 6 * 60 * 1000);

    await context.database.update(chartReadings).set({ startedAt: longAgo, updatedAt: longAgo });
    await readChartPage(context.database, member, {
      songFileId: file.id,
      runId,
      page: 1,
      jpeg: pageJpeg,
    });

    expect((await findReading(file)).status).toBe("reading");
  });

  it("should read at most three of a team's charts at once unless a person asks", async () => {
    for (let started = 0; started < 3; started += 1) {
      const { file } = await createChart();

      await startChartReading(context.database, member, { songFileId: file.id, pageCount: 1 });
    }

    const { file } = await createChart();
    const input = { songFileId: file.id, pageCount: 1 };

    await expect(startChartReading(context.database, member, input)).rejects.toMatchObject({
      code: "busy",
    });
    await expect(
      startChartReading(context.database, member, { ...input, isRetry: true }),
    ).resolves.toMatchObject({ runId: expect.any(String) });
  });

  it("should not take the key named for a page without chords as one its chords are in", async () => {
    const { songId, file } = await createChart("G");

    await readChart(file, createFindings({ kind: "no_chords", key: "C", chords: [] }));
    await editChartChords(context.database, member, {
      songFileId: file.id,
      edits: [{ type: "add", page: 1, chord: "G", box: [10, 10, 40, 30] }],
    });

    const { keyedFiles } = await getSong(context.database, member, { songId });

    expect(keyedFiles?.G?.[0].reading?.readKey).toBeUndefined();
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
