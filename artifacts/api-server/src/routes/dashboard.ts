import { Router } from "express";
import { requestSupabase, sendDatabaseError } from "../lib/library.js";

const router = Router();

router.get("/dashboard", async (req, res) => {
  try {
    const supabase = requestSupabase(req);
    const { data: ensembles, error: ensemblesError } = await supabase
      .from("ensembles")
      .select("id, name, description, cover_color, created_at")
      .order("created_at", { ascending: false });
    if (ensemblesError) throw ensemblesError;

    const ensembleIds = (ensembles ?? []).map((ensemble) => ensemble.id);
    const [{ data: memberships, error: membershipsError }, { data: concerts, error: concertsError }, { data: events, error: eventsError }] = await Promise.all([
      ensembleIds.length ? supabase.from("ensemble_memberships").select("ensemble_id").in("ensemble_id", ensembleIds) : Promise.resolve({ data: [], error: null }),
      ensembleIds.length ? supabase.from("concerts").select("id, ensemble_id").in("ensemble_id", ensembleIds) : Promise.resolve({ data: [], error: null }),
      ensembleIds.length ? supabase.from("activity_events").select("id, type, description, created_at, ensemble_id, concert_id, piece_id, actor_id").in("ensemble_id", ensembleIds).order("created_at", { ascending: false }).limit(10) : Promise.resolve({ data: [], error: null }),
    ]);
    if (membershipsError || concertsError || eventsError) throw membershipsError ?? concertsError ?? eventsError;

    const concertIds = (concerts ?? []).map((concert) => concert.id);
    const { count: pieceCount, error: piecesError } = concertIds.length
      ? await supabase.from("pieces").select("id", { count: "exact", head: true }).in("concert_id", concertIds)
      : { count: 0, error: null };
    if (piecesError) throw piecesError;

    const memberCounts = new Map<string, number>();
    for (const membership of memberships ?? []) memberCounts.set(membership.ensemble_id, (memberCounts.get(membership.ensemble_id) ?? 0) + 1);
    const concertCounts = new Map<string, number>();
    for (const concert of concerts ?? []) concertCounts.set(concert.ensemble_id, (concertCounts.get(concert.ensemble_id) ?? 0) + 1);
    const ensembleNames = new Map((ensembles ?? []).map((ensemble) => [ensemble.id, ensemble.name]));

    res.json({
      user: { id: req.user!.id, email: req.user!.email, name: req.user!.name, role: req.user!.role, avatarUrl: req.user!.avatarUrl },
      ensembles: (ensembles ?? []).map((ensemble) => ({
        id: ensemble.id, name: ensemble.name, description: ensemble.description, coverColor: ensemble.cover_color,
        memberCount: memberCounts.get(ensemble.id) ?? 0, concertCount: concertCounts.get(ensemble.id) ?? 0, createdAt: ensemble.created_at,
      })),
      recentActivity: (events ?? []).map((event) => ({
        id: event.id, type: event.type, description: event.description, timestamp: event.created_at,
        userName: event.actor_id === req.user!.id ? req.user!.name : "Ensemble member", userAvatarUrl: event.actor_id === req.user!.id ? req.user!.avatarUrl : null,
        ensembleName: ensembleNames.get(event.ensemble_id) ?? null, concertName: null, pieceName: null,
      })),
      stats: { totalEnsembles: ensembleIds.length, totalConcerts: (concerts ?? []).length, totalPieces: pieceCount ?? 0 },
    });
  } catch (error) { sendDatabaseError(res, error); }
});

export default router;
