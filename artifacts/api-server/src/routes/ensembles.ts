/**
 * Ensemble routes — CRUD + stats + member list.
 */

import { Router } from "express";
import { randomUUID } from "crypto";
import {
  ensembles,
  members,
  concerts,
  pieces,
  annotations,
  getUserFromToken,
} from "../data/mockData.js";
import { CreateEnsembleBody as ZodCreateEnsembleBody } from "@workspace/api-zod";

const router = Router();

/** GET /api/ensembles */
router.get("/ensembles", (req, res) => {
  const auth = req.headers.authorization;
  let userEnsembleIds: string[] | null = null;

  if (auth?.startsWith("Bearer ")) {
    const user = getUserFromToken(auth.slice(7));
    if (user) {
      userEnsembleIds = members
        .filter((m) => m.userId === user.id)
        .map((m) => m.ensembleId);
    }
  }

  const list = ensembles
    .filter((e) => !userEnsembleIds || userEnsembleIds.includes(e.id))
    .map((e) => ({
      id: e.id,
      name: e.name,
      description: e.description,
      coverColor: e.coverColor,
      memberCount: members.filter((m) => m.ensembleId === e.id).length,
      concertCount: concerts.filter((c) => c.ensembleId === e.id).length,
      createdAt: e.createdAt,
    }));

  res.json(list);
});

/** POST /api/ensembles */
router.post("/ensembles", (req, res) => {
  const parsed = ZodCreateEnsembleBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const newEnsemble: (typeof ensembles)[0] = {
    id: randomUUID(),
    name: parsed.data.name,
    description: parsed.data.description ?? "",
    coverColor: parsed.data.coverColor ?? null,
    directorId: "u1",
    createdAt: new Date().toISOString(),
  };

  ensembles.push(newEnsemble);

  res.status(201).json({
    id: newEnsemble.id,
    name: newEnsemble.name,
    description: newEnsemble.description,
    coverColor: newEnsemble.coverColor,
    memberCount: 0,
    concertCount: 0,
    createdAt: newEnsemble.createdAt,
  });
});

/** GET /api/ensembles/:ensembleId */
router.get("/ensembles/:ensembleId", (req, res) => {
  const ensemble = ensembles.find((e) => e.id === req.params.ensembleId);
  if (!ensemble) {
    res.status(404).json({ error: "Ensemble not found" });
    return;
  }

  const ensembleConcerts = concerts
    .filter((c) => c.ensembleId === ensemble.id)
    .map((c) => ({
      id: c.id,
      ensembleId: c.ensembleId,
      title: c.title,
      date: c.date,
      venue: c.venue,
      description: c.description,
      pieceCount: pieces.filter((p) => p.concertId === c.id).length,
      createdAt: c.createdAt,
    }));

  res.json({
    id: ensemble.id,
    name: ensemble.name,
    description: ensemble.description,
    coverColor: ensemble.coverColor,
    memberCount: members.filter((m) => m.ensembleId === ensemble.id).length,
    concertCount: ensembleConcerts.length,
    createdAt: ensemble.createdAt,
    concerts: ensembleConcerts,
  });
});

/** GET /api/ensembles/:ensembleId/stats */
router.get("/ensembles/:ensembleId/stats", (req, res) => {
  const ensemble = ensembles.find((e) => e.id === req.params.ensembleId);
  if (!ensemble) {
    res.status(404).json({ error: "Ensemble not found" });
    return;
  }

  const ensembleConcertIds = concerts
    .filter((c) => c.ensembleId === ensemble.id)
    .map((c) => c.id);

  const ensemblePieceIds = pieces
    .filter((p) => ensembleConcertIds.includes(p.concertId))
    .map((p) => p.id);

  const annotationCount = annotations.filter((a) =>
    ensemblePieceIds.includes(a.pieceId)
  ).length;

  res.json({
    concertCount: ensembleConcertIds.length,
    pieceCount: ensemblePieceIds.length,
    memberCount: members.filter((m) => m.ensembleId === ensemble.id).length,
    annotationCount,
  });
});

/** GET /api/ensembles/:ensembleId/members */
router.get("/ensembles/:ensembleId/members", (req, res) => {
  const ensemble = ensembles.find((e) => e.id === req.params.ensembleId);
  if (!ensemble) {
    res.status(404).json({ error: "Ensemble not found" });
    return;
  }

  const list = members
    .filter((m) => m.ensembleId === ensemble.id)
    .map((m) => ({
      id: m.id,
      userId: m.userId,
      name: m.name,
      email: m.email,
      role: m.role,
      instrument: m.instrument,
      avatarUrl: m.avatarUrl,
      joinedAt: m.joinedAt,
    }));

  res.json(list);
});

export default router;
