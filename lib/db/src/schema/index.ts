import { boolean, date, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull(),
  avatarUrl: text("avatar_url"),
  ...timestamps,
});

export const ensembles = pgTable("ensembles", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  coverColor: text("cover_color"),
  ownerId: uuid("owner_id").notNull().references(() => profiles.id),
  ...timestamps,
});

export const ensembleMemberships = pgTable("ensemble_memberships", {
  id: uuid("id").defaultRandom().primaryKey(),
  ensembleId: uuid("ensemble_id").notNull().references(() => ensembles.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  grade: text("grade"),
  mainInstrument: text("main_instrument"),
  leadershipTitle: text("leadership_title"),
  ...timestamps,
}, (table) => [
  uniqueIndex("ensemble_memberships_ensemble_user_key").on(table.ensembleId, table.userId),
  index("ensemble_memberships_user_ensemble_idx").on(table.userId, table.ensembleId),
]);

export const ensembleInstruments = pgTable("ensemble_instruments", {
  id: uuid("id").defaultRandom().primaryKey(),
  ensembleId: uuid("ensemble_id").notNull().references(() => ensembles.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  isDefault: boolean("is_default").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("ensemble_instruments_ensemble_id_name_key").on(table.ensembleId, table.name),
  index("ensemble_instruments_ensemble_name_idx").on(table.ensembleId, table.name),
]);

export const concerts = pgTable("concerts", {
  id: uuid("id").defaultRandom().primaryKey(),
  ensembleId: uuid("ensemble_id").notNull().references(() => ensembles.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  date: date("date"),
  venue: text("venue"),
  description: text("description"),
  ...timestamps,
}, (table) => [index("concerts_ensemble_created_idx").on(table.ensembleId, table.createdAt)]);

export const concertParticipants = pgTable("concert_participants", {
  concertId: uuid("concert_id").notNull().references(() => concerts.id, { onDelete: "cascade" }),
  membershipId: uuid("membership_id").notNull().references(() => ensembleMemberships.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("concert_participants_concert_membership_key").on(table.concertId, table.membershipId),
  index("concert_participants_membership_concert_idx").on(table.membershipId, table.concertId),
]);

export const pieces = pgTable("pieces", {
  id: uuid("id").defaultRandom().primaryKey(),
  concertId: uuid("concert_id").notNull().references(() => concerts.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  composer: text("composer"),
  arranger: text("arranger"),
  instrument: text("instrument"),
  notes: text("notes"),
  pageCount: integer("page_count").notNull().default(0),
  ...timestamps,
}, (table) => [index("pieces_concert_created_idx").on(table.concertId, table.createdAt)]);

export const activityEvents = pgTable("activity_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  ensembleId: uuid("ensemble_id").notNull().references(() => ensembles.id, { onDelete: "cascade" }),
  concertId: uuid("concert_id").references(() => concerts.id, { onDelete: "set null" }),
  pieceId: uuid("piece_id").references(() => pieces.id, { onDelete: "set null" }),
  actorId: uuid("actor_id").references(() => profiles.id, { onDelete: "set null" }),
  type: text("type").notNull(),
  description: text("description").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("activity_events_ensemble_created_idx").on(table.ensembleId, table.createdAt)]);
