import { Router } from "express";
import { requestSupabase, sendDatabaseError } from "../lib/library.js";

const router = Router();

router.get("/dashboard", async (req, res) => {
  try {
    const supabase = requestSupabase(req);
    const { data: ensembles, error: ensemblesError } = await supabase
      .from("ensembles")
      .select("id, name, description, cover_color, archived_at, created_at")
      .order("created_at", { ascending: false });
    if (ensemblesError) throw ensemblesError;

    const ensembleRows = Array.isArray(ensembles) ? ensembles : [];
    const ensembleIds = ensembleRows.map((ensemble) => ensemble.id);
    if (ensembleIds.length === 0) {
      res.json({
        user: { id: req.user!.id, email: req.user!.email, name: req.user!.name, role: req.user!.role, avatarUrl: req.user!.avatarUrl },
        ensembles: [],
        recentActivity: [],
        stats: { totalEnsembles: 0, totalConcerts: 0, totalPieces: 0 },
      });
      return;
    }

    const [{ data: memberships, error: membershipsError }, { data: concerts, error: concertsError }, { data: events, error: eventsError }, { data: orderRows, error: orderError }] = await Promise.all([
      supabase.from("ensemble_memberships").select("ensemble_id").in("ensemble_id", ensembleIds),
      supabase.from("concerts").select("id, ensemble_id, title, date, venue, description, archived_at, created_at").in("ensemble_id", ensembleIds),
      supabase.from("activity_events").select("id, type, description, created_at, ensemble_id, concert_id, piece_id, actor_id").in("ensemble_id", ensembleIds).order("created_at", { ascending: false }).limit(10),
      supabase.from("user_display_orders").select("item_id, position").eq("user_id", req.user!.id).eq("item_type", "ensemble").is("parent_id", null),
    ]);
    if (membershipsError || concertsError || eventsError || orderError) throw membershipsError ?? concertsError ?? eventsError ?? orderError;

    const membershipRows = Array.isArray(memberships) ? memberships : [];
    const concertRows = Array.isArray(concerts) ? concerts : [];
    const eventRows = Array.isArray(events) ? events : [];
    const concertIds = concertRows.map((concert) => concert.id);
    const { data: pieces, error: piecesError } = concertIds.length
      ? await supabase.from("pieces").select("concert_id").in("concert_id", concertIds)
      : { data: [], error: null };
    if (piecesError) throw piecesError;

    const memberCounts = new Map<string, number>();
    for (const membership of membershipRows) memberCounts.set(membership.ensemble_id, (memberCounts.get(membership.ensemble_id) ?? 0) + 1);
    const concertCounts = new Map<string, number>();
    for (const concert of concertRows.filter((concert) => !concert.archived_at)) concertCounts.set(concert.ensemble_id, (concertCounts.get(concert.ensemble_id) ?? 0) + 1);
    const ensembleNames = new Map(ensembleRows.map((ensemble) => [ensemble.id, ensemble.name]));
    const pieceCounts = new Map<string, number>();
    for (const piece of pieces ?? []) pieceCounts.set(piece.concert_id, (pieceCounts.get(piece.concert_id) ?? 0) + 1);
    const orderByEnsemble = new Map((orderRows ?? []).map((row) => [row.item_id, row.position]));
    const activeEnsembles = ensembleRows.filter((ensemble) => !ensemble.archived_at).sort((left, right) => (orderByEnsemble.get(left.id) ?? Number.MAX_SAFE_INTEGER) - (orderByEnsemble.get(right.id) ?? Number.MAX_SAFE_INTEGER) || new Date(right.created_at).getTime() - new Date(left.created_at).getTime());
    const archivedEnsembles = ensembleRows.filter((ensemble) => ensemble.archived_at || concertRows.some((concert) => concert.ensemble_id === ensemble.id && concert.archived_at));
    const asEnsemble = (ensemble: typeof ensembleRows[number]) => ({ id: ensemble.id, name: ensemble.name, description: ensemble.description, coverColor: ensemble.cover_color, archivedAt: ensemble.archived_at, memberCount: memberCounts.get(ensemble.id) ?? 0, concertCount: concertCounts.get(ensemble.id) ?? 0, createdAt: ensemble.created_at });

    res.json({
      user: { id: req.user!.id, email: req.user!.email, name: req.user!.name, role: req.user!.role, avatarUrl: req.user!.avatarUrl },
      ensembles: activeEnsembles.map(asEnsemble),
      archivedEnsembles: archivedEnsembles.map((ensemble) => ({ ...asEnsemble(ensemble), concerts: concertRows.filter((concert) => concert.ensemble_id === ensemble.id && (ensemble.archived_at || concert.archived_at)).map((concert) => ({ id: concert.id, ensembleId: concert.ensemble_id, title: concert.title, date: concert.date, venue: concert.venue, description: concert.description, archivedAt: concert.archived_at, pieceCount: pieceCounts.get(concert.id) ?? 0, createdAt: concert.created_at })) })),
      recentActivity: eventRows.map((event) => ({
        id: event.id, type: event.type, description: event.description, timestamp: event.created_at,
        userName: event.actor_id === req.user!.id ? req.user!.name : "Ensemble member", userAvatarUrl: event.actor_id === req.user!.id ? req.user!.avatarUrl : null,
        ensembleName: ensembleNames.get(event.ensemble_id) ?? null, concertName: null, pieceName: null,
      })),
      stats: { totalEnsembles: activeEnsembles.length, totalConcerts: concertRows.filter((concert) => !concert.archived_at).length, totalPieces: (pieces ?? []).length },
    });
  } catch (error) { sendDatabaseError(res, error); }
});

export default router;
