import { relations, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { ChartChord, ChartReadingStatus } from "@/types/chart-reading";
import {
  account,
  accountRelations,
  invitation,
  invitationRelations,
  member,
  memberRelations,
  organization,
  organizationRelations,
  session,
  sessionRelations,
  user,
  userRelations,
  verification,
} from "./auth-schema";

type StoredSection = {
  id: string;
  type: string;
  label?: string;
  repeat?: number;
  displayLabel?: string;
};

type StoredOneTouchSongs = { songIds: string[] };

type StoredInkPoint = [x: number, y: number, pressure: number];

type ChartPageReading = {
  page: number;
  kind: "chords" | "sheet_music" | "no_chords";
  key: string;
  chords: ChartChord[];
};

const songs = pgTable(
  "songs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    artist: text("artist").notNull().default(""),
    notes: text("notes"),
    defaultSectionOrder: jsonb("default_section_order").$type<StoredSection[]>(),
    youtubeId: text("youtube_id"),
    youtubeStartSeconds: integer("youtube_start_seconds"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("songs_organization_id_idx").on(table.organizationId)],
);

const songFiles = pgTable(
  "song_files",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    songId: uuid("song_id")
      .notNull()
      .references(() => songs.id, { onDelete: "cascade" }),
    // null means the chart is not tied to a musical key
    musicalKey: text("musical_key"),
    name: text("name").notNull(),
    path: text("path").notNull().unique(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull().default(0),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("song_files_song_id_idx").on(table.songId)],
);

const setlists = pgTable(
  "setlists",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    date: timestamp("date", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("setlists_organization_id_idx").on(table.organizationId)],
);

const setlistSongs = pgTable(
  "setlist_songs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    setlistId: uuid("setlist_id")
      .notNull()
      .references(() => setlists.id, { onDelete: "cascade" }),
    songId: uuid("song_id")
      .notNull()
      .references(() => songs.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    musicalKey: text("musical_key"),
    previousKey: text("previous_key"),
    keySetBy: uuid("key_set_by").references(() => user.id, { onDelete: "set null" }),
    keySetAt: timestamp("key_set_at", { withTimezone: true }),
    notes: text("notes"),
    sectionOrder: jsonb("section_order").$type<StoredSection[]>(),
    // null follows the song's own video, and an empty text means none in this setlist
    youtubeId: text("youtube_id"),
    youtubeStartSeconds: integer("youtube_start_seconds"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("setlist_songs_setlist_id_idx").on(table.setlistId),
    index("setlist_songs_song_id_idx").on(table.songId),
  ],
);

const userSettings = pgTable("user_settings", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  oneTouchSongs: jsonb("one_touch_songs")
    .$type<StoredOneTouchSongs>()
    .notNull()
    .default(sql`'{"songIds":[]}'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

const joinCodes = pgTable(
  "join_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull().unique(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    usedBy: uuid("used_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("join_codes_organization_id_idx").on(table.organizationId)],
);

const invites = pgTable(
  "invites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"email" | "link">().notNull(),
    email: text("email"),
    name: text("name"),
    tokenHash: text("token_hash").notNull().unique(),
    // Kept only for a share link, so its owner can copy it again. An email invite's secret signs someone in and exists only in the email.
    token: text("token"),
    role: text("role").notNull().default("member"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    viaLinkId: uuid("via_link_id").references((): AnyPgColumn => invites.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedBy: uuid("accepted_by").references(() => user.id, { onDelete: "set null" }),
  },
  (table) => [
    check(
      "invites_kind_shape",
      sql`(kind = 'email' AND email IS NOT NULL AND token IS NULL AND expires_at IS NOT NULL) OR (kind = 'link' AND email IS NULL AND token IS NOT NULL AND expires_at IS NULL)`,
    ),
    uniqueIndex("invites_one_link_per_organization")
      .on(table.organizationId)
      .where(sql`kind = 'link'`),
    uniqueIndex("invites_one_pending_email")
      .on(table.organizationId, table.email)
      .where(sql`kind = 'email' AND accepted_at IS NULL`),
    index("invites_via_link_id_idx").on(table.viaLinkId),
  ],
);

const chartInkStrokes = pgTable(
  "chart_ink_strokes",
  {
    // The client picks the id, so sending the same stroke again changes nothing.
    id: uuid("id").primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    songFileId: uuid("song_file_id")
      .notNull()
      .references(() => songFiles.id, { onDelete: "cascade" }),
    page: integer("page").notNull(),
    // null means the ink shows every time the chart is opened
    setlistId: uuid("setlist_id").references(() => setlists.id, { onDelete: "cascade" }),
    tool: text("tool").$type<"pen" | "highlighter">().notNull(),
    color: text("color").notNull(),
    size: real("size").notNull(),
    opacity: real("opacity").notNull(),
    hasPressure: boolean("has_pressure").notNull(),
    points: jsonb("points").$type<StoredInkPoint[]>().notNull(),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("chart_ink_strokes_song_file_id_idx").on(table.songFileId),
    index("chart_ink_strokes_setlist_id_idx").on(table.setlistId),
  ],
);

const chartReadings = pgTable("chart_readings", {
  songFileId: uuid("song_file_id")
    .primaryKey()
    .references(() => songFiles.id, { onDelete: "cascade" }),
  // Each try gets a new id, so a late answer from an earlier try is dropped.
  runId: uuid("run_id").notNull(),
  status: text("status").$type<ChartReadingStatus>().notNull(),
  // The key the chords are in, which can be minor. The key the chart is filed under stays on song_files.
  musicalKey: text("musical_key"),
  unsureCount: integer("unsure_count").notNull().default(0),
  pageCount: integer("page_count").notNull(),
  pages: jsonb("pages").$type<ChartPageReading[]>().notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// One row per page sent to Claude. It outlives the chart, so deleting a chart does not free up the daily limit.
const chartReadingCalls = pgTable(
  "chart_reading_calls",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("chart_reading_calls_created_at_idx").on(table.createdAt)],
);

const songsRelations = relations(songs, ({ one, many }) => ({
  organization: one(organization, {
    fields: [songs.organizationId],
    references: [organization.id],
  }),
  files: many(songFiles),
  setlistSongs: many(setlistSongs),
}));

const songFilesRelations = relations(songFiles, ({ one }) => ({
  song: one(songs, { fields: [songFiles.songId], references: [songs.id] }),
}));

const setlistsRelations = relations(setlists, ({ one, many }) => ({
  organization: one(organization, {
    fields: [setlists.organizationId],
    references: [organization.id],
  }),
  setlistSongs: many(setlistSongs),
}));

const setlistSongsRelations = relations(setlistSongs, ({ one }) => ({
  setlist: one(setlists, {
    fields: [setlistSongs.setlistId],
    references: [setlists.id],
  }),
  song: one(songs, { fields: [setlistSongs.songId], references: [songs.id] }),
}));

const joinCodesRelations = relations(joinCodes, ({ one }) => ({
  organization: one(organization, {
    fields: [joinCodes.organizationId],
    references: [organization.id],
  }),
  creator: one(user, { fields: [joinCodes.createdBy], references: [user.id] }),
  redeemer: one(user, { fields: [joinCodes.usedBy], references: [user.id] }),
}));

export {
  account,
  accountRelations,
  chartReadingCalls,
  chartReadings,
  chartInkStrokes,
  invitation,
  invitationRelations,
  invites,
  joinCodes,
  joinCodesRelations,
  member,
  memberRelations,
  organization,
  organizationRelations,
  session,
  sessionRelations,
  setlistSongs,
  setlistSongsRelations,
  setlists,
  setlistsRelations,
  songFiles,
  songFilesRelations,
  songs,
  songsRelations,
  user,
  userRelations,
  userSettings,
  verification,
};
export type { ChartPageReading, StoredInkPoint, StoredOneTouchSongs, StoredSection };
