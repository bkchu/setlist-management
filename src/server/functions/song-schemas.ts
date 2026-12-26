import { z } from "zod";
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

export { sectionOrderSchema, songFilePartsSchema, songFileSchema };
