/**
 * Version history routes — list piece versions (placeholder; upload UI not yet implemented).
 */

import { Router } from "express";
import { pieces, pieceVersions } from "../data/mockData.js";

const router = Router();

/** GET /api/pieces/:pieceId/versions */
router.get("/pieces/:pieceId/versions", (req, res) => {
  const piece = pieces.find((p) => p.id === req.params.pieceId);
  if (!piece) {
    res.status(404).json({ error: "Piece not found" });
    return;
  }

  // Return versions for this piece, or a synthetic v1 if none exist
  let versions = pieceVersions
    .filter((v) => v.pieceId === piece.id)
    .sort((a, b) => b.versionNumber - a.versionNumber)
    .map((v) => ({
      id: v.id,
      pieceId: v.pieceId,
      versionNumber: v.versionNumber,
      label: v.label,
      changelog: v.changelog,
      uploadedBy: v.uploadedBy,
      uploadedAt: v.uploadedAt,
      pageCount: v.pageCount,
      isCurrent: v.isCurrent,
    }));

  if (versions.length === 0) {
    // Provide a synthetic initial version for pieces without explicit version data
    versions = [
      {
        id: `auto-v1-${piece.id}`,
        pieceId: piece.id,
        versionNumber: 1,
        label: "v1 — Initial upload",
        changelog: null,
        uploadedBy: "Director",
        uploadedAt: piece.createdAt,
        pageCount: piece.pageCount,
        isCurrent: true,
      },
    ];
  }

  res.json(versions);
});

export default router;
