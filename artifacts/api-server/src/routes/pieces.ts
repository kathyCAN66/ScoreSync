/**
 * Piece routes — list, create, detail, pages, and activity feed.
 * Page images are placeholder SVG data-URIs that simulate sheet music pages.
 */

import { Router, type Response } from "express";
import { PDFDocument } from "pdf-lib";
import { CreatePieceBody } from "@workspace/api-zod";
import { getMembership, requireDirector, requireMember, requestSupabase, sendDatabaseError } from "../lib/library.js";
import { adminSupabase } from "../lib/supabase.js";

const router = Router();
const PDF_BUCKET = "piece-pdfs";
const MAX_PDF_BYTES = 25 * 1024 * 1024;
const SIGNED_URL_SECONDS = 5 * 60;

function preventSignedUrlCaching(res: Response) {
  res.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
  res.set("Pragma", "no-cache");
  res.set("Expires", "0");
}

type FileKind = "conductor_score" | "musician_part";
type OfficialSourceKind = "official_conductor" | "official_part";

function isFileKind(value: unknown): value is FileKind {
  return value === "conductor_score" || value === "musician_part";
}

function isSafeOriginalFilename(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 255;
}

function isExpectedStoragePath(pieceId: string, userId: string, kind: FileKind, value: unknown): value is string {
  if (typeof value !== "string") return false;
  const escapedPiece = pieceId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedUser = userId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^pieces/${escapedPiece}/${kind}/${escapedUser}/[a-zA-Z0-9-]+\\.pdf$`, "i").test(value);
}

function isExpectedOfficialStoragePath(pieceId: string, userId: string, kind: OfficialSourceKind, value: unknown): value is string {
  if (typeof value !== "string") return false;
  const escapedPiece = pieceId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedUser = userId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^pieces/${escapedPiece}/${kind}/${escapedUser}/[a-zA-Z0-9-]+\\.pdf$`, "i").test(value);
}

function isShortText(value: unknown, limit: number, required = false): boolean {
  if (value === null && !required) return true;
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= limit;
}

async function assertUploadedPdf(supabase: ReturnType<typeof requestSupabase>, storagePath: string) {
  const pathParts = storagePath.split("/");
  const { data: storedObjects, error } = await supabase.storage.from(PDF_BUCKET).list(pathParts.slice(0, -1).join("/"), { search: pathParts.at(-1) });
  if (error) throw error;
  const stored = storedObjects?.find((object) => object.name === pathParts.at(-1));
  const metadata = stored?.metadata as { mimetype?: string; size?: number | string } | undefined;
  if (!stored || metadata?.mimetype !== "application/pdf" || Number(metadata.size) <= 0 || Number(metadata.size) > MAX_PDF_BYTES) {
    throw new Error("Uploaded object must be a PDF no larger than 25 MB");
  }
  return readPdfPageCount(supabase, storagePath);
}

function toOfficialPart(file: Record<string, unknown>, signedUrl: string) {
  return {
    id: file.id, pieceId: file.piece_id, instrument: file.instrument, subtypeLabel: file.subtype_label,
    partLabel: file.part_label, originalFilename: file.original_filename, uploadedAt: file.uploaded_at,
    versionNumber: file.version_number, pageCount: file.page_count, signedUrl,
  };
}

async function createSignedFileUrl(req: Parameters<typeof requestSupabase>[0], storagePath: string) {
  const { data, error } = await requestSupabase(req).storage.from(PDF_BUCKET).createSignedUrl(storagePath, SIGNED_URL_SECONDS);
  if (error) throw error;
  return data.signedUrl;
}

/** Reads a private PDF through the caller's Storage permissions and returns its real page count. */
async function readPdfPageCount(supabase: ReturnType<typeof requestSupabase>, storagePath: string): Promise<number> {
  const { data, error } = await supabase.storage.from(PDF_BUCKET).download(storagePath);
  if (error) throw error;
  const document = await PDFDocument.load(await data.arrayBuffer(), { ignoreEncryption: true });
  const pageCount = document.getPageCount();
  if (!Number.isSafeInteger(pageCount) || pageCount < 1) throw new Error("The PDF does not contain any pages");
  return pageCount;
}

/** Backfills legacy rows only after RLS has established that this caller can see the file. */
async function getOrBackfillPageCount(
  supabase: ReturnType<typeof requestSupabase>,
  file: { id: string; storage_path: string; page_count: number | null },
): Promise<number | null> {
  if (file.page_count !== null) return file.page_count;
  try {
    const pageCount = await readPdfPageCount(supabase, file.storage_path);
    const { error } = await adminSupabase
      .from("piece_files")
      .update({ page_count: pageCount })
      .eq("id", file.id)
      .is("page_count", null);
    if (error) console.error("[piece-files] could not persist PDF page count", error);
    return pageCount;
  } catch (error) {
    console.error("[piece-files] could not determine PDF page count", { fileId: file.id, error });
    return null;
  }
}

/** GET /api/concerts/:concertId/pieces */
router.get("/concerts/:concertId/pieces", async (req, res) => {
  try {
    const supabase = requestSupabase(req);
    const { data: concert, error: concertError } = await supabase.from("concerts").select("id, ensemble_id").eq("id", req.params.concertId).maybeSingle();
    if (concertError) throw concertError;
    if (!concert) { res.status(404).json({ error: "Concert not found" }); return; }
    if (!await requireMember(req, res, concert.ensemble_id)) return;
    const { data, error } = await supabase.from("pieces").select("id, concert_id, title, composer, arranger, instrument, page_count, set_order, created_at").eq("concert_id", concert.id).order("set_order");
    if (error) throw error;
    res.json((data ?? []).map((piece) => ({ id: piece.id, concertId: piece.concert_id, title: piece.title, composer: piece.composer, arranger: piece.arranger, instrument: piece.instrument, pageCount: piece.page_count, setOrder: piece.set_order, annotationCount: 0, versionCount: 1, createdAt: piece.created_at })));
  } catch (error) { sendDatabaseError(res, error); }
});

/** POST /api/concerts/:concertId/pieces */
router.post("/concerts/:concertId/pieces", async (req, res) => {
  const parsed = CreatePieceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  try {
    const supabase = requestSupabase(req);
    const { data: concert, error: concertError } = await supabase.from("concerts").select("id, ensemble_id").eq("id", req.params.concertId).maybeSingle();
    if (concertError) throw concertError;
    if (!concert) { res.status(404).json({ error: "Concert not found" }); return; }
    if (!await requireDirector(req, res, concert.ensemble_id)) return;
    const { count, error: countError } = await supabase.from("pieces").select("id", { count: "exact", head: true }).eq("concert_id", concert.id);
    if (countError) throw countError;
    const { data, error } = await supabase.from("pieces").insert({ concert_id: concert.id, title: parsed.data.title, composer: parsed.data.composer ?? null, arranger: parsed.data.arranger ?? null, instrument: parsed.data.instrument ?? null, notes: parsed.data.notes ?? null, page_count: 0, set_order: (count ?? 0) + 1 }).select("id, concert_id, title, composer, arranger, instrument, page_count, set_order, created_at").single();
    if (error) throw error;
    const { error: activityError } = await supabase.from("activity_events").insert({ ensemble_id: concert.ensemble_id, concert_id: concert.id, piece_id: data.id, actor_id: req.user!.id, type: "piece_added", description: `Added ${data.title}` });
    if (activityError) throw activityError;
    res.status(201).json({ id: data.id, concertId: data.concert_id, title: data.title, composer: data.composer, arranger: data.arranger, instrument: data.instrument, pageCount: data.page_count, setOrder: data.set_order, annotationCount: 0, versionCount: 1, createdAt: data.created_at });
  } catch (error) { sendDatabaseError(res, error); }
});

/** GET /api/pieces/:pieceId */
async function getAccessiblePiece(req: Parameters<typeof requestSupabase>[0], pieceId: string) {
  const supabase = requestSupabase(req);
  const { data: piece, error } = await supabase.from("pieces").select("id, concert_id, title, composer, arranger, instrument, notes, page_count, set_order, created_at, concerts!pieces_concert_id_fkey(ensemble_id, archived_at, ensembles!concerts_ensemble_id_fkey(archived_at))").eq("id", pieceId).maybeSingle();
  if (error) throw error;
  if (!piece) return null;
  const concert = piece.concerts as unknown as { ensemble_id: string; archived_at: string | null; ensembles: { archived_at: string | null } | null } | null;
  if (!concert) return null;
  return { piece, ensembleId: concert.ensemble_id, archived: Boolean(concert.archived_at || concert.ensembles?.archived_at) };
}

router.get("/pieces/:pieceId", async (req, res) => {
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId);
    if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireMember(req, res, result.ensembleId)) return;
    const { piece } = result;
    res.json({ id: piece.id, concertId: piece.concert_id, ensembleId: result.ensembleId, title: piece.title, composer: piece.composer, arranger: piece.arranger, instrument: piece.instrument, notes: piece.notes, pageCount: piece.page_count, setOrder: piece.set_order, annotationCount: 0, versionCount: 1, createdAt: piece.created_at });
  } catch (error) { sendDatabaseError(res, error); }
});

router.put("/pieces/:pieceId", async (req, res) => {
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId); if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireDirector(req, res, result.ensembleId)) return;
    const { title, composer } = req.body ?? {}; if (typeof title !== "string" || !title.trim()) { res.status(400).json({ error: "A title is required" }); return; }
    const { data, error } = await requestSupabase(req).from("pieces").update({ title: title.trim(), composer: typeof composer === "string" && composer.trim() ? composer.trim() : null }).eq("id", result.piece.id).select("id, concert_id, title, composer, arranger, instrument, notes, page_count, set_order, created_at").single();
    if (error) throw error;
    res.json({ id: data.id, concertId: data.concert_id, ensembleId: result.ensembleId, title: data.title, composer: data.composer, arranger: data.arranger, instrument: data.instrument, notes: data.notes, pageCount: data.page_count, setOrder: data.set_order, annotationCount: 0, versionCount: 1, createdAt: data.created_at });
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/pieces/:pieceId/move", async (req, res) => {
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId); if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireDirector(req, res, result.ensembleId)) return;
    const direction = req.body?.direction; if (direction !== "up" && direction !== "down") { res.status(400).json({ error: "direction must be up or down" }); return; }
    const supabase = requestSupabase(req);
    const { data: pieces, error } = await supabase.from("pieces").select("id, set_order").eq("concert_id", result.piece.concert_id).order("set_order"); if (error) throw error;
    const index = (pieces ?? []).findIndex((piece) => piece.id === result.piece.id); const swapIndex = direction === "up" ? index - 1 : index + 1;
    if (index < 0 || swapIndex < 0 || swapIndex >= (pieces ?? []).length) { res.status(204).end(); return; }
    const current = pieces![index]; const other = pieces![swapIndex];
    const temporary = -current.set_order;
    for (const [id, set_order] of [[current.id, temporary], [other.id, current.set_order], [current.id, other.set_order]] as const) { const update = await supabase.from("pieces").update({ set_order }).eq("id", id); if (update.error) throw update.error; }
    res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

router.delete("/pieces/:pieceId", async (req, res) => {
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId); if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireDirector(req, res, result.ensembleId)) return;
    const { data: files, error: filesError } = await requestSupabase(req).from("piece_files").select("storage_path").eq("piece_id", result.piece.id); if (filesError) throw filesError;
    const paths = (files ?? []).map((file) => file.storage_path);
    if (paths.length) { const { error } = await adminSupabase.storage.from(PDF_BUCKET).remove(paths); if (error) throw error; }
    const { error } = await requestSupabase(req).from("pieces").delete().eq("id", result.piece.id); if (error) throw error;
    res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

/** Lists only files the caller may view, each with a short-lived signed URL. */
router.get("/pieces/:pieceId/files", async (req, res) => {
  try {
    preventSignedUrlCaching(res);
    const result = await getAccessiblePiece(req, req.params.pieceId);
    if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    const membership = await getMembership(req, result.ensembleId);
    if (!membership) { res.status(404).json({ error: "Piece not found" }); return; }

    const { data: files, error } = await requestSupabase(req)
      .from("piece_files")
      .select("id, piece_id, file_kind, uploader_id, original_filename, storage_path, uploaded_at, version_number, page_count")
      .eq("piece_id", result.piece.id)
      .order("uploaded_at", { ascending: false });
    if (error) throw error;

    const responseFiles = await Promise.all((files ?? []).map(async (file) => ({
      id: file.id,
      pieceId: file.piece_id,
      fileKind: file.file_kind,
      uploaderId: file.uploader_id,
      originalFilename: file.original_filename,
      uploadedAt: file.uploaded_at,
      versionNumber: file.version_number,
      pageCount: await getOrBackfillPageCount(requestSupabase(req), file),
      signedUrl: await createSignedFileUrl(req, file.storage_path),
    })));
    res.json({ files: responseFiles, canUpload: !result.archived, canUploadConductorScore: !result.archived && membership.role === "director", maxUploadBytes: MAX_PDF_BYTES });
  } catch (error) { sendDatabaseError(res, error); }
});

/** Records a successfully uploaded private Storage object as the next immutable version. */
router.post("/pieces/:pieceId/files", async (req, res) => {
  const { fileKind, originalFilename, storagePath } = req.body ?? {};
  if (!isFileKind(fileKind) || !isSafeOriginalFilename(originalFilename)) {
    res.status(400).json({ error: "fileKind and originalFilename are required" });
    return;
  }

  try {
    const result = await getAccessiblePiece(req, req.params.pieceId);
    if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    const membership = await getMembership(req, result.ensembleId);
    if (!membership) { res.status(404).json({ error: "Piece not found" }); return; }
    if (result.archived) { res.status(403).json({ error: "Archived ensembles and concerts are read-only" }); return; }
    if (fileKind === "conductor_score" && membership.role !== "director") {
      res.status(403).json({ error: "Director access required to upload a conductor score" });
      return;
    }
    if (!isExpectedStoragePath(result.piece.id, req.user!.id, fileKind, storagePath)) {
      res.status(400).json({ error: "Invalid storage path" });
      return;
    }

    const pathParts = storagePath.split("/");
    const { data: storedObjects, error: storageError } = await requestSupabase(req).storage.from(PDF_BUCKET).list(pathParts.slice(0, -1).join("/"), { search: pathParts.at(-1) });
    if (storageError) throw storageError;
    const stored = storedObjects?.find((object) => object.name === pathParts.at(-1));
    const metadata = stored?.metadata as { mimetype?: string; size?: number | string } | undefined;
    if (!stored || metadata?.mimetype !== "application/pdf" || Number(metadata.size) <= 0 || Number(metadata.size) > MAX_PDF_BYTES) {
      res.status(400).json({ error: "Uploaded object must be a PDF no larger than 25 MB" });
      return;
    }
    let pageCount: number;
    try {
      pageCount = await readPdfPageCount(requestSupabase(req), storagePath);
    } catch (error) {
      const { error: cleanupError } = await requestSupabase(req).storage.from(PDF_BUCKET).remove([storagePath]);
      if (cleanupError) console.error("[piece-files] could not remove unreadable PDF", cleanupError);
      res.status(400).json({ error: "Uploaded file must be a readable PDF with at least one page" });
      return;
    }

    const { data: file, error } = await requestSupabase(req).from("piece_files").insert({
      piece_id: result.piece.id,
      file_kind: fileKind,
      uploader_id: req.user!.id,
      original_filename: originalFilename.trim(),
      storage_path: storagePath,
      page_count: pageCount,
    }).select("id, piece_id, file_kind, uploader_id, original_filename, storage_path, uploaded_at, version_number, page_count").single();
    if (error) throw error;
    const { error: activityError } = await requestSupabase(req).from("activity_events").insert({
      ensemble_id: result.ensembleId,
      concert_id: result.piece.concert_id,
      piece_id: result.piece.id,
      actor_id: req.user!.id,
      type: "version_uploaded",
      description: `${fileKind === "conductor_score" ? "Uploaded conductor score" : "Uploaded personal part"}: ${file.original_filename}`,
    });
    // The file metadata is the source of truth for a completed upload. Activity
    // is best-effort so a logging-policy mismatch can never turn a successful
    // upload into a false client-side failure.
    if (activityError) console.error("[piece-files] could not record upload activity", activityError);
    res.status(201).json({ id: file.id, pieceId: file.piece_id, fileKind: file.file_kind, uploaderId: file.uploader_id, originalFilename: file.original_filename, uploadedAt: file.uploaded_at, versionNumber: file.version_number, pageCount: file.page_count, signedUrl: await createSignedFileUrl(req, file.storage_path) });
  } catch (error) { sendDatabaseError(res, error); }
});

/** Deletes an authorized PDF's private object and its matching metadata record. */
router.delete("/pieces/:pieceId/files/:fileId", async (req, res) => {
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId);
    if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    const membership = await getMembership(req, result.ensembleId);
    if (!membership) { res.status(404).json({ error: "Piece not found" }); return; }

    const supabase = requestSupabase(req);
    const { data: file, error: fileError } = await supabase
      .from("piece_files")
      .select("id, piece_id, file_kind, uploader_id, storage_path")
      .eq("id", req.params.fileId)
      .eq("piece_id", result.piece.id)
      .maybeSingle();
    if (fileError) throw fileError;
    if (!file) { res.status(404).json({ error: "PDF file not found" }); return; }

    const mayDelete = membership.role === "director"
      || (file.file_kind === "musician_part" && file.uploader_id === req.user!.id);
    if (!mayDelete) { res.status(403).json({ error: "You cannot delete this PDF file" }); return; }

    const { error: storageError } = await supabase.storage.from(PDF_BUCKET).remove([file.storage_path]);
    if (storageError) throw storageError;
    const { error: deleteError } = await supabase.from("piece_files").delete().eq("id", file.id);
    if (deleteError) throw deleteError;
    res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

/** Current official sources and assignment roster. These endpoints never expose
 * a conductor score or another musician's part to a musician. */
router.get("/pieces/:pieceId/official-parts", async (req, res) => {
  try {
    preventSignedUrlCaching(res);
    const result = await getAccessiblePiece(req, req.params.pieceId);
    if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    const membership = await getMembership(req, result.ensembleId);
    if (!membership) { res.status(404).json({ error: "Piece not found" }); return; }
    const supabase = requestSupabase(req);
    const isDirector = membership.role === "director";
    // This RPC is the single database authorization path for the official
    // library. It returns every eligible part row by ID: all for directors,
    // all same-instrument rows for section leaders, and only the assigned row
    // for normal musicians.
    const { data: visibleParts, error } = await supabase.rpc(
      "list_accessible_official_piece_parts",
      { target_piece_id: result.piece.id },
    );
    if (error) throw error;
    const parts = await Promise.all((visibleParts ?? []).map(async (part: any) => toOfficialPart(part, await createSignedFileUrl(req, part.storage_path))));
    let conductorScore: Record<string, unknown> | null = null;
    if (isDirector) {
      const { data: score, error: scoreError } = await supabase.from("official_conductor_scores")
        .select("piece_id, original_filename, storage_path, uploaded_at, version_number, page_count").eq("piece_id", result.piece.id).maybeSingle();
      if (scoreError) throw scoreError;
      conductorScore = score ? { pieceId: score.piece_id, originalFilename: score.original_filename, uploadedAt: score.uploaded_at, versionNumber: score.version_number, pageCount: score.page_count, signedUrl: await createSignedFileUrl(req, score.storage_path) } : null;
    }
    const { data: ownAssignment, error: assignmentError } = !isDirector
      ? await supabase.from("official_part_assignments").select("official_part_id, ensemble_memberships!official_part_assignments_membership_id_fkey(user_id)").eq("piece_id", result.piece.id)
      : { data: [], error: null };
    if (assignmentError) throw assignmentError;
    const myAssignmentId = (ownAssignment ?? []).find((assignment: any) => assignment.ensemble_memberships?.user_id === req.user!.id)?.official_part_id ?? null;
    const { data: memberDetail, error: memberError } = await supabase.from("ensemble_memberships")
      .select("role, leadership_title, main_instrument").eq("ensemble_id", result.ensembleId).eq("user_id", req.user!.id).maybeSingle();
    if (memberError) throw memberError;
    const sectionInstrument = memberDetail?.main_instrument?.trim().toLowerCase();
    const canViewSectionLibrary = !isDirector
      && memberDetail?.role === "musician"
      && memberDetail?.leadership_title === "section_leader"
      && Boolean(sectionInstrument)
      && (visibleParts ?? []).some((part: any) => part.instrument.trim().toLowerCase() === sectionInstrument);
    // RLS limits section leaders to their own ensemble instrument. Keep the
    // assigned part explicit so library ordering can never change it.
    res.json({ parts, myAssignedPart: isDirector ? null : (parts.find((part) => part.id === myAssignmentId) ?? null), conductorScore, canManageOfficialParts: isDirector && !result.archived, canViewSectionLibrary, maxUploadBytes: MAX_PDF_BYTES });
  } catch (error) { sendDatabaseError(res, error); }
});

router.put("/pieces/:pieceId/official-conductor-score", async (req, res) => {
  const { originalFilename, storagePath } = req.body ?? {};
  if (!isSafeOriginalFilename(originalFilename)) { res.status(400).json({ error: "originalFilename is required" }); return; }
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId);
    if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireDirector(req, res, result.ensembleId) || result.archived) { if (result.archived) res.status(403).json({ error: "Archived ensembles and concerts are read-only" }); return; }
    const supabase = requestSupabase(req);
    const { data: current, error: currentError } = await supabase.from("official_conductor_scores").select("storage_path, version_number").eq("piece_id", result.piece.id).maybeSingle();
    if (currentError) throw currentError;
    if (storagePath === undefined) {
      if (!current) { res.status(404).json({ error: "Conductor score not found" }); return; }
      const { data, error } = await supabase.from("official_conductor_scores")
        .update({ original_filename: originalFilename.trim() })
        .eq("piece_id", result.piece.id)
        .select("piece_id, original_filename, storage_path, uploaded_at, version_number, page_count").single();
      if (error) throw error;
      res.json({ pieceId: data.piece_id, originalFilename: data.original_filename, uploadedAt: data.uploaded_at, versionNumber: data.version_number, pageCount: data.page_count, signedUrl: await createSignedFileUrl(req, data.storage_path) });
      return;
    }
    if (!isExpectedOfficialStoragePath(result.piece.id, req.user!.id, "official_conductor", storagePath)) { res.status(400).json({ error: "Invalid storage path" }); return; }
    const pageCount = await assertUploadedPdf(supabase, storagePath);
    const { data, error } = await supabase.from("official_conductor_scores").upsert({ piece_id: result.piece.id, uploader_id: req.user!.id, original_filename: originalFilename.trim(), storage_path: storagePath, page_count: pageCount, version_number: (current?.version_number ?? 0) + 1, uploaded_at: new Date().toISOString() }).select("piece_id, original_filename, storage_path, uploaded_at, version_number, page_count").single();
    if (error) throw error;
    if (current?.storage_path) await adminSupabase.storage.from(PDF_BUCKET).remove([current.storage_path]);
    res.json({ pieceId: data.piece_id, originalFilename: data.original_filename, uploadedAt: data.uploaded_at, versionNumber: data.version_number, pageCount: data.page_count, signedUrl: await createSignedFileUrl(req, data.storage_path) });
  } catch (error) { sendDatabaseError(res, error); }
});

router.delete("/pieces/:pieceId/official-conductor-score", async (req, res) => {
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId); if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireDirector(req, res, result.ensembleId)) return;
    const supabase = requestSupabase(req);
    const { data, error } = await supabase.rpc("delete_official_conductor_score_permanently", { target_piece_id: result.piece.id });
    if (error) throw error;
    const paths = (data as { storagePaths?: unknown } | null)?.storagePaths;
    if (!Array.isArray(paths) || !paths.every((path): path is string => typeof path === "string")) throw new Error("Permanent score deletion did not return storage paths");
    const { error: storageError } = await adminSupabase.storage.from(PDF_BUCKET).remove(paths);
    if (storageError) throw storageError;
    res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/pieces/:pieceId/official-parts", async (req, res) => {
  const { instrument, subtypeLabel, partLabel, originalFilename, storagePath } = req.body ?? {};
  if (!isShortText(instrument, 120, true) || (subtypeLabel !== undefined && subtypeLabel !== null && !isShortText(subtypeLabel, 120)) || !isShortText(partLabel, 120, true) || !isSafeOriginalFilename(originalFilename)) { res.status(400).json({ error: "Instrument, part label, and original filename are required" }); return; }
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId); if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireDirector(req, res, result.ensembleId) || result.archived) { if (result.archived) res.status(403).json({ error: "Archived ensembles and concerts are read-only" }); return; }
    if (!isExpectedOfficialStoragePath(result.piece.id, req.user!.id, "official_part", storagePath)) { res.status(400).json({ error: "Invalid storage path" }); return; }
    const supabase = requestSupabase(req); const pageCount = await assertUploadedPdf(supabase, storagePath);
    const { data, error } = await supabase.from("official_piece_parts").insert({ piece_id: result.piece.id, instrument: (instrument as string).trim(), subtype_label: subtypeLabel ? (subtypeLabel as string).trim() : null, part_label: (partLabel as string).trim(), uploader_id: req.user!.id, original_filename: originalFilename.trim(), storage_path: storagePath, page_count: pageCount }).select("id, piece_id, instrument, subtype_label, part_label, original_filename, storage_path, uploaded_at, version_number, page_count").single();
    if (error) throw error;
    res.status(201).json(toOfficialPart(data, await createSignedFileUrl(req, data.storage_path)));
  } catch (error) { sendDatabaseError(res, error); }
});

router.put("/pieces/:pieceId/official-parts/:partId", async (req, res) => {
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId); if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireDirector(req, res, result.ensembleId) || result.archived) { if (result.archived) res.status(403).json({ error: "Archived ensembles and concerts are read-only" }); return; }
    const supabase = requestSupabase(req); const { data: current, error: currentError } = await supabase.from("official_piece_parts").select("id, piece_id, instrument, subtype_label, part_label, original_filename, storage_path, version_number").eq("id", req.params.partId).eq("piece_id", result.piece.id).maybeSingle(); if (currentError) throw currentError;
    if (!current) { res.status(404).json({ error: "Official part not found" }); return; }
    const body = req.body ?? {}; const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const [key, limit] of [["instrument", 120], ["partLabel", 120], ["subtypeLabel", 120]] as const) if (body[key] !== undefined) { if ((body[key] === null && key === "subtypeLabel") || isShortText(body[key], limit, key !== "subtypeLabel")) update[key === "partLabel" ? "part_label" : key === "subtypeLabel" ? "subtype_label" : key] = body[key] === null ? null : body[key].trim(); else { res.status(400).json({ error: `Invalid ${key}` }); return; } }
    let oldPath: string | null = null;
    if (body.storagePath !== undefined || body.originalFilename !== undefined) {
      if (!isSafeOriginalFilename(body.originalFilename) || !isExpectedOfficialStoragePath(result.piece.id, req.user!.id, "official_part", body.storagePath)) { res.status(400).json({ error: "A valid replacement filename and storage path are required" }); return; }
      update.original_filename = body.originalFilename.trim(); update.storage_path = body.storagePath; update.page_count = await assertUploadedPdf(supabase, body.storagePath); update.version_number = current.version_number + 1; update.uploaded_at = new Date().toISOString(); update.uploader_id = req.user!.id; oldPath = current.storage_path;
    }
    const { data, error } = await supabase.from("official_piece_parts").update(update).eq("id", current.id).select("id, piece_id, instrument, subtype_label, part_label, original_filename, storage_path, uploaded_at, version_number, page_count").single(); if (error) throw error;
    if (oldPath) await adminSupabase.storage.from(PDF_BUCKET).remove([oldPath]);
    res.json(toOfficialPart(data, await createSignedFileUrl(req, data.storage_path)));
  } catch (error) { sendDatabaseError(res, error); }
});

router.delete("/pieces/:pieceId/official-parts/:partId", async (req, res) => {
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId); if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireDirector(req, res, result.ensembleId)) return;
    const { data, error } = await requestSupabase(req).rpc("delete_official_part_permanently", { target_piece_id: result.piece.id, target_part_id: req.params.partId });
    if (error) throw error;
    const response = data as { storagePaths?: unknown; removedAssignmentCount?: unknown } | null;
    const paths = response?.storagePaths;
    if (!Array.isArray(paths) || !paths.every((path): path is string => typeof path === "string")) throw new Error("Permanent part deletion did not return storage paths");
    const { error: storageError } = await adminSupabase.storage.from(PDF_BUCKET).remove(paths);
    if (storageError) throw storageError;
    res.status(200).json({ removedAssignmentCount: Number(response?.removedAssignmentCount ?? 0) });
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/pieces/:pieceId/official-part-assignments", async (req, res) => {
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId); if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireDirector(req, res, result.ensembleId)) return;
    const supabase = requestSupabase(req);
    // These tables are siblings: each has an FK to ensemble_memberships, but
    // concert_participants has no FK to official_part_assignments. Query their
    // actual relationships separately and join by membership_id in the API.
    const { data: participants, error: participantError } = await supabase.from("concert_participants")
      .select("membership_id, ensemble_memberships!concert_participants_membership_id_fkey(main_instrument, role, profiles!ensemble_memberships_user_id_fkey(name))")
      .eq("concert_id", result.piece.concert_id);
    if (participantError) throw participantError;
    const { data: assignments, error: assignmentError } = await supabase.from("official_part_assignments")
      .select("membership_id, official_piece_parts!official_part_assignments_official_part_id_fkey(id, piece_id, instrument, subtype_label, part_label, original_filename, storage_path, uploaded_at, version_number, page_count)")
      .eq("piece_id", result.piece.id);
    if (assignmentError) throw assignmentError;
    const assignmentByMembership = new Map((assignments ?? []).map((assignment: any) => [assignment.membership_id, assignment.official_piece_parts]));
    const roster = await Promise.all((participants ?? []).filter((row: any) => row.ensemble_memberships?.role === "musician").map(async (row: any) => { const part = assignmentByMembership.get(row.membership_id); return { membershipId: row.membership_id, musicianName: row.ensemble_memberships.profiles?.name ?? "Musician", ensembleInstrument: row.ensemble_memberships.main_instrument, assignedOfficialPart: part ? toOfficialPart(part, await createSignedFileUrl(req, part.storage_path)) : null }; }));
    res.json({ roster });
  } catch (error) { sendDatabaseError(res, error); }
});

router.put("/pieces/:pieceId/official-part-assignments", async (req, res) => {
  const { membershipId, officialPartId } = req.body ?? {}; if (typeof membershipId !== "string" || typeof officialPartId !== "string") { res.status(400).json({ error: "membershipId and officialPartId are required" }); return; }
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId); if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireDirector(req, res, result.ensembleId) || result.archived) { if (result.archived) res.status(403).json({ error: "Archived ensembles and concerts are read-only" }); return; }
    const { error } = await requestSupabase(req).from("official_part_assignments").upsert({ piece_id: result.piece.id, membership_id: membershipId, official_part_id: officialPartId, assigned_by: req.user!.id, assigned_at: new Date().toISOString() }, { onConflict: "piece_id,membership_id" }); if (error) throw error;
    res.status(200).json({ membershipId, officialPartId });
  } catch (error) { sendDatabaseError(res, error); }
});

router.delete("/pieces/:pieceId/official-part-assignments", async (req, res) => {
  const { membershipId } = req.body ?? {}; if (typeof membershipId !== "string") { res.status(400).json({ error: "membershipId is required" }); return; }
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId); if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireDirector(req, res, result.ensembleId)) return;
    const { error } = await requestSupabase(req).from("official_part_assignments").delete().eq("piece_id", result.piece.id).eq("membership_id", membershipId); if (error) throw error;
    res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

/**
 * GET /api/pieces/:pieceId/pages
 * Returns placeholder sheet music page images (SVG-based).
 * Replace with real signed URLs from object storage (Supabase Storage / R2).
 */
router.get("/pieces/:pieceId/pages", async (req, res) => {
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId);
    if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireMember(req, res, result.ensembleId)) return;
    res.json(Array.from({ length: result.piece.page_count }, (_, i) => ({ pageNumber: i + 1, imageUrl: buildPlaceholderPageUrl(result.piece.title, i + 1, result.piece.page_count), width: 850, height: 1100 })));
  } catch (error) { sendDatabaseError(res, error); }
});

/** GET /api/pieces/:pieceId/activity */
router.get("/pieces/:pieceId/activity", async (req, res) => {
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId);
    if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireMember(req, res, result.ensembleId)) return;
    const { data, error } = await requestSupabase(req).from("activity_events").select("id, type, description, created_at, actor_id").eq("piece_id", result.piece.id).order("created_at", { ascending: false }).limit(5);
    if (error) throw error;
    res.json((data ?? []).map((event) => ({ id: event.id, type: event.type, description: event.description, timestamp: event.created_at, userName: event.actor_id === req.user!.id ? req.user!.name : "Ensemble member", userAvatarUrl: event.actor_id === req.user!.id ? req.user!.avatarUrl : null, ensembleName: null, concertName: null, pieceName: result.piece.title })));
  } catch (error) { sendDatabaseError(res, error); }
});

// ── Helpers ────────────────────────────────────────────────────────────────

/**
 * Build a placeholder image URL that visually represents a sheet music page.
 * Uses an SVG rendered as a data-URI so no external service is needed.
 */
function buildPlaceholderPageUrl(title: string, page: number, total: number): string {
  const safeTitle = title.replace(/[<>&"]/g, "");
  const lines = generateMusicLines(page);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="850" height="1100" viewBox="0 0 850 1100">
  <rect width="850" height="1100" fill="#faf9f6"/>
  <!-- Page border -->
  <rect x="40" y="40" width="770" height="1020" fill="none" stroke="#e0ddd6" stroke-width="1"/>

  <!-- Title block (first page only) -->
  ${page === 1 ? `
  <text x="425" y="100" font-family="Georgia, serif" font-size="22" font-weight="bold" text-anchor="middle" fill="#1a1a1a">${safeTitle}</text>
  <line x1="80" y1="115" x2="770" y2="115" stroke="#c0bdb8" stroke-width="0.5"/>
  ` : `
  <text x="80" y="75" font-family="Georgia, serif" font-size="11" fill="#888">Page ${page} of ${total}</text>
  `}

  <!-- Music staves -->
  ${lines}

  <!-- Page number footer -->
  <text x="425" y="1070" font-family="Georgia, serif" font-size="11" text-anchor="middle" fill="#888">${page}</text>
</svg>`;

  const encoded = Buffer.from(svg).toString("base64");
  return `data:image/svg+xml;base64,${encoded}`;
}

/** Generate realistic-looking staff lines for a placeholder score page */
function generateMusicLines(seed: number): string {
  const parts: string[] = [];
  const startY = 135;
  const systemHeight = 55;
  const systemGap = 30;
  const lineSpacing = 8;
  const numSystems = 6;

  for (let sys = 0; sys < numSystems; sys++) {
    const baseY = startY + sys * (systemHeight + systemGap);

    // 5 staff lines per system
    for (let line = 0; line < 5; line++) {
      const y = baseY + line * lineSpacing;
      parts.push(
        `<line x1="80" y1="${y}" x2="770" y2="${y}" stroke="#2a2a2a" stroke-width="0.8"/>`
      );
    }

    // Treble clef placeholder
    parts.push(
      `<text x="88" y="${baseY + 30}" font-family="serif" font-size="48" fill="#1a1a1a" opacity="0.7">𝄞</text>`
    );

    // Time signature
    parts.push(
      `<text x="130" y="${baseY + 22}" font-family="Georgia, serif" font-size="18" font-weight="bold" fill="#1a1a1a">4</text>`,
      `<text x="130" y="${baseY + 38}" font-family="Georgia, serif" font-size="18" font-weight="bold" fill="#1a1a1a">4</text>`
    );

    // Bar lines
    const barPositions = [155, 285, 415, 545, 675, 770];
    for (const x of barPositions) {
      parts.push(
        `<line x1="${x}" y1="${baseY}" x2="${x}" y2="${baseY + lineSpacing * 4}" stroke="#1a1a1a" stroke-width="1"/>`
      );
    }

    // Pseudo-note heads (deterministic from seed + system index)
    const positions = generateNotePositions(seed * 7 + sys * 3);
    for (const [x, yOffset] of positions) {
      const noteY = baseY + 16 + yOffset;
      parts.push(
        `<ellipse cx="${x}" cy="${noteY}" rx="5" ry="3.5" fill="#1a1a1a" transform="rotate(-15 ${x} ${noteY})"/>`,
        `<line x1="${x + 4}" y1="${noteY}" x2="${x + 4}" y2="${noteY - 22}" stroke="#1a1a1a" stroke-width="1"/>`
      );
    }
  }

  return parts.join("\n  ");
}

/** Generate note x-positions and y-offsets pseudo-randomly from a seed */
function generateNotePositions(seed: number): Array<[number, number]> {
  const positions: Array<[number, number]> = [];
  const xPositions = [170, 195, 220, 250, 300, 325, 355, 380, 430, 460, 490, 520, 560, 590, 620, 650, 690, 720, 750];
  const yOptions = [-16, -12, -8, -4, 0, 4, 8, 12, 16, 20];

  // Simple LCG to get deterministic pseudo-random from seed
  let state = (seed * 1664525 + 1013904223) & 0xffffffff;
  const rand = () => {
    state = (state * 1664525 + 1013904223) & 0xffffffff;
    return (state >>> 0) / 0xffffffff;
  };

  for (const x of xPositions) {
    if (rand() > 0.3) {
      const yOffset = yOptions[Math.floor(rand() * yOptions.length)];
      positions.push([x, yOffset]);
    }
  }

  return positions;
}

export default router;
