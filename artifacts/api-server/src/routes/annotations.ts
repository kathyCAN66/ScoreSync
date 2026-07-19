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
  visibility: "personal" | "shared";
};
const DIRECTOR_SHARED_COLOR = "#7c3aed";
const SECTION_LEADER_SHARED_COLOR = "#16a34a";
const annotationFields =
  "id, piece_id, target_kind, official_part_id, official_part_version, page_number, normalized_x, normalized_y, measure_number, annotation_type, annotation_value, color, visibility, author_id, author_role, published_from_annotation_id, published_from_created_at, created_at, updated_at, profiles!official_part_annotations_author_id_fkey(name)";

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
    (input.visibility !== "personal" && input.visibility !== "shared") ||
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
    visibility: input.visibility as "personal" | "shared",
  };
}

function toAnnotation(row: any) {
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
    publishedFromAnnotationId: row.published_from_annotation_id,
    publishedFromCreatedAt: row.published_from_created_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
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
    res.json((data ?? []).map(toAnnotation));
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
      (context.membership.role !== "director" ||
        input.visibility !== "personal")
    ) {
      res.status(403).json({
        error: "Conductor-score annotations are private director notes",
      });
      return;
    }
    if (input.visibility === "shared" && input.targetKind !== "official_part") {
      res
        .status(403)
        .json({ error: "Shared annotations must target an official part" });
      return;
    }
    const role =
      input.visibility === "personal"
        ? "musician"
        : await authorRole(req, context.membership.role, input.officialPartId);
    const authorRoleValue =
      input.visibility === "personal"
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
        "id, target_kind, official_part_id, official_part_version, author_id, visibility",
      )
      .eq("id", req.params.annotationId)
      .eq("piece_id", context.pieceId)
      .maybeSingle();
    if (currentError) throw currentError;
    if (!current) {
      res.status(404).json({ error: "Annotation not found" });
      return;
    }
    if (current.author_id !== req.user!.id) {
      res.status(403).json({
        error: "Only the annotation author may edit or change visibility",
      });
      return;
    }
    const mayUnpublish =
      current.visibility === "shared" &&
      input.visibility === "personal" &&
      current.author_id === req.user!.id;
    if (
      current.target_kind !== input.targetKind ||
      current.official_part_id !== input.officialPartId ||
      current.official_part_version !== input.officialPartVersion ||
      (current.visibility !== input.visibility && !mayUnpublish)
    ) {
      res.status(400).json({
        error:
          "Annotations cannot be moved between targets, versions, or visibility modes",
      });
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
        color:
          current.visibility === "shared" && !mayUnpublish
            ? undefined
            : input.color,
        visibility: input.visibility,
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
    if (context.archived || context.membership.role === "musician") {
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
      .eq("visibility", "personal")
      .eq("target_kind", "official_part");
    if (sourceError) throw sourceError;
    if ((sources ?? []).length !== annotationIds.length) {
      res.status(403).json({
        error: "Only your personal official-part annotations can be published",
      });
      return;
    }
    const rows = await Promise.all(
      (sources ?? []).map(async (source: any) => ({
        piece_id: source.piece_id,
        target_kind: "official_part",
        official_part_id: source.official_part_id,
        official_part_version: source.official_part_version,
        page_number: source.page_number,
        normalized_x: source.normalized_x,
        normalized_y: source.normalized_y,
        measure_number: source.measure_number,
        annotation_type: source.annotation_type,
        annotation_value: source.annotation_value,
        color:
          (await authorRole(
            req,
            context.membership.role,
            source.official_part_id,
          )) === "director"
            ? DIRECTOR_SHARED_COLOR
            : SECTION_LEADER_SHARED_COLOR,
        visibility: "shared",
        author_id: req.user!.id,
        author_role: await authorRole(
          req,
          context.membership.role,
          source.official_part_id,
        ),
        published_from_annotation_id: source.id,
        published_from_created_at: source.created_at,
      })),
    );
    const { data, error } = await supabase
      .from("official_part_annotations")
      .insert(rows)
      .select(annotationFields);
    if (error) throw error;
    res.status(201).json((data ?? []).map(toAnnotation));
  } catch (error) {
    sendDatabaseError(res, error);
  }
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
        .select("id, author_id")
        .eq("id", req.params.annotationId)
        .eq("piece_id", context.pieceId)
        .maybeSingle();
      if (currentError) throw currentError;
      if (!current) {
        res.status(404).json({ error: "Annotation not found" });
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
