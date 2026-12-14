import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { signSongFilePath, uploadSongFile } from "@/lib/storage";
import { createSongFileUploadFn, signSongFileUrlsFn } from "@/server/functions/song-files";

vi.mock("@/server/functions/song-files", () => ({
  createSongFileUploadFn: vi.fn(),
  signSongFileUrlsFn: vi.fn(),
}));

const EIGHT_HOURS_IN_SECONDS = 8 * 60 * 60;
const signMock = vi.mocked(signSongFileUrlsFn);
const createUploadMock = vi.mocked(createSongFileUploadFn);

function signEveryPath({ data }: { data: { paths: string[] } }) {
  return Promise.resolve(
    Object.fromEntries(data.paths.map((path) => [path, `https://files.test/${path}?signed`])),
  );
}

describe("signSongFilePath", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    signMock.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should sign every path asked for in the same tick with one server call", async () => {
    signMock.mockImplementation(signEveryPath as never);

    const pending = Promise.all([
      signSongFilePath("org/one.pdf"),
      signSongFilePath("org/two.pdf"),
      signSongFilePath("org/three.png"),
    ]);

    expect(signMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10);

    await expect(pending).resolves.toEqual([
      "https://files.test/org/one.pdf?signed",
      "https://files.test/org/two.pdf?signed",
      "https://files.test/org/three.png?signed",
    ]);
    expect(signMock).toHaveBeenCalledTimes(1);
    expect(signMock).toHaveBeenCalledWith({
      data: {
        paths: ["org/one.pdf", "org/two.pdf", "org/three.png"],
        expiresInSeconds: EIGHT_HOURS_IN_SECONDS,
      },
    });
  });

  it("should send a path once when it is asked for several times", async () => {
    signMock.mockImplementation(signEveryPath as never);

    const pending = Promise.all([
      signSongFilePath("org/one.pdf"),
      signSongFilePath("org/one.pdf"),
      signSongFilePath("org/two.pdf"),
      signSongFilePath("org/one.pdf"),
    ]);

    await vi.advanceTimersByTimeAsync(10);

    const urls = await pending;

    expect(signMock).toHaveBeenCalledTimes(1);
    expect(signMock.mock.calls[0][0]).toEqual({
      data: { paths: ["org/one.pdf", "org/two.pdf"], expiresInSeconds: EIGHT_HOURS_IN_SECONDS },
    });
    expect(urls).toEqual([
      "https://files.test/org/one.pdf?signed",
      "https://files.test/org/one.pdf?signed",
      "https://files.test/org/two.pdf?signed",
      "https://files.test/org/one.pdf?signed",
    ]);
  });

  it("should reject every waiter when the server call fails", async () => {
    const failure = new Error("You are not a member of this organization");

    signMock.mockRejectedValue(failure);

    const settled = Promise.allSettled([
      signSongFilePath("org/one.pdf"),
      signSongFilePath("org/one.pdf"),
      signSongFilePath("org/two.pdf"),
    ]);

    await vi.advanceTimersByTimeAsync(10);

    expect(await settled).toEqual([
      { status: "rejected", reason: failure },
      { status: "rejected", reason: failure },
      { status: "rejected", reason: failure },
    ]);
    expect(signMock).toHaveBeenCalledTimes(1);
  });

  it("should reject only the path the server returned no URL for", async () => {
    signMock.mockResolvedValue({ "org/one.pdf": "https://files.test/org/one.pdf?signed" } as never);

    const settled = Promise.allSettled([
      signSongFilePath("org/one.pdf"),
      signSongFilePath("org/gone.pdf"),
    ]);

    await vi.advanceTimersByTimeAsync(10);

    const [found, missing] = await settled;

    expect(found).toEqual({ status: "fulfilled", value: "https://files.test/org/one.pdf?signed" });
    expect(missing.status).toBe("rejected");
    expect((missing as PromiseRejectedResult).reason.message).toBe(
      "No signed URL returned for org/gone.pdf",
    );
  });

  it("should start a new batch after the previous one was sent", async () => {
    signMock.mockImplementation(signEveryPath as never);

    const first = signSongFilePath("org/one.pdf");

    await vi.advanceTimersByTimeAsync(10);
    await first;

    const second = signSongFilePath("org/two.pdf");

    await vi.advanceTimersByTimeAsync(10);
    await second;

    expect(signMock).toHaveBeenCalledTimes(2);
    expect(signMock.mock.calls[1][0]).toEqual({
      data: { paths: ["org/two.pdf"], expiresInSeconds: EIGHT_HOURS_IN_SECONDS },
    });
  });

  it("should batch paths with different expiries separately", async () => {
    signMock.mockImplementation(signEveryPath as never);

    const pending = Promise.all([
      signSongFilePath("org/one.pdf", 60),
      signSongFilePath("org/two.pdf"),
    ]);

    await vi.advanceTimersByTimeAsync(10);
    await pending;

    expect(signMock).toHaveBeenCalledTimes(2);
    expect(signMock).toHaveBeenCalledWith({
      data: { paths: ["org/one.pdf"], expiresInSeconds: 60 },
    });
    expect(signMock).toHaveBeenCalledWith({
      data: { paths: ["org/two.pdf"], expiresInSeconds: EIGHT_HOURS_IN_SECONDS },
    });
  });
});

describe("uploadSongFile", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    createUploadMock.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("should ask the server for an upload URL, PUT the file there and return the path", async () => {
    const file = new File(["%PDF-1.4"], "Amazing Grace (G).pdf", { type: "application/pdf" });

    createUploadMock.mockResolvedValue({
      path: "organizations/org-1/abc.pdf",
      uploadUrl: "https://upload.test/abc?signed",
    } as never);
    fetchMock.mockResolvedValue({ ok: true, status: 200 });

    await expect(uploadSongFile({ organizationId: "org-1", file })).resolves.toBe(
      "organizations/org-1/abc.pdf",
    );
    expect(createUploadMock).toHaveBeenCalledWith({
      data: {
        organizationId: "org-1",
        fileName: "Amazing Grace (G).pdf",
        contentType: "application/pdf",
      },
    });
    expect(fetchMock).toHaveBeenCalledWith("https://upload.test/abc?signed", {
      method: "PUT",
      headers: { "Content-Type": "application/pdf" },
      body: file,
    });
  });

  it("should fall back to a generic content type when the browser gives none", async () => {
    const file = new File(["data"], "chart.unknown");

    createUploadMock.mockResolvedValue({
      path: "organizations/org-1/abc.unknown",
      uploadUrl: "https://upload.test/abc",
    } as never);
    fetchMock.mockResolvedValue({ ok: true, status: 200 });

    await uploadSongFile({ organizationId: "org-1", file });

    expect(createUploadMock.mock.calls[0][0]).toMatchObject({
      data: { contentType: "application/octet-stream" },
    });
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      headers: { "Content-Type": "application/octet-stream" },
    });
  });

  it("should throw when storage refuses the upload", async () => {
    const file = new File(["data"], "chart.pdf", { type: "application/pdf" });

    createUploadMock.mockResolvedValue({
      path: "organizations/org-1/abc.pdf",
      uploadUrl: "https://upload.test/abc",
    } as never);
    fetchMock.mockResolvedValue({ ok: false, status: 413 });

    await expect(uploadSongFile({ organizationId: "org-1", file })).rejects.toThrow(
      "Upload failed with status 413",
    );
  });

  it("should not upload anything when the server refuses to issue an upload URL", async () => {
    const file = new File(["data"], "chart.pdf", { type: "application/pdf" });
    const failure = new Error("You are not a member of this organization");

    createUploadMock.mockRejectedValue(failure);

    await expect(uploadSongFile({ organizationId: "org-1", file })).rejects.toBe(failure);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
