import { Router } from "express";
import { CreateEnsembleBody } from "@workspace/api-zod";
import { requireMember, requestSupabase, sendDatabaseError } from "../lib/library.js";

const router = Router();

async function countsForEnsemble(ensembleId: string, req: Parameters<typeof requestSupabase>[0]) {
  const supabase = requestSupabase(req);
  const [{ count: memberCount, error: memberError }, { count: concertCount, error: concertError }] = await Promise.all([
    supabase.from("ensemble_memberships").select("id", { count: "exact", head: true }).eq("ensemble_id", ensembleId),
    supabase.from("concerts").select("id", { count: "exact", head: true }).eq("ensemble_id", ensembleId),
  ]);
  if (memberError || concertError) throw memberError ?? concertError;
  return { memberCount: memberCount ?? 0, concertCount: concertCount ?? 0 };
}

router.get("/ensembles", async (req, res) => {
  try {
    const supabase = requestSupabase(req);
    const { data, error } = await supabase.from("ensembles").select("id, name, description, cover_color, created_at").order("created_at", { ascending: false });
    if (error) throw error;
    res.json(await Promise.all((data ?? []).map(async (ensemble) => ({ ...await countsForEnsemble(ensemble.id, req), id: ensemble.id, name: ensemble.name, description: ensemble.description, coverColor: ensemble.cover_color, createdAt: ensemble.created_at }))));
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/ensembles", async (req, res) => {
  if (req.user!.role !== "director") { res.status(403).json({ error: "Only director accounts can create ensembles" }); return; }
  const parsed = CreateEnsembleBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid request body" }); return; }
  try {
    const { data, error } = await requestSupabase(req).from("ensembles").insert({
      name: parsed.data.name, description: parsed.data.description ?? "", cover_color: parsed.data.coverColor ?? null, owner_id: req.user!.id,
    }).select("id, name, description, cover_color, created_at").single();
    if (error) throw error;
    res.status(201).json({ id: data.id, name: data.name, description: data.description, coverColor: data.cover_color, createdAt: data.created_at, memberCount: 1, concertCount: 0 });
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/ensembles/:ensembleId", async (req, res) => {
  try {
    if (!await requireMember(req, res, req.params.ensembleId)) return;
    const supabase = requestSupabase(req);
    const [{ data: ensemble, error: ensembleError }, { data: concerts, error: concertsError }] = await Promise.all([
      supabase.from("ensembles").select("id, name, description, cover_color, created_at").eq("id", req.params.ensembleId).single(),
      supabase.from("concerts").select("id, ensemble_id, title, date, venue, description, created_at").eq("ensemble_id", req.params.ensembleId).order("date"),
    ]);
    if (ensembleError || concertsError) throw ensembleError ?? concertsError;
    const concertDetails = await Promise.all((concerts ?? []).map(async (concert) => {
      const { count, error } = await supabase.from("pieces").select("id", { count: "exact", head: true }).eq("concert_id", concert.id);
      if (error) throw error;
      return { id: concert.id, ensembleId: concert.ensemble_id, title: concert.title, date: concert.date, venue: concert.venue, description: concert.description, pieceCount: count ?? 0, createdAt: concert.created_at };
    }));
    const counts = await countsForEnsemble(ensemble.id, req);
    res.json({ id: ensemble.id, name: ensemble.name, description: ensemble.description, coverColor: ensemble.cover_color, createdAt: ensemble.created_at, ...counts, concerts: concertDetails });
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/ensembles/:ensembleId/stats", async (req, res) => {
  try {
    if (!await requireMember(req, res, req.params.ensembleId)) return;
    const supabase = requestSupabase(req);
    const { data: concerts, error } = await supabase.from("concerts").select("id").eq("ensemble_id", req.params.ensembleId);
    if (error) throw error;
    const concertIds = (concerts ?? []).map((concert) => concert.id);
    const { count: pieceCount, error: pieceError } = concertIds.length ? await supabase.from("pieces").select("id", { count: "exact", head: true }).in("concert_id", concertIds) : { count: 0, error: null };
    if (pieceError) throw pieceError;
    const counts = await countsForEnsemble(req.params.ensembleId, req);
    res.json({ ...counts, pieceCount: pieceCount ?? 0, annotationCount: 0 });
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/ensembles/:ensembleId/members", async (req, res) => {
  try {
    if (!await requireMember(req, res, req.params.ensembleId)) return;
    const { data, error } = await requestSupabase(req).from("ensemble_memberships").select("id, user_id, role, instrument, created_at, profiles!ensemble_memberships_user_id_fkey(name, email, avatar_url)").eq("ensemble_id", req.params.ensembleId).order("created_at");
    if (error) throw error;
    res.json((data ?? []).map((member) => {
      const profile = member.profiles as unknown as { name: string; email: string; avatar_url: string | null };
      return { id: member.id, userId: member.user_id, name: profile.name, email: profile.email, role: member.role, instrument: member.instrument, avatarUrl: profile.avatar_url, joinedAt: member.created_at };
    }));
  } catch (error) { sendDatabaseError(res, error); }
});

export default router;
