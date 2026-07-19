import { Router } from "express";
import { getMembership, requireMember, requestSupabase, sendDatabaseError } from "../lib/library.js";

const router = Router();
const COLORS = new Set(["#dc2626", "#ea580c", "#ca8a04", "#16a34a", "#2563eb", "#7c3aed", "#db2777"]);
const SYMBOLS = new Set(["●", "▲", "★", "!", "?", "↗", "↘"]);

type AnnotationInput = {
  officialPartId: string; officialPartVersion: number; pageNumber: number; x: number; y: number;
  measureNumber: number; type: "text" | "symbol"; value: string; color: string; visibility: "personal" | "shared";
};

function parseInput(body: unknown): AnnotationInput | null {
  const value = body as Record<string, unknown> | null;
  if (!value || typeof value !== "object") return null;
  const input = {
    officialPartId: value.officialPartId, officialPartVersion: value.officialPartVersion, pageNumber: value.pageNumber,
    x: value.x, y: value.y, measureNumber: value.measureNumber, type: value.type, value: value.value,
    color: value.color, visibility: value.visibility,
  };
  if (typeof input.officialPartId !== "string" || typeof input.officialPartVersion !== "number" || !Number.isInteger(input.officialPartVersion) || input.officialPartVersion < 1
    || typeof input.pageNumber !== "number" || !Number.isInteger(input.pageNumber) || input.pageNumber < 1 || typeof input.x !== "number" || input.x < 0 || input.x > 1
    || typeof input.y !== "number" || input.y < 0 || input.y > 1 || typeof input.measureNumber !== "number" || !Number.isInteger(input.measureNumber) || input.measureNumber < 0
    || (input.type !== "text" && input.type !== "symbol") || typeof input.value !== "string" || !input.value.trim() || input.value.trim().length > 500
    || typeof input.color !== "string" || !COLORS.has(input.color) || (input.visibility !== "personal" && input.visibility !== "shared")
    || (input.type === "symbol" && !SYMBOLS.has(input.value))) return null;
  return {
    officialPartId: input.officialPartId as string, officialPartVersion: input.officialPartVersion as number,
    pageNumber: input.pageNumber as number, x: input.x as number, y: input.y as number,
    measureNumber: input.measureNumber as number, type: input.type as "text" | "symbol",
    value: (input.value as string).trim(), color: input.color as string, visibility: input.visibility as "personal" | "shared",
  };
}

function toAnnotation(row: any) {
  const author = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  return {
    id: row.id, pieceId: row.piece_id, officialPartId: row.official_part_id, officialPartVersion: row.official_part_version,
    pageNumber: row.page_number, x: row.normalized_x, y: row.normalized_y, measureNumber: row.measure_number,
    type: row.annotation_type, value: row.annotation_value, color: row.color, visibility: row.visibility,
    authorId: row.author_id, authorName: author?.name ?? "Unknown", authorRole: row.author_role,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}

async function requireAccessiblePiece(req: Parameters<typeof requestSupabase>[0], res: Parameters<typeof requireMember>[1]) {
  const { data, error } = await requestSupabase(req).from("pieces").select("id, concerts!pieces_concert_id_fkey(ensemble_id, archived_at, ensembles!concerts_ensemble_id_fkey(archived_at))").eq("id", req.params.pieceId).maybeSingle();
  if (error) throw error;
  const concert = data?.concerts as unknown as { ensemble_id: string; archived_at: string | null; ensembles: { archived_at: string | null } | null } | null;
  if (!data || !concert) { res.status(404).json({ error: "Piece not found" }); return null; }
  const membership = await getMembership(req, concert.ensemble_id);
  if (!membership) { res.status(404).json({ error: "Piece not found" }); return null; }
  return { pieceId: data.id, ensembleId: concert.ensemble_id, membership, archived: Boolean(concert.archived_at || concert.ensembles?.archived_at) };
}

async function authorRole(req: Parameters<typeof requestSupabase>[0], membershipRole: string, officialPartId: string) {
  if (membershipRole === "director") return "director";
  const { data, error } = await requestSupabase(req).rpc("annotation_author_role", { target_part_id: officialPartId });
  if (error) throw error;
  return data === "section_leader" ? "section_leader" : "musician";
}

router.get("/pieces/:pieceId/annotations", async (req, res) => {
  try {
    const context = await requireAccessiblePiece(req, res); if (!context) return;
    const { data, error } = await requestSupabase(req).from("official_part_annotations")
      .select("id, piece_id, official_part_id, official_part_version, page_number, normalized_x, normalized_y, measure_number, annotation_type, annotation_value, color, visibility, author_id, author_role, created_at, updated_at, profiles!official_part_annotations_author_id_fkey(name)")
      .eq("piece_id", context.pieceId).order("measure_number").order("page_number").order("created_at");
    if (error) throw error;
    res.json((data ?? []).map(toAnnotation));
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/pieces/:pieceId/annotations", async (req, res) => {
  const input = parseInput(req.body);
  if (!input) { res.status(400).json({ error: "Invalid annotation input" }); return; }
  try {
    const context = await requireAccessiblePiece(req, res); if (!context) return;
    if (context.archived) { res.status(403).json({ error: "Archived ensembles and concerts are read-only" }); return; }
    if (input.visibility === "personal" && context.membership.role !== "musician") { res.status(403).json({ error: "Personal annotations are for assigned musicians" }); return; }
    const role = input.visibility === "personal" ? "musician" : await authorRole(req, context.membership.role, input.officialPartId);
    const { data, error } = await requestSupabase(req).from("official_part_annotations").insert({
      piece_id: context.pieceId, official_part_id: input.officialPartId, official_part_version: input.officialPartVersion,
      page_number: input.pageNumber, normalized_x: input.x, normalized_y: input.y, measure_number: input.measureNumber,
      annotation_type: input.type, annotation_value: input.value, color: input.color, visibility: input.visibility,
      author_id: req.user!.id, author_role: role,
    }).select("id, piece_id, official_part_id, official_part_version, page_number, normalized_x, normalized_y, measure_number, annotation_type, annotation_value, color, visibility, author_id, author_role, created_at, updated_at, profiles!official_part_annotations_author_id_fkey(name)").single();
    if (error) throw error;
    res.status(201).json(toAnnotation(data));
  } catch (error) { sendDatabaseError(res, error); }
});

router.put("/pieces/:pieceId/annotations/:annotationId", async (req, res) => {
  const input = parseInput(req.body);
  if (!input) { res.status(400).json({ error: "Invalid annotation input" }); return; }
  try {
    const context = await requireAccessiblePiece(req, res); if (!context) return;
    if (context.archived) { res.status(403).json({ error: "Archived ensembles and concerts are read-only" }); return; }
    const supabase = requestSupabase(req);
    const { data: current, error: currentError } = await supabase.from("official_part_annotations").select("id, official_part_id, official_part_version, author_id").eq("id", req.params.annotationId).eq("piece_id", context.pieceId).maybeSingle();
    if (currentError) throw currentError;
    if (!current) { res.status(404).json({ error: "Annotation not found" }); return; }
    if (current.official_part_id !== input.officialPartId || current.official_part_version !== input.officialPartVersion) { res.status(400).json({ error: "Annotations cannot be moved between PDF versions" }); return; }
    const { data, error } = await supabase.from("official_part_annotations").update({
      page_number: input.pageNumber, normalized_x: input.x, normalized_y: input.y, measure_number: input.measureNumber,
      annotation_type: input.type, annotation_value: input.value, color: input.color, visibility: input.visibility, updated_at: new Date().toISOString(),
    }).eq("id", current.id).select("id, piece_id, official_part_id, official_part_version, page_number, normalized_x, normalized_y, measure_number, annotation_type, annotation_value, color, visibility, author_id, author_role, created_at, updated_at, profiles!official_part_annotations_author_id_fkey(name)").single();
    if (error) throw error;
    res.json(toAnnotation(data));
  } catch (error) { sendDatabaseError(res, error); }
});

router.delete("/pieces/:pieceId/annotations/:annotationId", async (req, res) => {
  try {
    const context = await requireAccessiblePiece(req, res); if (!context) return;
    if (context.archived) { res.status(403).json({ error: "Archived ensembles and concerts are read-only" }); return; }
    const { error } = await requestSupabase(req).from("official_part_annotations").delete().eq("id", req.params.annotationId).eq("piece_id", context.pieceId);
    if (error) throw error;
    res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

export default router;
