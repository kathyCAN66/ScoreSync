import { Router } from "express";
import { CreateConcertBody } from "@workspace/api-zod";
import { requireDirector, requireMember, requestSupabase, sendDatabaseError } from "../lib/library.js";

const router = Router();

async function getConcertForMember(concertId: string, req: Parameters<typeof requestSupabase>[0]) {
  const { data, error } = await requestSupabase(req).from("concerts")
    .select("id, ensemble_id, title, date, venue, description, created_at").eq("id", concertId).maybeSingle();
  if (error) throw error;
  return data;
}

router.get("/ensembles/:ensembleId/concerts", async (req, res) => {
  try {
    if (!await requireMember(req, res, req.params.ensembleId)) return;
    const supabase = requestSupabase(req);
    const { data, error } = await supabase.from("concerts").select("id, ensemble_id, title, date, venue, description, created_at").eq("ensemble_id", req.params.ensembleId).order("date");
    if (error) throw error;
    res.json(await Promise.all((data ?? []).map(async (concert) => {
      const { count, error: countError } = await supabase.from("pieces").select("id", { count: "exact", head: true }).eq("concert_id", concert.id);
      if (countError) throw countError;
      return { id: concert.id, ensembleId: concert.ensemble_id, title: concert.title, date: concert.date, venue: concert.venue, description: concert.description, pieceCount: count ?? 0, createdAt: concert.created_at };
    })));
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/ensembles/:ensembleId/concerts", async (req, res) => {
  const parsed = CreateConcertBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid request body" }); return; }
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const { data, error } = await requestSupabase(req).from("concerts").insert({
      ensemble_id: req.params.ensembleId, title: parsed.data.title, date: parsed.data.date ?? null,
      venue: parsed.data.venue ?? null, description: parsed.data.description ?? null,
    }).select("id, ensemble_id, title, date, venue, description, created_at").single();
    if (error) throw error;
    const { error: activityError } = await requestSupabase(req).from("activity_events").insert({
      ensemble_id: data.ensemble_id, concert_id: data.id, actor_id: req.user!.id, type: "concert_created", description: `Created ${data.title}`,
    });
    if (activityError) throw activityError;
    res.status(201).json({ id: data.id, ensembleId: data.ensemble_id, title: data.title, date: data.date, venue: data.venue, description: data.description, pieceCount: 0, createdAt: data.created_at });
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/concerts/:concertId", async (req, res) => {
  try {
    const concert = await getConcertForMember(req.params.concertId, req);
    if (!concert || !await requireMember(req, res, concert.ensemble_id)) { if (!concert) res.status(404).json({ error: "Concert not found" }); return; }
    const supabase = requestSupabase(req);
    const { data: pieces, error } = await supabase.from("pieces").select("id, concert_id, title, composer, arranger, instrument, page_count, created_at").eq("concert_id", concert.id).order("created_at");
    if (error) throw error;
    res.json({
      id: concert.id, ensembleId: concert.ensemble_id, title: concert.title, date: concert.date, venue: concert.venue, description: concert.description, pieceCount: (pieces ?? []).length, createdAt: concert.created_at,
      pieces: (pieces ?? []).map((piece) => ({ id: piece.id, concertId: piece.concert_id, title: piece.title, composer: piece.composer, arranger: piece.arranger, instrument: piece.instrument, pageCount: piece.page_count, annotationCount: 0, versionCount: 1, createdAt: piece.created_at })),
    });
  } catch (error) { sendDatabaseError(res, error); }
});

export default router;
