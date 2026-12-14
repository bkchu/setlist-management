import { extname } from "node:path";
import { hasS3Config, readLocalFile, verifyLocalFileUrl, writeLocalFile } from "./storage";
import type { LocalFileMethod } from "./storage";

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const FALLBACK_CONTENT_TYPE = "application/octet-stream";

const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".txt": "text/plain; charset=utf-8",
};

function respond(status: number, message: string): Response {
  return new Response(message, { status, headers: { "Cache-Control": "no-store" } });
}

function isLocalFileMethod(method: string): method is LocalFileMethod {
  return method === "GET" || method === "PUT";
}

/** Tells whether a path is made of plain segments only, so it cannot climb out of the storage folder. */
function isPlainPath(path: string): boolean {
  const segments = path.split("/");

  return (
    segments.every((segment) => segment !== "" && segment !== "." && segment !== "..") &&
    !/[\\\0]/.test(path)
  );
}

/** Reads a request body, returning undefined as soon as it grows past the limit. */
async function readBodyWithLimit(request: Request, limit: number): Promise<Uint8Array | undefined> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) {
    return undefined;
  }

  if (!request.body) {
    return new Uint8Array();
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    total += value.byteLength;

    if (total > limit) {
      await reader.cancel();

      return undefined;
    }

    chunks.push(value);
  }

  const body = new Uint8Array(total);
  let offset = 0;

  chunks.forEach((chunk) => {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  });

  return body;
}

async function serveFile(path: string): Promise<Response> {
  let body: Uint8Array;

  try {
    body = await readLocalFile(path);
  } catch {
    return respond(404, "Not found");
  }

  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": CONTENT_TYPE_BY_EXTENSION[extname(path).toLowerCase()] ?? FALLBACK_CONTENT_TYPE,
      "Content-Length": String(body.byteLength),
      "Cache-Control": "private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function storeFile(request: Request, path: string): Promise<Response> {
  const body = await readBodyWithLimit(request, MAX_UPLOAD_BYTES);

  if (!body) {
    return respond(413, "File is larger than 25 MB");
  }

  await writeLocalFile(path, body);

  return respond(200, "Stored");
}

/**
 * Serves and stores files for the local-disk storage driver, which signs URLs pointing here.
 * Answers 404 to everything once real object storage is configured or in production.
 */
async function handleLocalFileRequest(request: Request, path: string): Promise<Response> {
  if (hasS3Config() || process.env.NODE_ENV === "production") {
    return respond(404, "Not found");
  }

  const { method } = request;
  const { searchParams } = new URL(request.url);
  const expires = Number(searchParams.get("expires") ?? Number.NaN);
  const signature = searchParams.get("signature") ?? "";

  if (!isLocalFileMethod(method) || !isPlainPath(path)) {
    return respond(404, "Not found");
  }

  if (!verifyLocalFileUrl(path, method, expires, signature)) {
    return respond(403, "Forbidden");
  }

  return method === "GET" ? serveFile(path) : storeFile(request, path);
}

export { MAX_UPLOAD_BYTES, handleLocalFileRequest };
