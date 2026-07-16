/**
 * Piece routes — list, create, detail, pages, and activity feed.
 * Page images are placeholder SVG data-URIs that simulate sheet music pages.
 */

import { Router } from "express";
import { randomUUID } from "crypto";
import { concerts, pieces, annotations, activityItems } from "../data/mockData.js";
import { CreatePieceBody } from "@workspace/api-zod";

const router = Router();

/** GET /api/concerts/:concertId/pieces */
router.get("/concerts/:concertId/pieces", (req, res) => {
  const concert = concerts.find((c) => c.id === req.params.concertId);
  if (!concert) {
    res.status(404).json({ error: "Concert not found" });
    return;
  }

  const list = pieces
    .filter((p) => p.concertId === concert.id)
    .map((p) => ({
      id: p.id,
      concertId: p.concertId,
      title: p.title,
      composer: p.composer,
      arranger: p.arranger,
      instrument: p.instrument,
      pageCount: p.pageCount,
      annotationCount: annotations.filter((a) => a.pieceId === p.id).length,
      versionCount: 1,
      createdAt: p.createdAt,
    }));

  res.json(list);
});

/** POST /api/concerts/:concertId/pieces */
router.post("/concerts/:concertId/pieces", (req, res) => {
  const concert = concerts.find((c) => c.id === req.params.concertId);
  if (!concert) {
    res.status(404).json({ error: "Concert not found" });
    return;
  }

  const parsed = CreatePieceBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const newPiece: (typeof pieces)[0] = {
    id: randomUUID(),
    concertId: concert.id,
    title: parsed.data.title,
    composer: parsed.data.composer ?? null,
    arranger: parsed.data.arranger ?? null,
    instrument: parsed.data.instrument ?? null,
    notes: parsed.data.notes ?? null,
    pageCount: 4,
    createdAt: new Date().toISOString(),
  };

  pieces.push(newPiece);

  res.status(201).json({
    id: newPiece.id,
    concertId: newPiece.concertId,
    title: newPiece.title,
    composer: newPiece.composer,
    arranger: newPiece.arranger,
    instrument: newPiece.instrument,
    pageCount: newPiece.pageCount,
    annotationCount: 0,
    versionCount: 1,
    createdAt: newPiece.createdAt,
  });
});

/** GET /api/pieces/:pieceId */
router.get("/pieces/:pieceId", (req, res) => {
  const piece = pieces.find((p) => p.id === req.params.pieceId);
  if (!piece) {
    res.status(404).json({ error: "Piece not found" });
    return;
  }

  res.json({
    id: piece.id,
    concertId: piece.concertId,
    title: piece.title,
    composer: piece.composer,
    arranger: piece.arranger,
    instrument: piece.instrument,
    notes: piece.notes,
    pageCount: piece.pageCount,
    annotationCount: annotations.filter((a) => a.pieceId === piece.id).length,
    versionCount: 1,
    createdAt: piece.createdAt,
  });
});

/**
 * GET /api/pieces/:pieceId/pages
 * Returns placeholder sheet music page images (SVG-based).
 * Replace with real signed URLs from object storage (Supabase Storage / R2).
 */
router.get("/pieces/:pieceId/pages", (req, res) => {
  const piece = pieces.find((p) => p.id === req.params.pieceId);
  if (!piece) {
    res.status(404).json({ error: "Piece not found" });
    return;
  }

  const pages = Array.from({ length: piece.pageCount }, (_, i) => ({
    pageNumber: i + 1,
    imageUrl: buildPlaceholderPageUrl(piece.title, i + 1, piece.pageCount),
    width: 850,
    height: 1100,
  }));

  res.json(pages);
});

/** GET /api/pieces/:pieceId/activity */
router.get("/pieces/:pieceId/activity", (req, res) => {
  const piece = pieces.find((p) => p.id === req.params.pieceId);
  if (!piece) {
    res.status(404).json({ error: "Piece not found" });
    return;
  }

  // Return general activity filtered/tagged to this piece
  const feed = activityItems
    .filter((a) => a.pieceName === piece.title || !a.pieceName)
    .slice(0, 5);

  res.json(feed);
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
