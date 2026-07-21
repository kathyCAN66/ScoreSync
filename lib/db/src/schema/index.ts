import { boolean, date, doublePrecision, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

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

/** Current director-owned conductor source; legacy conductor files remain in pieceFiles. */
export const officialConductorScores = pgTable("official_conductor_scores", {
  pieceId: uuid("piece_id").primaryKey().references(() => pieces.id, { onDelete: "cascade" }),
  uploaderId: uuid("uploader_id").notNull().references(() => profiles.id),
  originalFilename: text("original_filename").notNull(),
  storagePath: text("storage_path").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  versionNumber: integer("version_number").notNull(),
  pageCount: integer("page_count"),
});

/** A current official source PDF, kept distinct from a musician's personal upload. */
export const officialPieceParts = pgTable("official_piece_parts", {
  id: uuid("id").defaultRandom().primaryKey(),
  pieceId: uuid("piece_id").notNull().references(() => pieces.id, { onDelete: "cascade" }),
  instrument: text("instrument").notNull(),
  subtypeLabel: text("subtype_label"),
  partLabel: text("part_label").notNull(),
  uploaderId: uuid("uploader_id").notNull().references(() => profiles.id),
  originalFilename: text("original_filename").notNull(),
  storagePath: text("storage_path").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
  versionNumber: integer("version_number").notNull(),
  pageCount: integer("page_count"),
  ...timestamps,
}, (table) => [index("official_piece_parts_piece_idx").on(table.pieceId, table.instrument, table.partLabel)]);

export const officialPartAssignments = pgTable("official_part_assignments", {
  pieceId: uuid("piece_id").notNull().references(() => pieces.id, { onDelete: "cascade" }),
  membershipId: uuid("membership_id").notNull().references(() => ensembleMemberships.id, { onDelete: "cascade" }),
  officialPartId: uuid("official_part_id").notNull().references(() => officialPieceParts.id, { onDelete: "cascade" }),
  assignedBy: uuid("assigned_by").notNull().references(() => profiles.id),
  assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("official_part_assignments_piece_membership_key").on(table.pieceId, table.membershipId),
  index("official_part_assignments_part_idx").on(table.officialPartId),
]);

/** Immutable PDF target plus normalized page location for the annotation MVP. */
export const officialPartAnnotations = pgTable("official_part_annotations", {
  id: uuid("id").defaultRandom().primaryKey(),
  pieceId: uuid("piece_id").notNull().references(() => pieces.id, { onDelete: "cascade" }),
  targetKind: text("target_kind").notNull().default("official_part"),
  officialPartId: uuid("official_part_id").references(() => officialPieceParts.id, { onDelete: "cascade" }),
  officialPartVersion: integer("official_part_version").notNull(),
  pageNumber: integer("page_number").notNull(),
  normalizedX: doublePrecision("normalized_x").notNull(),
  normalizedY: doublePrecision("normalized_y").notNull(),
  measureNumber: integer("measure_number").notNull(),
  annotationType: text("annotation_type").notNull(),
  annotationValue: text("annotation_value").notNull(),
  color: text("color").notNull(),
  visibility: text("visibility").notNull(),
  authorId: uuid("author_id").notNull().references(() => profiles.id),
  authorRole: text("author_role").notNull(),
  approvedBy: uuid("approved_by").references(() => profiles.id),
  approverRole: text("approver_role"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  reviewedBy: uuid("reviewed_by").references(() => profiles.id),
  reviewerRole: text("reviewer_role"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewAction: text("review_action"),
  publishedFromAnnotationId: uuid("published_from_annotation_id"),
  publishedFromCreatedAt: timestamp("published_from_created_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [
  index("official_part_annotations_piece_sort_idx").on(table.pieceId, table.measureNumber, table.pageNumber, table.createdAt),
  index("official_part_annotations_part_version_idx").on(table.officialPartId, table.officialPartVersion, table.pageNumber),
]);

export const annotationPreferences = pgTable("annotation_preferences", {
  userId: uuid("user_id").primaryKey().references(() => profiles.id, { onDelete: "cascade" }),
  personalColor: text("personal_color").notNull().default("#2563eb"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Sidebar-only cross-PDF dissemination targets for a shared source annotation. */
export const officialPartAnnotationTargets = pgTable("official_part_annotation_targets", {
  annotationId: uuid("annotation_id").notNull().references(() => officialPartAnnotations.id, { onDelete: "cascade" }),
  targetPartId: uuid("target_part_id").notNull().references(() => officialPieceParts.id, { onDelete: "cascade" }),
  sourcePartLabel: text("source_part_label").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("official_part_annotation_targets_pkey").on(table.annotationId, table.targetPartId),
  index("official_part_annotation_targets_part_idx").on(table.targetPartId, table.annotationId),
]);

/** Delegated section assignment work. It references official sources instead of copying PDFs. */
export const sectionLeaderAssignmentTasks = pgTable("section_leader_assignment_tasks", {
  id: uuid("id").defaultRandom().primaryKey(),
  concertId: uuid("concert_id").notNull().references(() => concerts.id, { onDelete: "cascade" }),
  pieceId: uuid("piece_id").notNull().references(() => pieces.id, { onDelete: "cascade" }),
  instrument: text("instrument").notNull(),
  leaderMembershipId: uuid("leader_membership_id").notNull().references(() => ensembleMemberships.id),
  delegatedBy: uuid("delegated_by").notNull().references(() => profiles.id),
  dueAt: timestamp("due_at", { withTimezone: true }),
  leaderSeenAt: timestamp("leader_seen_at", { withTimezone: true }),
  status: text("status").notNull().default("pending"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  ...timestamps,
}, (table) => [
  index("section_leader_assignment_tasks_leader_idx").on(table.leaderMembershipId, table.status, table.dueAt),
]);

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
