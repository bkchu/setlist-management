import { createHmac, timingSafeEqual } from "node:crypto";
import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

type StorageDriver = {
  getUploadUrl: (path: string, contentType: string) => Promise<string>;
  getDownloadUrl: (path: string, expiresInSeconds: number) => Promise<string>;
  put: (path: string, body: Uint8Array, contentType: string) => Promise<void>;
  read: (path: string) => Promise<Uint8Array>;
  exists: (path: string) => Promise<boolean>;
  remove: (paths: string[]) => Promise<void>;
};

type LocalFileMethod = "GET" | "PUT";

const UPLOAD_URL_TTL_SECONDS = 10 * 60;
const LOCAL_ROUTE_PREFIX = "/api/files/";
// S3 DeleteObjects takes at most 1000 keys per call.
const DELETE_BATCH_SIZE = 1000;

let driver: StorageDriver | undefined;

function createS3Driver(): StorageDriver {
  const bucket = process.env.R2_BUCKET as string;
  const endpoint =
    process.env.S3_ENDPOINT ?? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const client = new S3Client({
    region: "auto",
    endpoint,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID as string,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY as string,
    },
    // The SDK default signs the CRC32 of an empty body into presigned PUT URLs, which R2 then checks against the real upload.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });

  return {
    getUploadUrl: (path, contentType) =>
      getSignedUrl(
        client,
        new PutObjectCommand({ Bucket: bucket, Key: path, ContentType: contentType }),
        // The presigner leaves Content-Type unsigned unless asked, which would let the uploader store any type.
        { expiresIn: UPLOAD_URL_TTL_SECONDS, signableHeaders: new Set(["content-type"]) },
      ),
    getDownloadUrl: (path, expiresInSeconds) =>
      getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: path }), {
        expiresIn: expiresInSeconds,
      }),
    put: async (path, body, contentType) => {
      await client.send(
        new PutObjectCommand({ Bucket: bucket, Key: path, Body: body, ContentType: contentType }),
      );
    },
    read: async (path) => {
      const { Body } = await client.send(new GetObjectCommand({ Bucket: bucket, Key: path }));

      if (!Body) {
        throw new Error("The stored file is empty");
      }

      return Body.transformToByteArray();
    },
    exists: async (path) => {
      try {
        await client.send(new HeadObjectCommand({ Bucket: bucket, Key: path }));

        return true;
      } catch (error) {
        const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata
          ?.httpStatusCode;

        if (status === 404) {
          return false;
        }

        throw error;
      }
    },
    remove: async (paths) => {
      for (let start = 0; start < paths.length; start += DELETE_BATCH_SIZE) {
        const batch = paths.slice(start, start + DELETE_BATCH_SIZE);

        await client.send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: { Objects: batch.map((path) => ({ Key: path })) },
          }),
        );
      }
    },
  };
}

function getLocalRoot(): string {
  return process.env.LOCAL_STORAGE_DIR ?? ".data/storage";
}

function getLocalSecret(): string {
  return process.env.BETTER_AUTH_SECRET ?? "local-dev-storage-secret";
}

function resolveLocalPath(path: string): string {
  const root = resolve(getLocalRoot());
  const resolved = resolve(root, path);

  if (!resolved.startsWith(root + sep)) {
    throw new Error("Invalid storage path");
  }

  return resolved;
}

function signLocalFile(path: string, method: LocalFileMethod, expires: number): string {
  return createHmac("sha256", getLocalSecret())
    .update(`${method}\n${path}\n${expires}`)
    .digest("hex");
}

function createLocalFileUrl(
  path: string,
  method: LocalFileMethod,
  expiresInSeconds: number,
): string {
  const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
  const signature = signLocalFile(path, method, expires);
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");

  return `${LOCAL_ROUTE_PREFIX}${encodedPath}?expires=${expires}&signature=${signature}`;
}

function verifyLocalFileUrl(
  path: string,
  method: LocalFileMethod,
  expires: number,
  signature: string,
): boolean {
  if (!Number.isFinite(expires) || expires < Math.floor(Date.now() / 1000)) {
    return false;
  }

  const expected = Buffer.from(signLocalFile(path, method, expires));
  const received = Buffer.from(signature);

  return expected.length === received.length && timingSafeEqual(expected, received);
}

async function readLocalFile(path: string): Promise<Uint8Array> {
  return readFile(resolveLocalPath(path));
}

async function writeLocalFile(path: string, body: Uint8Array): Promise<void> {
  const target = resolveLocalPath(path);

  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, body);
}

function createLocalDriver(): StorageDriver {
  return {
    getUploadUrl: async (path) => createLocalFileUrl(path, "PUT", UPLOAD_URL_TTL_SECONDS),
    getDownloadUrl: async (path, expiresInSeconds) =>
      createLocalFileUrl(path, "GET", expiresInSeconds),
    put: (path, body) => writeLocalFile(path, body),
    read: readLocalFile,
    exists: async (path) => {
      try {
        await access(resolveLocalPath(path));

        return true;
      } catch {
        return false;
      }
    },
    remove: async (paths) => {
      await Promise.all(paths.map((path) => rm(resolveLocalPath(path), { force: true })));
    },
  };
}

function hasS3Config(): boolean {
  return Boolean(
    process.env.R2_BUCKET &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    (process.env.R2_ACCOUNT_ID || process.env.S3_ENDPOINT),
  );
}

/** R2 when its env vars are set, otherwise files on local disk for dev. */
function getStorage(): StorageDriver {
  if (driver) {
    return driver;
  }

  if (hasS3Config()) {
    driver = createS3Driver();
  } else if (process.env.NODE_ENV === "production") {
    throw new Error("R2 storage env vars are required in production");
  } else {
    driver = createLocalDriver();
  }

  return driver;
}

function setStorageForTests(testDriver: StorageDriver | undefined) {
  driver = testDriver;
}

export {
  getStorage,
  hasS3Config,
  readLocalFile,
  setStorageForTests,
  verifyLocalFileUrl,
  writeLocalFile,
};
export type { LocalFileMethod, StorageDriver };
