import { Router } from "express";
import {
  getMembership,
  requireMember,
  requestSupabase,
  sendDatabaseError,
} from "../lib/library.js";

const router = Router();
// Legacy colors remain valid so existing annotations and preferences are never
// invalidated. New personal preferences use the lighter paired palette below.
const COLORS = new Set([
  "#dc2626",
  "#ea580c",
  "#ca8a04",
  "#16a34a",
  "#2563eb",
  "#7c3aed",
  "#db2777",
  "#fecaca",
  "#fed7aa",
  "#fde68a",
  "#bbf7d0",
  "#bfdbfe",
  "#ddd6fe",
  "#fbcfe8",
  "#1d4ed8",
  "#6d28d9",
  "#c2410c",
  "#a16207",
  "#be185d",
  "#0e7490",
  "#9d174d",
  "#a21caf",
  "#9a3412",
]);
const SYMBOLS = new Set(["●", "▲", "★", "!", "?", "↗", "↘"]);

type AnnotationInput = {
  targetKind: "official_part" | "conductor_score";
  officialPartId: string | null;
  officialPartVersion: number;
  pageNumber: number;
  x: number;
  y: number;
  measureNumber: number;
  type: "text" | "symbol";
  value: string;
  color: string;
  visibility: "personal" | "shared" | "suggested";
};
const DIRECTOR_SHARED_COLOR = "#7c3aed";
const SECTION_LEADER_SHARED_COLOR = "#16a34a";
const annotationFields =
  "id, piece_id, target_kind, official_part_id, official_part_version, page_number, normalized_x, normalized_y, measure_number, annotation_type, annotation_value, color, visibility, author_id, author_role, approved_by, approver_role, approved_at, published_from_annotation_id, published_from_created_at, created_at, updated_at, profiles!official_part_annotations_author_id_fkey(name)";

type DisseminationTarget = {
  targetPartId: string;
  sourcePartLabel: string;
};
type RecipientPlacement = {
  targetPartId: string;
  targetPartVersion: number;
  pageNumber: number;
  x: number;
  y: number;
};
type GlobalPlacement = RecipientPlacement & { placedByName: string; placedById: string; updatedAt: string };

function parseInput(body: unknown): AnnotationInput | null {
  const value = body as Record<string, unknown> | null;
  if (!value || typeof value !== "object") return null;
  const input = {
    targetKind: value.targetKind,
    officialPartId: value.officialPartId,
    officialPartVersion: value.officialPartVersion,
    pageNumber: value.pageNumber,
    x: value.x,
    y: value.y,
    measureNumber: value.measureNumber,
    type: value.type,
    value: value.value,
    color: value.color,
    visibility: value.visibility,
  };
  if (
    (input.targetKind !== "official_part" &&
      input.targetKind !== "conductor_score") ||
    (input.targetKind === "official_part" &&
      typeof input.officialPartId !== "string") ||
    (input.targetKind === "conductor_score" && input.officialPartId !== null) ||
    typeof input.officialPartVersion !== "number" ||
    !Number.isInteger(input.officialPartVersion) ||
    input.officialPartVersion < 1 ||
    typeof input.pageNumber !== "number" ||
    !Number.isInteger(input.pageNumber) ||
    input.pageNumber < 1 ||
    typeof input.x !== "number" ||
    input.x < 0 ||
    input.x > 1 ||
    typeof input.y !== "number" ||
    input.y < 0 ||
    input.y > 1 ||
    typeof input.measureNumber !== "number" ||
    !Number.isInteger(input.measureNumber) ||
    input.measureNumber < 0 ||
    (input.type !== "text" && input.type !== "symbol") ||
    typeof input.value !== "string" ||
    !input.value.trim() ||
    input.value.trim().length > 500 ||
    typeof input.color !== "string" ||
    !COLORS.has(input.color) ||
    (input.visibility !== "personal" && input.visibility !== "shared" && input.visibility !== "suggested") ||
    (input.type === "symbol" && !SYMBOLS.has(input.value))
  )
    return null;
  return {
    targetKind: input.targetKind as "official_part" | "conductor_score",
    officialPartId: input.officialPartId as string | null,
    officialPartVersion: input.officialPartVersion as number,
    pageNumber: input.pageNumber as number,
    x: input.x as number,
    y: input.y as number,
    measureNumber: input.measureNumber as number,
    type: input.type as "text" | "symbol",
    value: (input.value as string).trim(),
    color: input.color as string,
    visibility: input.visibility as "personal" | "shared" | "suggested",
  };
}

function toAnnotation(row: any, disseminationTargets: DisseminationTarget[] = [], globalPlacements: GlobalPlacement[] = []) {
  const author = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  return {
    id: row.id,
    pieceId: row.piece_id,
    targetKind: row.target_kind,
    officialPartId: row.official_part_id,
    officialPartVersion: row.official_part_version,
    pageNumber: row.page_number,
    x: row.normalized_x,
    y: row.normalized_y,
    measureNumber: row.measure_number,
    type: row.annotation_type,
    value: row.annotation_value,
    color: row.color,
    visibility: row.visibility,
    authorId: row.author_id,
    authorName: author?.name ?? "Unknown",
    authorRole: row.author_role,
    approvedBy: row.approved_by,
    approverRole: row.approver_role,
    approvedAt: row.approved_at,
    publishedFromAnnotationId: row.published_from_annotation_id,
    publishedFromCreatedAt: row.published_from_created_at,
    disseminationTargets,
    globalPlacements,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parsePlacementInput(body: unknown) {
  const value = body as Record<string, unknown> | null;
  if (!value || typeof value !== "object") return null;
  const input = {
    targetPartId: value.targetPartId,
    targetPartVersion: value.targetPartVersion,
    pageNumber: value.pageNumber,
    x: value.x,
    y: value.y,
  };
  if (
    typeof input.targetPartId !== "string" ||
    typeof input.targetPartVersion !== "number" || !Number.isInteger(input.targetPartVersion) || input.targetPartVersion < 1 ||
    typeof input.pageNumber !== "number" || !Number.isInteger(input.pageNumber) || input.pageNumber < 1 ||
    typeof input.x !== "number" || input.x < 0 || input.x > 1 ||
    typeof input.y !== "number" || input.y < 0 || input.y > 1
  ) return null;
  return input as { targetPartId: string; targetPartVersion: number; pageNumber: number; x: number; y: number };
}

function partLabel(part: any) {
  return [part.instrument, part.subtype_label, part.part_label]
    .filter((value) => typeof value === "string" && value.trim())
    .join(" / ");
}

function pendingSuggestion(row: any) {
  return {
    ...toAnnotation(row),
    sourceOfficialPartId: row.official_part_id,
    sourceOfficialPartLabel: partLabel(row.official_piece_parts),
  };
}

async function annotationTargetMap(req: Parameters<typeof requestSupabase>[0], annotationIds: string[]) {
  if (annotationIds.length === 0) return new Map<string, DisseminationTarget[]>();
  const { data, error } = await requestSupabase(req)
    .from("official_part_annotation_targets")
    .select("annotation_id, target_part_id, source_part_label")
    .in("annotation_id", annotationIds);
  if (error) throw error;
  const targets = new Map<string, DisseminationTarget[]>();
  for (const row of data ?? []) {
    const items = targets.get(row.annotation_id) ?? [];
    items.push({ targetPartId: row.target_part_id, sourcePartLabel: row.source_part_label });
    targets.set(row.annotation_id, items);
  }
  return targets;
}

async function globalPlacementMap(req: Parameters<typeof requestSupabase>[0], annotationIds: string[]) {
  if (annotationIds.length === 0) return new Map<string, GlobalPlacement[]>();
  const { data, error } = await requestSupabase(req).from("official_part_annotation_global_placements")
    .select("annotation_id, target_part_id, target_part_version, page_number, normalized_x, normalized_y, placed_by, updated_at, profiles!official_part_annotation_global_placements_placed_by_fkey(name)")
    .in("annotation_id", annotationIds);
  if (error) throw error;
  const placements = new Map<string, GlobalPlacement[]>();
  for (const row of data ?? []) {
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    const items = placements.get(row.annotation_id) ?? [];
    items.push({ targetPartId: row.target_part_id, targetPartVersion: row.target_part_version, pageNumber: row.page_number, x: row.normalized_x, y: row.normalized_y, placedById: row.placed_by, placedByName: profile?.name ?? "Unknown", updatedAt: row.updated_at });
    placements.set(row.annotation_id, items);
  }
  return placements;
}

async function requireAccessiblePiece(
  req: Parameters<typeof requestSupabase>[0],
  res: Parameters<typeof requireMember>[1],
) {
  const { data, error } = await requestSupabase(req)
    .from("pieces")
    .select(
      "id, concerts!pieces_concert_id_fkey(ensemble_id, archived_at, ensembles!concerts_ensemble_id_fkey(archived_at))",
    )
    .eq("id", req.params.pieceId)
    .maybeSingle();
  if (error) throw error;
  const concert = data?.concerts as unknown as {
    ensemble_id: string;
    archived_at: string | null;
    ensembles: { archived_at: string | null } | null;
  } | null;
  if (!data || !concert) {
    res.status(404).json({ error: "Piece not found" });
    return null;
  }
  const membership = await getMembership(req, concert.ensemble_id);
  if (!membership) {
    res.status(404).json({ error: "Piece not found" });
    return null;
  }
  return {
    pieceId: data.id,
    ensembleId: concert.ensemble_id,
    membership,
    archived: Boolean(concert.archived_at || concert.ensembles?.archived_at),
  };
}

async function authorRole(
  req: Parameters<typeof requestSupabase>[0],
  membershipRole: string,
  officialPartId: string | null,
) {
  if (membershipRole === "director") return "director";
  if (!officialPartId) return "musician";
  const { data, error } = await requestSupabase(req).rpc(
    "annotation_author_role",
    { target_part_id: officialPartId },
  );
  if (error) throw error;
  return data === "section_leader" ? "section_leader" : "musician";
}

/** The sharing authority is always scoped to this piece's ensemble and part.
 * `is_active_section_leader_for_part` verifies the membership title, ensemble,
 * concert participation/delegation, and matching instrument in the database. */
async function sharingAuthority(
  req: Parameters<typeof requestSupabase>[0],
  context: Awaited<ReturnType<typeof requireAccessiblePiece>> extends infer T ? Exclude<T, null> : never,
  targetKind: "official_part" | "conductor_score",
  officialPartId: string | null,
): Promise<"director" | "section_leader" | null> {
  if (context.membership.role === "director") return "director";
  if (targetKind !== "official_part" || !officialPartId) return null;
  const { data, error } = await requestSupabase(req).rpc(
    "is_active_section_leader_for_part",
    { target_part_id: officialPartId },
  );
  if (error) throw error;
  return data ? "section_leader" : null;
}

router.get("/pieces/:pieceId/annotations", async (req, res) => {
  try {
    const context = await requireAccessiblePiece(req, res);
    if (!context) return;
    const { data, error } = await requestSupabase(req)
      .from("official_part_annotations")
      .select(annotationFields)
      .eq("piece_id", context.pieceId)
      .order("measure_number")
      .order("page_number")
      .order("created_at");
    if (error) throw error;
    const ids = (data ?? []).map((row: any) => row.id);
    const [targets, globalPlacements] = await Promise.all([annotationTargetMap(req, ids), globalPlacementMap(req, ids)]);
    res.json((data ?? []).map((row: any) => toAnnotation(row, targets.get(row.id), globalPlacements.get(row.id))));
  } catch (error) {
    sendDatabaseError(res, error);
  }
});

router.post("/pieces/:pieceId/annotations", async (req, res) => {
  const input = parseInput(req.body);
  if (!input) {
    res.status(400).json({ error: "Invalid annotation input" });
    return;
  }
  try {
    const context = await requireAccessiblePiece(req, res);
    if (!context) return;
    if (context.archived) {
      res
        .status(403)
        .json({ error: "Archived ensembles and concerts are read-only" });
      return;
    }
    if (
      input.targetKind === "conductor_score" &&
      context.membership.role !== "director"
    ) {
      res.status(403).json({
        error: "Conductor-score annotations require director access",
      });
      return;
    }
    if (input.visibility === "suggested" && (
      input.targetKind !== "official_part" ||
      context.membership.role !== "musician" ||
      !input.officialPartId
    )) {
      res.status(403).json({ error: "Suggestions are available only to musicians on their assigned official part" });
      return;
    }
    const sharedAuthority = input.visibility === "shared"
      ? await sharingAuthority(req, context, input.targetKind, input.officialPartId)
      : null;
    if (input.visibility === "shared" && !sharedAuthority) {
      res.status(403).json({ error: "Only directors and active section leaders may share annotations for this part" });
      return;
    }
    const role =
      input.targetKind === "conductor_score"
        ? "director"
        : input.visibility !== "shared"
        ? "musician"
        : sharedAuthority!;
    const authorRoleValue =
      input.visibility !== "shared"
        ? context.membership.role === "director"
          ? "director"
          : await authorRole(req, context.membership.role, input.officialPartId)
        : role;
    const color =
      input.visibility === "shared"
        ? authorRoleValue === "director"
          ? DIRECTOR_SHARED_COLOR
          : SECTION_LEADER_SHARED_COLOR
        : input.color;
    const { data, error } = await requestSupabase(req)
      .from("official_part_annotations")
      .insert({
        piece_id: context.pieceId,
        target_kind: input.targetKind,
        official_part_id: input.officialPartId,
        official_part_version: input.officialPartVersion,
        page_number: input.pageNumber,
        normalized_x: input.x,
        normalized_y: input.y,
        measure_number: input.measureNumber,
        annotation_type: input.type,
        annotation_value: input.value,
        color,
        visibility: input.visibility,
        author_id: req.user!.id,
        author_role: authorRoleValue,
      })
      .select(annotationFields)
      .single();
    if (error) throw error;
    res.status(201).json(toAnnotation(data));
  } catch (error) {
    sendDatabaseError(res, error);
  }
});

router.put("/pieces/:pieceId/annotations/:annotationId", async (req, res) => {
  const input = parseInput(req.body);
  if (!input) {
    res.status(400).json({ error: "Invalid annotation input" });
    return;
  }
  try {
    const context = await requireAccessiblePiece(req, res);
    if (!context) return;
    if (context.archived) {
      res
        .status(403)
        .json({ error: "Archived ensembles and concerts are read-only" });
      return;
    }
    const supabase = requestSupabase(req);
    const { data: current, error: currentError } = await supabase
      .from("official_part_annotations")
      .select(
        "id, target_kind, official_part_id, official_part_version, author_id, author_role, visibility, approved_by",
      )
      .eq("id", req.params.annotationId)
      .eq("piece_id", context.pieceId)
      .maybeSingle();
    if (currentError) throw currentError;
    if (!current) {
      res.status(404).json({ error: "Annotation not found" });
      return;
    }
    if (current.visibility === "suggested") {
      res.status(403).json({ error: "Pending suggestions can only be reviewed, not edited" });
      return;
    }
    if (current.approved_by && current.author_id === req.user!.id) {
      res.status(403).json({ error: "Approved suggestions remain visible to their musician author but cannot be changed" });
      return;
    }
    if (current.author_id !== req.user!.id) {
      res.status(403).json({
        error: "Only the annotation author may edit or change visibility",
      });
      return;
    }
    if (
      current.target_kind !== input.targetKind ||
      current.official_part_id !== input.officialPartId ||
      current.official_part_version !== input.officialPartVersion
    ) {
      res.status(400).json({
        error:
          "Annotations cannot be moved between targets or PDF versions",
      });
      return;
    }
    const sharedRole = input.visibility === "shared"
      ? await sharingAuthority(req, context, current.target_kind, current.official_part_id)
      : current.author_role;
    if (input.visibility === "shared" && !sharedRole) {
      res.status(403).json({ error: "Only directors and active section leaders may share annotations for this part" });
      return;
    }
    const { data, error } = await supabase
      .from("official_part_annotations")
      .update({
        page_number: input.pageNumber,
        normalized_x: input.x,
        normalized_y: input.y,
        measure_number: input.measureNumber,
        annotation_type: input.type,
        annotation_value: input.value,
        color: input.visibility === "shared"
          ? sharedRole === "director" ? DIRECTOR_SHARED_COLOR : SECTION_LEADER_SHARED_COLOR
          : input.color,
        visibility: input.visibility,
        author_role: current.author_id === req.user!.id ? sharedRole : current.author_role,
        updated_at: new Date().toISOString(),
      })
      .eq("id", current.id)
      .select(annotationFields)
      .single();
    if (error) throw error;
    res.json(toAnnotation(data));
  } catch (error) {
    sendDatabaseError(res, error);
  }
});

router.post("/pieces/:pieceId/annotations/:annotationId/review", async (req, res) => {
  const action = req.body?.action;
  if (action !== "approve" && action !== "disregard") {
    res.status(400).json({ error: "Choose approve or disregard" });
    return;
  }
  try {
    const context = await requireAccessiblePiece(req, res);
    if (!context) return;
    if (context.archived) { res.status(403).json({ error: "Archived ensembles and concerts are read-only" }); return; }
    const supabase = requestSupabase(req);
    const { data: current, error: currentError } = await supabase
      .from("official_part_annotations")
      .select("id, target_kind, official_part_id, visibility, author_role")
      .eq("id", req.params.annotationId).eq("piece_id", context.pieceId).maybeSingle();
    if (currentError) throw currentError;
    if (!current || current.visibility !== "suggested") { res.status(404).json({ error: "Pending suggestion not found" }); return; }
    const reviewerRole = await sharingAuthority(req, context, current.target_kind, current.official_part_id);
    if (!reviewerRole) { res.status(403).json({ error: "You cannot review suggestions for this part" }); return; }
    if (action === "disregard") {
      const { data: disregarded, error } = await supabase.rpc(
        "disregard_annotation_suggestion",
        { target_annotation_id: current.id },
      );
      if (error) throw error;
      if (!disregarded) { res.status(404).json({ error: "Pending suggestion not found" }); return; }
      res.status(204).end();
      return;
    }
    const now = new Date().toISOString();
    const { data, error } = await supabase.from("official_part_annotations").update({
      visibility: "shared",
      color: reviewerRole === "director" ? DIRECTOR_SHARED_COLOR : SECTION_LEADER_SHARED_COLOR,
      reviewed_by: req.user!.id,
      reviewer_role: reviewerRole,
      reviewed_at: now,
      review_action: "approved",
      approved_by: req.user!.id,
      approver_role: reviewerRole,
      approved_at: now,
      updated_at: now,
    }).eq("id", current.id).select(annotationFields).single();
    if (error) throw error;
    res.json(toAnnotation(data));
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/annotations/pending-count", async (req, res) => {
  try {
    const { count, error } = await requestSupabase(req)
      .from("official_part_annotations")
      .select("id", { count: "exact", head: true })
      .eq("visibility", "suggested");
    if (error) throw error;
    res.json({ count: count ?? 0 });
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/annotations/pending-suggestions", async (req, res) => {
  try {
    const { data, error } = await requestSupabase(req)
      .from("official_part_annotations")
      .select(`${annotationFields}, official_piece_parts!official_part_annotations_official_part_id_fkey(id, instrument, subtype_label, part_label)`)
      .eq("visibility", "suggested")
      .order("measure_number")
      .order("page_number")
      .order("created_at");
    if (error) throw error;
    const reviewable = await Promise.all((data ?? []).map(async (row: any) => {
      const { data: canReview, error: reviewError } = await requestSupabase(req).rpc(
        "can_review_annotation_suggestion",
        { target_annotation_id: row.id },
      );
      if (reviewError) throw reviewError;
      return canReview ? pendingSuggestion(row) : null;
    }));
    res.json(reviewable.filter(Boolean));
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/pieces/:pieceId/annotations/publish", async (req, res) => {
  const annotationIds =
    Array.isArray(req.body?.annotationIds) &&
    req.body.annotationIds.every((id: unknown) => typeof id === "string")
      ? (req.body.annotationIds as string[])
      : [];
  if (annotationIds.length === 0 || annotationIds.length > 100) {
    res
      .status(400)
      .json({ error: "Choose between one and 100 annotations to publish" });
    return;
  }
  try {
    const context = await requireAccessiblePiece(req, res);
    if (!context) return;
    if (context.archived) {
      res.status(403).json({
        error:
          "Only directors and section leaders can publish personal annotations",
      });
      return;
    }
    const supabase = requestSupabase(req);
    const { data: sources, error: sourceError } = await supabase
      .from("official_part_annotations")
      .select(annotationFields)
      .eq("piece_id", context.pieceId)
      .in("id", annotationIds)
      .eq("author_id", req.user!.id)
      .eq("visibility", "personal");
    if (sourceError) throw sourceError;
    if ((sources ?? []).length !== annotationIds.length) {
      res.status(403).json({
        error: "Only your personal annotations can be published",
      });
      return;
    }
    const publishableSources = await Promise.all((sources ?? []).map(async (source: any) => ({
      source,
      sharedRole: await sharingAuthority(req, context, source.target_kind, source.official_part_id),
    })));
    if (publishableSources.some(({ sharedRole }) => !sharedRole)) {
      res.status(403).json({ error: "Only directors and active section leaders may publish personal annotations for this part" });
      return;
    }
    const updated = await Promise.all(publishableSources.map(async ({ source, sharedRole }) => {
      const { data, error } = await supabase.from("official_part_annotations")
        .update({
          visibility: "shared",
          author_role: sharedRole,
          color: sharedRole === "director" ? DIRECTOR_SHARED_COLOR : SECTION_LEADER_SHARED_COLOR,
          published_from_annotation_id: null,
          published_from_created_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", source.id)
        .select(annotationFields)
        .single();
      if (error) throw error;
      return data;
    }));
    res.status(201).json(updated.map((row: any) => toAnnotation(row)));
  } catch (error) {
    sendDatabaseError(res, error);
  }
});

async function requireAuthoredAnnotation(
  req: Parameters<typeof requestSupabase>[0],
  pieceId: string,
  annotationId: string,
) {
  const { data, error } = await requestSupabase(req)
    .from("official_part_annotations")
    .select("id, author_id, target_kind, official_part_id, visibility")
    .eq("id", annotationId)
    .eq("piece_id", pieceId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { error: "Annotation not found", status: 404 } as const;
  if (data.author_id !== req.user!.id)
    return { error: "Only the annotation author may share it to parts", status: 403 } as const;
  return { annotation: data } as const;
}

async function annotationTargetResponse(
  req: Parameters<typeof requestSupabase>[0],
  pieceId: string,
  annotationId: string,
  sourcePartId: string | null,
) {
  const supabase = requestSupabase(req);
  let candidatesQuery = supabase
    .from("official_piece_parts")
    .select("id, instrument, subtype_label, part_label")
    .eq("piece_id", pieceId);
  if (sourcePartId) candidatesQuery = candidatesQuery.neq("id", sourcePartId);
  const [{ data: targetRows, error: targetError }, { data: candidates, error: candidateError }] = await Promise.all([
    supabase
      .from("official_part_annotation_targets")
      .select("target_part_id, source_part_label, official_piece_parts!official_part_annotation_targets_target_part_id_fkey(id, instrument, subtype_label, part_label)")
      .eq("annotation_id", annotationId),
    candidatesQuery.order("instrument")
      .order("subtype_label")
      .order("part_label"),
  ]);
  if (targetError) throw targetError;
  if (candidateError) throw candidateError;
  const targets = (targetRows ?? []).map((row: any) => ({
    partId: row.target_part_id,
    label: partLabel(row.official_piece_parts),
    sourcePartLabel: row.source_part_label,
  }));
  const targetIds = new Set(targets.map((target) => target.partId));
  return {
    targets,
    eligibleParts: (candidates ?? [])
      .filter((part: any) => !targetIds.has(part.id))
      .map((part: any) => ({ partId: part.id, label: partLabel(part) })),
  };
}

router.get("/pieces/:pieceId/annotations/:annotationId/targets", async (req, res) => {
  try {
    const context = await requireAccessiblePiece(req, res);
    if (!context) return;
    const source = await requireAuthoredAnnotation(req, context.pieceId, req.params.annotationId);
    if ("error" in source) { res.status(source.status ?? 400).json({ error: source.error }); return; }
    res.json(await annotationTargetResponse(req, context.pieceId, source.annotation.id, source.annotation.official_part_id));
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/pieces/:pieceId/annotations/:annotationId/targets", async (req, res) => {
  const partIds = Array.isArray(req.body?.partIds) && req.body.partIds.every((id: unknown) => typeof id === "string")
    ? [...new Set(req.body.partIds as string[])] : [];
  if (partIds.length === 0 || partIds.length > 100) {
    res.status(400).json({ error: "Choose between one and 100 target parts" }); return;
  }
  try {
    const context = await requireAccessiblePiece(req, res);
    if (!context) return;
    if (context.archived) { res.status(403).json({ error: "Archived ensembles and concerts are read-only" }); return; }
    const source = await requireAuthoredAnnotation(req, context.pieceId, req.params.annotationId);
    if ("error" in source) { res.status(source.status ?? 400).json({ error: source.error }); return; }
    if (source.annotation.visibility !== "shared") { res.status(400).json({ error: "Share the annotation before adding target parts" }); return; }
    const { error } = await requestSupabase(req)
      .from("official_part_annotation_targets")
      .upsert(partIds.map((targetPartId) => ({ annotation_id: source.annotation.id, target_part_id: targetPartId })), { onConflict: "annotation_id,target_part_id", ignoreDuplicates: true });
    if (error) throw error;
    res.status(201).json(await annotationTargetResponse(req, context.pieceId, source.annotation.id, source.annotation.official_part_id));
  } catch (error) { sendDatabaseError(res, error); }
});

router.delete("/pieces/:pieceId/annotations/:annotationId/targets/:targetPartId", async (req, res) => {
  try {
    const context = await requireAccessiblePiece(req, res);
    if (!context) return;
    if (context.archived) { res.status(403).json({ error: "Archived ensembles and concerts are read-only" }); return; }
    const source = await requireAuthoredAnnotation(req, context.pieceId, req.params.annotationId);
    if ("error" in source) { res.status(source.status ?? 400).json({ error: source.error }); return; }
    if (source.annotation.visibility !== "shared") { res.status(400).json({ error: "Share the annotation before changing target parts" }); return; }
    const { error } = await requestSupabase(req).from("official_part_annotation_targets")
      .delete().eq("annotation_id", source.annotation.id).eq("target_part_id", req.params.targetPartId);
    if (error) throw error;
    res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

async function requirePlacementAnnotation(req: Parameters<typeof requestSupabase>[0], pieceId: string, annotationId: string) {
  const { data, error } = await requestSupabase(req).from("official_part_annotations").select("id, visibility")
    .eq("id", annotationId).eq("piece_id", pieceId).maybeSingle();
  if (error) throw error;
  return data;
}

router.post("/pieces/:pieceId/annotations/:annotationId/global-placement", async (req, res) => {
  const input = parsePlacementInput(req.body);
  if (!input) { res.status(400).json({ error: "Invalid placement input" }); return; }
  try {
    const context = await requireAccessiblePiece(req, res); if (!context) return;
    if (context.archived) { res.status(403).json({ error: "Archived ensembles and concerts are read-only" }); return; }
    const annotation = await requirePlacementAnnotation(req, context.pieceId, req.params.annotationId);
    if (!annotation || annotation.visibility !== "shared") { res.status(404).json({ error: "Shared annotation not found" }); return; }
    const { data, error } = await requestSupabase(req).from("official_part_annotation_global_placements").insert({
      annotation_id: req.params.annotationId, target_part_id: input.targetPartId, target_part_version: input.targetPartVersion,
      page_number: input.pageNumber, normalized_x: input.x, normalized_y: input.y, placed_by: req.user!.id,
    }).select("target_part_id, target_part_version, page_number, normalized_x, normalized_y, placed_by, updated_at, profiles!official_part_annotation_global_placements_placed_by_fkey(name)").single();
    if (error) {
      if ((error as { code?: string }).code === "23505") { res.status(409).json({ error: "Someone else placed this annotation first. Refresh to see the shared location." }); return; }
      throw error;
    }
    const profile = Array.isArray((data as any).profiles) ? (data as any).profiles[0] : (data as any).profiles;
    res.status(201).json({ targetPartId: data.target_part_id, targetPartVersion: data.target_part_version, pageNumber: data.page_number, x: data.normalized_x, y: data.normalized_y, placedById: data.placed_by, placedByName: profile?.name ?? "Unknown", updatedAt: data.updated_at });
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/annotation-preferences", async (req, res) => {
  try {
    const { data, error } = await requestSupabase(req)
      .from("annotation_preferences")
      .select("personal_color")
      .eq("user_id", req.user!.id)
      .maybeSingle();
    if (error) throw error;
    res.json({ personalColor: data?.personal_color ?? "#7c3aed" });
  } catch (error) {
    sendDatabaseError(res, error);
  }
});

router.put("/annotation-preferences", async (req, res) => {
  const personalColor = req.body?.personalColor;
  if (typeof personalColor !== "string" || !COLORS.has(personalColor)) {
    res.status(400).json({ error: "Choose a supported annotation color" });
    return;
  }
  try {
    const { data, error } = await requestSupabase(req)
      .from("annotation_preferences")
      .upsert({
        user_id: req.user!.id,
        personal_color: personalColor,
        updated_at: new Date().toISOString(),
      })
      .select("personal_color")
      .single();
    if (error) throw error;
    res.json({ personalColor: data.personal_color });
  } catch (error) {
    sendDatabaseError(res, error);
  }
});

router.delete("/pieces/:pieceId/annotations/:annotationId", async (req, res) => {
  try {
    const context = await requireAccessiblePiece(req, res);
    if (!context) return;
    if (context.archived) {
      res.status(403).json({ error: "Archived ensembles and concerts are read-only" });
      return;
    }
    const supabase = requestSupabase(req);
    const { data: current, error: currentError } = await supabase
      .from("official_part_annotations")
      .select("id, author_id, target_kind, official_part_id, visibility, approved_by")
      .eq("id", req.params.annotationId)
      .eq("piece_id", context.pieceId)
      .maybeSingle();
    if (currentError) throw currentError;
    if (!current) {
      res.status(404).json({ error: "Annotation not found" });
      return;
    }
    if (current.approved_by && current.author_id === req.user!.id) {
      res.status(403).json({ error: "Approved suggestions remain visible to their musician author but cannot be deleted" });
      return;
    }
    if (current.author_id !== req.user!.id) {
      res.status(403).json({ error: "Only the annotation author may delete" });
      return;
    }
    // Target rows are removed by their foreign-key cascade in the same delete.
    const { error } = await supabase
      .from("official_part_annotations")
      .delete()
      .eq("id", current.id);
    if (error) throw error;
    res.status(204).end();
  } catch (error) {
    sendDatabaseError(res, error);
  }
});

router.delete(
  "/pieces/:pieceId/annotations/:annotationId",
  async (req, res) => {
    try {
      const context = await requireAccessiblePiece(req, res);
      if (!context) return;
      if (context.archived) {
        res
          .status(403)
          .json({ error: "Archived ensembles and concerts are read-only" });
        return;
      }
      const supabase = requestSupabase(req);
      const { data: current, error: currentError } = await supabase
        .from("official_part_annotations")
      .select("id, author_id, target_kind, official_part_id, visibility, approved_by")
        .eq("id", req.params.annotationId)
        .eq("piece_id", context.pieceId)
        .maybeSingle();
      if (currentError) throw currentError;
      if (!current) {
        res.status(404).json({ error: "Annotation not found" });
        return;
      }
      if (current.approved_by && current.author_id === req.user!.id) {
        res.status(403).json({ error: "Approved suggestions remain visible to their musician author but cannot be deleted" });
        return;
      }
      if (current.author_id !== req.user!.id) {
        res
          .status(403)
          .json({ error: "Only the annotation author may delete" });
        return;
      }
      const { error } = await supabase
        .from("official_part_annotations")
        .delete()
        .eq("id", current.id);
      if (error) throw error;
      res.status(204).end();
    } catch (error) {
      sendDatabaseError(res, error);
    }
  },
);

export default router;
