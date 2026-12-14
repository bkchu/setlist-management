import { createSongFileUploadFn, signSongFileUrlsFn } from "@/server/functions/song-files";

type Waiter = { resolve: (url: string) => void; reject: (reason: unknown) => void };

const BATCH_WINDOW_MS = 10;
const DEFAULT_EXPIRY_SECONDS = 8 * 60 * 60;
const FALLBACK_CONTENT_TYPE = "application/octet-stream";

const pendingBatches = new Map<number, Map<string, Waiter[]>>();

async function flushBatch(expiresIn: number): Promise<void> {
  const waitersByPath = pendingBatches.get(expiresIn);

  pendingBatches.delete(expiresIn);

  if (!waitersByPath) {
    return;
  }

  try {
    const urls = await signSongFileUrlsFn({
      data: { paths: [...waitersByPath.keys()], expiresInSeconds: expiresIn },
    });

    waitersByPath.forEach((waiters, path) => {
      const url = urls[path];

      waiters.forEach((waiter) => {
        if (url) {
          waiter.resolve(url);
        } else {
          waiter.reject(new Error(`No signed URL returned for ${path}`));
        }
      });
    });
  } catch (error) {
    waitersByPath.forEach((waiters) => {
      waiters.forEach((waiter) => waiter.reject(error));
    });
  }
}

/**
 * Returns a signed download URL for a chart file.
 * Every path asked for within the same 10 ms (and with the same expiry) is signed in one server call, so a setlist page makes one request instead of one per chart.
 */
function signSongFilePath(filePath: string, expiresIn = DEFAULT_EXPIRY_SECONDS): Promise<string> {
  return new Promise((resolve, reject) => {
    let waitersByPath = pendingBatches.get(expiresIn);

    if (!waitersByPath) {
      waitersByPath = new Map();
      pendingBatches.set(expiresIn, waitersByPath);
      setTimeout(() => void flushBatch(expiresIn), BATCH_WINDOW_MS);
    }

    waitersByPath.set(filePath, [...(waitersByPath.get(filePath) ?? []), { resolve, reject }]);
  });
}

/** Uploads a chart file straight to storage and returns the path to save on the song. */
async function uploadSongFile({
  organizationId,
  file,
}: {
  organizationId: string;
  file: File;
}): Promise<string> {
  const contentType = file.type || FALLBACK_CONTENT_TYPE;
  const { path, uploadUrl } = await createSongFileUploadFn({
    data: { organizationId, fileName: file.name, contentType },
  });
  // The upload URL is signed for this exact content type, so the header has to match it.
  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });

  if (!response.ok) {
    throw new Error(`Upload failed with status ${response.status}`);
  }

  return path;
}

export { signSongFilePath, uploadSongFile };
