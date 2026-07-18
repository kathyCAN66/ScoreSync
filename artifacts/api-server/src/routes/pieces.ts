/**
 * Piece routes — list, create, detail, pages, and activity feed.
 * Page images are placeholder SVG data-URIs that simulate sheet music pages.
 */

import { Router } from "express";
import { CreatePieceBody } from "@workspace/api-zod";
import { getMembership, requireDirector, requireMember, requestSupabase, sendDatabaseError } from "../lib/library.js";

const router = Router();
const PDF_BUCKET = "piece-pdfs";
const MAX_PDF_BYTES = 25 * 1024 * 1024;
const SIGNED_URL_SECONDS = 5 * 60;

type FileKind = "conductor_score" | "musician_part";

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

async function createSignedFileUrl(req: Parameters<typeof requestSupabase>[0], storagePath: string) {
  const { data, error } = await requestSupabase(req).storage.from(PDF_BUCKET).createSignedUrl(storagePath, SIGNED_URL_SECONDS);
  if (error) throw error;
  return data.signedUrl;
}

/** GET /api/concerts/:concertId/pieces */
router.get("/concerts/:concertId/pieces", async (req, res) => {
  try {
    const supabase = requestSupabase(req);
    const { data: concert, error: concertError } = await supabase.from("concerts").select("id, ensemble_id").eq("id", req.params.concertId).maybeSingle();
    if (concertError) throw concertError;
    if (!concert) { res.status(404).json({ error: "Concert not found" }); return; }
    if (!await requireMember(req, res, concert.ensemble_id)) return;
    const { data, error } = await supabase.from("pieces").select("id, concert_id, title, composer, arranger, instrument, page_count, created_at").eq("concert_id", concert.id).order("created_at");
    if (error) throw error;
    res.json((data ?? []).map((piece) => ({ id: piece.id, concertId: piece.concert_id, title: piece.title, composer: piece.composer, arranger: piece.arranger, instrument: piece.instrument, pageCount: piece.page_count, annotationCount: 0, versionCount: 1, createdAt: piece.created_at })));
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
    const { data, error } = await supabase.from("pieces").insert({ concert_id: concert.id, title: parsed.data.title, composer: parsed.data.composer ?? null, arranger: parsed.data.arranger ?? null, instrument: parsed.data.instrument ?? null, notes: parsed.data.notes ?? null, page_count: 0 }).select("id, concert_id, title, composer, arranger, instrument, page_count, created_at").single();
    if (error) throw error;
    const { error: activityError } = await supabase.from("activity_events").insert({ ensemble_id: concert.ensemble_id, concert_id: concert.id, piece_id: data.id, actor_id: req.user!.id, type: "piece_added", description: `Added ${data.title}` });
    if (activityError) throw activityError;
    res.status(201).json({ id: data.id, concertId: data.concert_id, title: data.title, composer: data.composer, arranger: data.arranger, instrument: data.instrument, pageCount: data.page_count, annotationCount: 0, versionCount: 1, createdAt: data.created_at });
  } catch (error) { sendDatabaseError(res, error); }
});

/** GET /api/pieces/:pieceId */
async function getAccessiblePiece(req: Parameters<typeof requestSupabase>[0], pieceId: string) {
  const supabase = requestSupabase(req);
  const { data: piece, error } = await supabase.from("pieces").select("id, concert_id, title, composer, arranger, instrument, notes, page_count, created_at, concerts!pieces_concert_id_fkey(ensemble_id)").eq("id", pieceId).maybeSingle();
  if (error) throw error;
  if (!piece) return null;
  const concert = piece.concerts as unknown as { ensemble_id: string } | null;
  if (!concert) return null;
  return { piece, ensembleId: concert.ensemble_id };
}

router.get("/pieces/:pieceId", async (req, res) => {
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId);
    if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireMember(req, res, result.ensembleId)) return;
    const { piece } = result;
    res.json({ id: piece.id, concertId: piece.concert_id, title: piece.title, composer: piece.composer, arranger: piece.arranger, instrument: piece.instrument, notes: piece.notes, pageCount: piece.page_count, annotationCount: 0, versionCount: 1, createdAt: piece.created_at });
  } catch (error) { sendDatabaseError(res, error); }
});

/** Lists only files the caller may view, each with a short-lived signed URL. */
router.get("/pieces/:pieceId/files", async (req, res) => {
  try {
    const result = await getAccessiblePiece(req, req.params.pieceId);
    if (!result) { res.status(404).json({ error: "Piece not found" }); return; }
    const membership = await getMembership(req, result.ensembleId);
    if (!membership) { res.status(404).json({ error: "Piece not found" }); return; }

    const { data: files, error } = await requestSupabase(req)
      .from("piece_files")
      .select("id, piece_id, file_kind, uploader_id, original_filename, storage_path, uploaded_at, version_number")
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
      signedUrl: await createSignedFileUrl(req, file.storage_path),
    })));
    res.json({ files: responseFiles, canUploadConductorScore: membership.role === "director", maxUploadBytes: MAX_PDF_BYTES });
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

    const { data: file, error } = await requestSupabase(req).from("piece_files").insert({
      piece_id: result.piece.id,
      file_kind: fileKind,
      uploader_id: req.user!.id,
      original_filename: originalFilename.trim(),
      storage_path: storagePath,
    }).select("id, piece_id, file_kind, uploader_id, original_filename, storage_path, uploaded_at, version_number").single();
    if (error) throw error;
    const { error: activityError } = await requestSupabase(req).from("activity_events").insert({
      ensemble_id: result.ensembleId,
      concert_id: result.piece.concert_id,
      piece_id: result.piece.id,
      actor_id: req.user!.id,
      type: "version_uploaded",
      description: `${fileKind === "conductor_score" ? "Uploaded conductor score" : "Uploaded personal part"}: ${file.original_filename}`,
    });
    if (activityError) throw activityError;
    res.status(201).json({ id: file.id, pieceId: file.piece_id, fileKind: file.file_kind, uploaderId: file.uploader_id, originalFilename: file.original_filename, uploadedAt: file.uploaded_at, versionNumber: file.version_number, signedUrl: await createSignedFileUrl(req, file.storage_path) });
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
