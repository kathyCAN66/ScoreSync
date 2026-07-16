/**
 * Annotation routes — list and create (placeholder; drawing UI not yet implemented).
 */

import { Router } from "express";
import { randomUUID } from "crypto";
import { pieces, annotations, getUserFromToken } from "../data/mockData.js";
import { CreateAnnotationBody } from "@workspace/api-zod";

const router = Router();

/** GET /api/pieces/:pieceId/annotations */
router.get("/pieces/:pieceId/annotations", (req, res) => {
  const piece = pieces.find((p) => p.id === req.params.pieceId);
  if (!piece) {
    res.status(404).json({ error: "Piece not found" });
    return;
  }

  const list = annotations
    .filter((a) => a.pieceId === piece.id)
    .map((a) => ({
      id: a.id,
      pieceId: a.pieceId,
      pageNumber: a.pageNumber,
      x: a.x,
      y: a.y,
      type: a.type,
      content: a.content,
      authorName: a.authorName,
      authorAvatarUrl: a.authorAvatarUrl,
      color: a.color,
      createdAt: a.createdAt,
    }));

  res.json(list);
});

/** POST /api/pieces/:pieceId/annotations */
router.post("/pieces/:pieceId/annotations", (req, res) => {
  const piece = pieces.find((p) => p.id === req.params.pieceId);
  if (!piece) {
    res.status(404).json({ error: "Piece not found" });
    return;
  }

  const parsed = CreateAnnotationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  // Attempt to get author from auth header
  let authorName = "Unknown";
  let authorAvatarUrl: string | null = null;
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) {
    const user = getUserFromToken(auth.slice(7));
    if (user) {
      authorName = user.name;
      authorAvatarUrl = user.avatarUrl;
    }
  }

  const newAnnotation: (typeof annotations)[0] = {
    id: randomUUID(),
    pieceId: piece.id,
    pageNumber: parsed.data.pageNumber,
    x: parsed.data.x,
    y: parsed.data.y,
    type: parsed.data.type as (typeof annotations)[0]["type"],
    content: parsed.data.content,
    authorId: "unknown",
    authorName,
    authorAvatarUrl,
    color: parsed.data.color ?? null,
    createdAt: new Date().toISOString(),
  };

  annotations.push(newAnnotation);

  res.status(201).json({
    id: newAnnotation.id,
    pieceId: newAnnotation.pieceId,
    pageNumber: newAnnotation.pageNumber,
    x: newAnnotation.x,
    y: newAnnotation.y,
    type: newAnnotation.type,
    content: newAnnotation.content,
    authorName: newAnnotation.authorName,
    authorAvatarUrl: newAnnotation.authorAvatarUrl,
    color: newAnnotation.color,
    createdAt: newAnnotation.createdAt,
  });
});

export default router;
