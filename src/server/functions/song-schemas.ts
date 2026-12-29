import { z } from "zod";
import { MAX_VIDEO_START_SECONDS, YOUTUBE_ID } from "@/lib/song-video";
import type { SongSection } from "@/types";

const songFileSchema = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),
  type: z.string(),
  size: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

// Section orders are stored as written, and older rows hold sections without an id, so only the shape is checked.
const sectionOrderSchema = z.array(
  z.custom<SongSection>(
    (value) =>
      typeof value === "object" &&
      value !== null &&
      typeof (value as { type?: unknown }).type === "string",
    "Each section needs a type",
  ),
);

const songFilePartsSchema = {
  files: z.array(songFileSchema).optional(),
  keyedFiles: z.record(z.string(), z.array(songFileSchema).optional()).optional(),
};

const songVideoSchema = z.object({
  youtubeId: z.string().regex(YOUTUBE_ID),
  startSeconds: z.number().int().min(0).max(MAX_VIDEO_START_SECONDS),
});

const songVideoChangeSchema = z.object({
  video: songVideoSchema.nullable(),
  replaces: songVideoSchema.nullable(),
});

export {
  sectionOrderSchema,
  songFilePartsSchema,
  songFileSchema,
  songVideoChangeSchema,
  songVideoSchema,
};
