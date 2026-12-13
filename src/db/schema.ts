import { relations, sql } from "drizzle-orm";
import { index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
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
    notes: text("notes"),
    sectionOrder: jsonb("section_order").$type<StoredSection[]>(),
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
  invitation,
  invitationRelations,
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
export type { StoredOneTouchSongs, StoredSection };
