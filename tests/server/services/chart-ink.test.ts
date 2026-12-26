// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ChartInkStroke } from "@/components/charts/ink/ink-types";
import type { Actor } from "@/server/services/access";
import {
  listChartInk,
  listFilesWithLastingInk,
  listSetInkOnOtherCharts,
  summarizeChartInk,
  syncChartInk,
} from "@/server/services/chart-ink";
import { createSetlist, deleteSetlist } from "@/server/services/setlists";
import { createSong, updateSong } from "@/server/services/songs";
import { setStorageForTests } from "@/server/storage";
import type { Song, SongFile } from "@/types";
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

describe("chart ink", () => {
  let context: TestContext;
  let home: TestOrganization;
  let other: TestOrganization;
  let member: Actor;
  let outsider: Actor;
  let foreignFile: SongFile;
  let foreignSetlistId: string;

  let nextDrawnAt = Date.UTC(2026, 0, 1);

  function createStroke(
    songFileId: string,
    overrides: Partial<ChartInkStroke> = {},
  ): ChartInkStroke {
    nextDrawnAt += 1000;

    return {
      id: randomUUID(),
      drawnAt: nextDrawnAt,
      songFileId,
      page: 1,
      tool: "pen",
      color: "#d92d20",
      size: 4.5,
      opacity: 1,
      hasPressure: true,
      points: [
        [10, 20, 0.5],
        [30.25, 40.5, 0.75],
      ],
      ...overrides,
    };
  }

  async function createSongWithCharts(
    organization: TestOrganization,
    keys: string[],
  ): Promise<{ song: Song; files: SongFile[] }> {
    const song = await createSong(context.database, organization.owner, {
      organizationId: organization.organizationId,
      title: `Song ${randomUUID()}`,
      keyedFiles: Object.fromEntries(
        keys.map((key) => [key, [createUploadedFile(organization.organizationId, `${key}.pdf`)]]),
      ),
    });
    const keyedFiles = song.keyedFiles as Record<string, SongFile[]>;

    return { song, files: keys.map((key) => keyedFiles[key][0]) };
  }

  async function createSetlistId(organization: TestOrganization, name: string): Promise<string> {
    const created = await createSetlist(context.database, organization.owner, {
      name,
      date: "2026-03-01T10:00:00.000Z",
      organizationId: organization.organizationId,
    });

    return created.id;
  }

  async function listIds(songFileId: string, setlistId?: string): Promise<string[]> {
    const strokes = await listChartInk(context.database, member, {
      songFileIds: [songFileId],
      setlistId,
    });

    return strokes.map((stroke) => stroke.id);
  }

  beforeAll(async () => {
    context = await createTestContext();
    setStorageForTests(createFakeStorage().driver);
    home = await createTestOrganization(context, "Home Church");
    other = await createTestOrganization(context, "Other Church");
    member = await addTestMember(context, home.organizationId);
    outsider = await createActor(context, "Outsider");
    [foreignFile] = (await createSongWithCharts(other, ["G"])).files;
    foreignSetlistId = await createSetlistId(other, "Their Sunday");
  });

  afterAll(() => {
    setStorageForTests(undefined);
  });

  it("should keep both strokes when two people write on the same page", async () => {
    const [file] = (await createSongWithCharts(home, ["G"])).files;
    const mine = createStroke(file.id);
    const theirs = createStroke(file.id, { tool: "highlighter", color: "#facc15", opacity: 0.35 });

    await syncChartInk(context.database, member, { puts: [mine], removes: [] });
    await syncChartInk(context.database, home.owner, { puts: [theirs], removes: [] });

    const strokes = await listChartInk(context.database, member, { songFileIds: [file.id] });

    expect(strokes).toHaveLength(2);
    expect(strokes).toEqual(expect.arrayContaining([mine, theirs]));
  });

  it("should end with the same rows when the same sync is sent twice", async () => {
    const [file] = (await createSongWithCharts(home, ["G"])).files;
    const kept = createStroke(file.id);
    const erased = createStroke(file.id);

    await syncChartInk(context.database, member, { puts: [erased], removes: [] });

    const call = { puts: [kept], removes: [erased.id] };
    const first = await syncChartInk(context.database, member, call);
    const afterFirst = await listChartInk(context.database, member, { songFileIds: [file.id] });
    const second = await syncChartInk(context.database, member, call);

    expect(first).toEqual({ skippedStrokeIds: [] });
    expect(second).toEqual(first);
    expect(afterFirst).toEqual([kept]);
    await expect(
      listChartInk(context.database, member, { songFileIds: [file.id] }),
    ).resolves.toEqual(afterFirst);
  });

  it("should restore a stroke that is removed and then put again", async () => {
    const [file] = (await createSongWithCharts(home, ["G"])).files;
    const stroke = createStroke(file.id);

    await syncChartInk(context.database, member, { puts: [stroke], removes: [] });
    await syncChartInk(context.database, member, { puts: [], removes: [stroke.id] });
    await expect(listIds(file.id)).resolves.toEqual([]);

    await syncChartInk(context.database, member, { puts: [stroke], removes: [] });
    await expect(
      listChartInk(context.database, member, { songFileIds: [file.id] }),
    ).resolves.toEqual([stroke]);
  });

  it("should list strokes in the order they were drawn, even when one sync saves them all or one is erased and restored", async () => {
    const [file] = (await createSongWithCharts(home, ["G"])).files;
    const drawn = [createStroke(file.id), createStroke(file.id), createStroke(file.id)];
    const ids = drawn.map((stroke) => stroke.id);

    await syncChartInk(context.database, member, { puts: drawn, removes: [] });
    await expect(listIds(file.id)).resolves.toEqual(ids);

    await syncChartInk(context.database, member, { puts: [], removes: [ids[0]] });
    await syncChartInk(context.database, member, { puts: [drawn[0]], removes: [] });
    await expect(listIds(file.id)).resolves.toEqual(ids);
  });

  it("should name only the files with ink that shows every time", async () => {
    const { files } = await createSongWithCharts(home, ["G", "D", "E"]);
    const [lasting, setOnly, bare] = files;
    const sunday = await createSetlistId(home, "Sunday");

    await syncChartInk(context.database, member, {
      puts: [createStroke(lasting.id), createStroke(setOnly.id, { setlistId: sunday })],
      removes: [],
    });

    await expect(
      listFilesWithLastingInk(context.database, member, {
        songFileIds: [lasting.id, setOnly.id, bare.id],
      }),
    ).resolves.toEqual([lasting.id]);
    await expect(
      listFilesWithLastingInk(context.database, outsider, { songFileIds: [lasting.id] }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("should reject someone who is not a member and leave the ink untouched", async () => {
    const [file] = (await createSongWithCharts(home, ["G"])).files;
    const stroke = createStroke(file.id);

    await syncChartInk(context.database, member, { puts: [stroke], removes: [] });

    await expect(
      listChartInk(context.database, outsider, { songFileIds: [file.id] }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      syncChartInk(context.database, outsider, { puts: [createStroke(file.id)], removes: [] }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      summarizeChartInk(context.database, outsider, { songFileId: file.id }),
    ).rejects.toMatchObject({ code: "not_found" });
    await syncChartInk(context.database, outsider, { puts: [], removes: [stroke.id] });
    await syncChartInk(context.database, other.owner, { puts: [], removes: [stroke.id] });

    await expect(listIds(file.id)).resolves.toEqual([stroke.id]);
  });

  it("should reject another organization's chart file and setlist", async () => {
    const [file] = (await createSongWithCharts(home, ["G"])).files;
    const homeSetlistId = await createSetlistId(home, "Sunday");

    await expect(
      listChartInk(context.database, member, { songFileIds: [file.id, foreignFile.id] }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      syncChartInk(context.database, member, {
        puts: [createStroke(file.id), createStroke(foreignFile.id)],
        removes: [],
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      syncChartInk(context.database, member, {
        puts: [createStroke(file.id, { setlistId: foreignSetlistId })],
        removes: [],
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      listChartInk(context.database, member, {
        songFileIds: [file.id],
        setlistId: foreignSetlistId,
      }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      listSetInkOnOtherCharts(context.database, other.owner, {
        setlistId: homeSetlistId,
        songFileIds: [foreignFile.id],
      }),
    ).rejects.toMatchObject({ code: "not_found" });

    await expect(listIds(file.id)).resolves.toEqual([]);
  });

  it("should not let a stroke id that another organization already uses be overwritten", async () => {
    const [file] = (await createSongWithCharts(home, ["G"])).files;
    const stroke = createStroke(file.id);

    await syncChartInk(context.database, member, { puts: [stroke], removes: [] });

    const result = await syncChartInk(context.database, other.owner, {
      puts: [createStroke(foreignFile.id, { id: stroke.id, color: "#111111" })],
      removes: [],
    });

    expect(result).toEqual({ skippedStrokeIds: [stroke.id] });
    await expect(
      listChartInk(context.database, member, { songFileIds: [file.id] }),
    ).resolves.toEqual([stroke]);
  });

  it("should skip and report a put whose chart file or setlist is gone, and save the rest", async () => {
    const [file] = (await createSongWithCharts(home, ["G"])).files;
    const saved = createStroke(file.id);
    const orphan = createStroke(randomUUID());
    const forGoneSet = createStroke(file.id, { setlistId: randomUUID() });
    const result = await syncChartInk(context.database, member, {
      puts: [saved, orphan, forGoneSet],
      removes: [],
    });

    expect(result).toEqual({ skippedStrokeIds: [orphan.id, forGoneSet.id] });
    await expect(listIds(file.id)).resolves.toEqual([saved.id]);
  });

  it("should delete a chart file's ink when the file is removed from its song", async () => {
    const { song, files } = await createSongWithCharts(home, ["G", "D"]);
    const [gone, stays] = files;
    const setlistId = await createSetlistId(home, "Sunday");
    const kept = createStroke(stays.id);

    await syncChartInk(context.database, member, {
      puts: [createStroke(gone.id), createStroke(gone.id, { setlistId }), kept],
      removes: [],
    });
    await updateSong(context.database, member, {
      songId: song.id,
      patch: { removeFilePaths: [gone.path] },
    });

    await expect(
      listChartInk(context.database, member, { songFileIds: [gone.id, stays.id], setlistId }),
    ).resolves.toEqual([kept]);
  });

  it("should delete only a setlist's own ink when the setlist is deleted", async () => {
    const [file] = (await createSongWithCharts(home, ["G"])).files;
    const sunday = await createSetlistId(home, "Sunday");
    const easter = await createSetlistId(home, "Easter");
    const everyTime = createStroke(file.id);
    const forSunday = createStroke(file.id, { setlistId: sunday });
    const forEaster = createStroke(file.id, { setlistId: easter });

    await syncChartInk(context.database, member, {
      puts: [everyTime, forSunday, forEaster],
      removes: [],
    });

    expect(await listIds(file.id, sunday)).toEqual(
      expect.arrayContaining([everyTime.id, forSunday.id]),
    );
    expect(await listIds(file.id, sunday)).toHaveLength(2);
    expect(await listIds(file.id)).toEqual([everyTime.id]);

    await deleteSetlist(context.database, member, { setlistId: sunday });

    expect(await listIds(file.id)).toEqual([everyTime.id]);
    expect(await listIds(file.id, easter)).toEqual(
      expect.arrayContaining([everyTime.id, forEaster.id]),
    );
  });

  it("should move a stroke from a setlist to every time when it is put again without the setlist", async () => {
    const [file] = (await createSongWithCharts(home, ["G"])).files;
    const sunday = await createSetlistId(home, "Sunday");
    const stroke = createStroke(file.id, { setlistId: sunday });

    await syncChartInk(context.database, member, { puts: [stroke], removes: [] });
    await expect(listIds(file.id)).resolves.toEqual([]);

    await syncChartInk(context.database, home.owner, {
      puts: [{ ...stroke, setlistId: undefined }],
      removes: [],
    });

    await expect(
      listChartInk(context.database, member, { songFileIds: [file.id] }),
    ).resolves.toEqual([{ ...stroke, setlistId: undefined }]);
  });

  it("should count a chart's pen marks and the setlists that have their own", async () => {
    const [file, untouched] = (await createSongWithCharts(home, ["G", "D"])).files;
    const sunday = await createSetlistId(home, "Sunday");
    const easter = await createSetlistId(home, "Easter");

    await syncChartInk(context.database, member, {
      puts: [
        createStroke(file.id),
        createStroke(file.id, { page: 2 }),
        createStroke(file.id, { setlistId: sunday }),
        createStroke(file.id, { setlistId: sunday }),
        createStroke(file.id, { setlistId: easter }),
      ],
      removes: [],
    });

    await expect(
      summarizeChartInk(context.database, member, { songFileId: file.id }),
    ).resolves.toEqual({ strokeCount: 5, setlistCount: 2 });
    await expect(
      summarizeChartInk(context.database, member, { songFileId: untouched.id }),
    ).resolves.toEqual({ strokeCount: 0, setlistCount: 0 });
  });

  it("should name the other charts of a song that carry this setlist's ink", async () => {
    const { song, files } = await createSongWithCharts(home, ["G", "D", "E"]);
    const [inG, inD, inE] = files;
    const [elsewhere] = (await createSongWithCharts(home, ["A"])).files;
    const sunday = await createSetlistId(home, "Sunday");
    const easter = await createSetlistId(home, "Easter");

    await syncChartInk(context.database, member, {
      puts: [
        createStroke(inD.id, { setlistId: sunday }),
        createStroke(inD.id, { setlistId: sunday, page: 2 }),
        createStroke(inE.id, { setlistId: easter }),
        createStroke(inE.id),
        createStroke(inG.id, { setlistId: sunday }),
        createStroke(elsewhere.id, { setlistId: sunday }),
      ],
      removes: [],
    });

    await expect(
      listSetInkOnOtherCharts(context.database, member, {
        setlistId: sunday,
        songFileIds: [inG.id],
      }),
    ).resolves.toEqual([{ songFileId: inD.id, songId: song.id, musicalKey: "D" }]);
    await expect(
      listSetInkOnOtherCharts(context.database, member, {
        setlistId: sunday,
        songFileIds: [inG.id, inD.id],
      }),
    ).resolves.toEqual([]);
  });

  it("should reject strokes and calls outside the limits and save nothing from the call", async () => {
    const [file] = (await createSongWithCharts(home, ["G"])).files;
    const tooLong = Array.from({ length: 5001 }, (): [number, number, number] => [1, 2, 0.5]);
    const badStrokes: Array<Partial<ChartInkStroke>> = [
      { tool: "eraser" as ChartInkStroke["tool"] },
      { color: "red" },
      { size: 0 },
      { size: 1000 },
      { opacity: 1.5 },
      { page: 0 },
      { page: 1.5 },
      { points: [] },
      { points: tooLong },
      { points: [[1, Number.POSITIVE_INFINITY, 0.5]] },
      { points: [[1, Number.NaN, 0.5]] },
      { id: "not-a-uuid" },
    ];

    for (const overrides of badStrokes) {
      await expect(
        syncChartInk(context.database, member, {
          puts: [createStroke(file.id), createStroke(file.id, overrides)],
          removes: [],
        }),
      ).rejects.toMatchObject({ code: "invalid" });
    }

    const repeated = createStroke(file.id);

    await expect(
      syncChartInk(context.database, member, { puts: [repeated], removes: [repeated.id] }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      syncChartInk(context.database, member, {
        puts: Array.from({ length: 501 }, () => createStroke(file.id)),
        removes: [],
      }),
    ).rejects.toMatchObject({ code: "invalid" });

    await expect(listIds(file.id)).resolves.toEqual([]);
  });

  it("should accept a stroke at the point limit and a full sync call", async () => {
    const [file] = (await createSongWithCharts(home, ["G"])).files;
    const longest = createStroke(file.id, {
      points: Array.from({ length: 5000 }, (_unused, index): [number, number, number] => [
        index / 10,
        2,
        0.5,
      ]),
    });

    await syncChartInk(context.database, member, {
      puts: [longest, ...Array.from({ length: 499 }, () => createStroke(file.id))],
      removes: [],
    });

    const strokes = await listChartInk(context.database, member, { songFileIds: [file.id] });

    expect(strokes).toHaveLength(500);
    expect(strokes.find((stroke) => stroke.id === longest.id)?.points).toHaveLength(5000);
  });
});
