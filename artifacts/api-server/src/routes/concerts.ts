/**
 * Concert folder routes — list, create, and detail.
 */

import { Router } from "express";
import { randomUUID } from "crypto";
import { ensembles, concerts, pieces } from "../data/mockData.js";
import { CreateConcertBody } from "@workspace/api-zod";

const router = Router();

/** GET /api/ensembles/:ensembleId/concerts */
router.get("/ensembles/:ensembleId/concerts", (req, res) => {
  const ensemble = ensembles.find((e) => e.id === req.params.ensembleId);
  if (!ensemble) {
    res.status(404).json({ error: "Ensemble not found" });
    return;
  }

  const list = concerts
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

  res.json(list);
});

/** POST /api/ensembles/:ensembleId/concerts */
router.post("/ensembles/:ensembleId/concerts", (req, res) => {
  const ensemble = ensembles.find((e) => e.id === req.params.ensembleId);
  if (!ensemble) {
    res.status(404).json({ error: "Ensemble not found" });
    return;
  }

  const parsed = CreateConcertBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const newConcert: (typeof concerts)[0] = {
    id: randomUUID(),
    ensembleId: ensemble.id,
    title: parsed.data.title,
    date: parsed.data.date ? String(parsed.data.date) : null,
    venue: parsed.data.venue ?? null,
    description: parsed.data.description ?? null,
    createdAt: new Date().toISOString(),
  };

  concerts.push(newConcert);

  res.status(201).json({
    id: newConcert.id,
    ensembleId: newConcert.ensembleId,
    title: newConcert.title,
    date: newConcert.date,
    venue: newConcert.venue,
    description: newConcert.description,
    pieceCount: 0,
    createdAt: newConcert.createdAt,
  });
});

/** GET /api/concerts/:concertId */
router.get("/concerts/:concertId", (req, res) => {
  const concert = concerts.find((c) => c.id === req.params.concertId);
  if (!concert) {
    res.status(404).json({ error: "Concert not found" });
    return;
  }

  const concertPieces = pieces
    .filter((p) => p.concertId === concert.id)
    .map((p) => ({
      id: p.id,
      concertId: p.concertId,
      title: p.title,
      composer: p.composer,
      arranger: p.arranger,
      instrument: p.instrument,
      pageCount: p.pageCount,
      annotationCount: 0,
      versionCount: 1,
      createdAt: p.createdAt,
    }));

  res.json({
    id: concert.id,
    ensembleId: concert.ensembleId,
    title: concert.title,
    date: concert.date,
    venue: concert.venue,
    description: concert.description,
    pieceCount: concertPieces.length,
    createdAt: concert.createdAt,
    pieces: concertPieces,
  });
});

export default router;
