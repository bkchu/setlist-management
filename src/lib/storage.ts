import { createSongFileUploadFn, signSongFileUrlsFn } from "@/server/functions/song-files";

type Waiter = { resolve: (url: string) => void; reject: (reason: unknown) => void };

const BATCH_WINDOW_MS = 10;
// The server rejects a signing call that lists more than 500 paths.
const MAX_PATHS_PER_CALL = 500;
const DEFAULT_EXPIRY_SECONDS = 8 * 60 * 60;
const FALLBACK_CONTENT_TYPE = "application/octet-stream";
const FILE_NOT_AVAILABLE_MESSAGE = "File not available";

const pendingBatches = new Map<number, Map<string, Waiter[]>>();

async function signChunk(
  paths: string[],
  waitersByPath: Map<string, Waiter[]>,
  expiresIn: number,
): Promise<void> {
  const settle = (path: string, settleWaiter: (waiter: Waiter) => void) =>
    (waitersByPath.get(path) ?? []).forEach(settleWaiter);

  try {
    const urls = await signSongFileUrlsFn({ data: { paths, expiresInSeconds: expiresIn } });

    paths.forEach((path) => {
      // The server leaves out a path the user may not read, such as a deleted file.
      const url = Object.hasOwn(urls, path) ? urls[path] : undefined;

      settle(path, (waiter) => {
        if (url) {
          waiter.resolve(url);
        } else {
          waiter.reject(new Error(FILE_NOT_AVAILABLE_MESSAGE));
        }
      });
    });
  } catch (error) {
    paths.forEach((path) => settle(path, (waiter) => waiter.reject(error)));
  }
}

async function flushBatch(expiresIn: number): Promise<void> {
  const waitersByPath = pendingBatches.get(expiresIn);

  pendingBatches.delete(expiresIn);

  if (!waitersByPath) {
    return;
  }

  const paths = [...waitersByPath.keys()];
  const chunks: string[][] = [];

  for (let start = 0; start < paths.length; start += MAX_PATHS_PER_CALL) {
    chunks.push(paths.slice(start, start + MAX_PATHS_PER_CALL));
  }

  await Promise.all(chunks.map((chunk) => signChunk(chunk, waitersByPath, expiresIn)));
}

/**
 * Returns a signed download URL for a chart file.
 * Every path asked for within the same 10 ms (and with the same expiry) is signed in one server call, so a setlist page makes one request instead of one per chart; a path the server does not sign rejects alone with "File not available".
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
