import { Router } from "express";
import { AddConcertParticipantBody, CreateConcertBody } from "@workspace/api-zod";
import { getMembership, requireDirector, requireMember, requestSupabase, sendDatabaseError } from "../lib/library.js";

const router = Router();

async function getConcertForMember(concertId: string, req: Parameters<typeof requestSupabase>[0]) {
  const { data, error } = await requestSupabase(req).from("concerts")
    .select("id, ensemble_id, title, date, venue, description, archived_at, created_at").eq("id", concertId).maybeSingle();
  if (error) throw error;
  return data;
}

function participantResponse(member: {
  id: string; user_id: string; role: "director" | "musician"; main_instrument: string | null; leadership_title: "section_leader" | null;
  profiles: unknown;
}) {
  const profile = member.profiles as { name: string; avatar_url: string | null } | null;
  return {
    membershipId: member.id,
    userId: member.user_id,
    name: profile?.name ?? "Ensemble member",
    role: member.role,
    mainInstrument: member.main_instrument,
    leadershipTitle: member.leadership_title,
    avatarUrl: profile?.avatar_url ?? null,
  };
}

async function getDirectorConcert(concertId: string, req: Parameters<typeof requestSupabase>[0], res: Parameters<typeof requireDirector>[1]) {
  const concert = await getConcertForMember(concertId, req);
  if (!concert) { res.status(404).json({ error: "Concert not found" }); return null; }
  if (!await requireDirector(req, res, concert.ensemble_id)) return null;
  return concert;
}

router.get("/ensembles/:ensembleId/concerts", async (req, res) => {
  try {
    if (!await requireMember(req, res, req.params.ensembleId)) return;
    const supabase = requestSupabase(req);
    const { data, error } = await supabase.from("concerts").select("id, ensemble_id, title, date, venue, description, archived_at, created_at").eq("ensemble_id", req.params.ensembleId).is("archived_at", null).order("date");
    if (error) throw error;
    res.json(await Promise.all((data ?? []).map(async (concert) => {
      const { count, error: countError } = await supabase.from("pieces").select("id", { count: "exact", head: true }).eq("concert_id", concert.id);
      if (countError) throw countError;
      return { id: concert.id, ensembleId: concert.ensemble_id, title: concert.title, date: concert.date, venue: concert.venue, description: concert.description, archivedAt: concert.archived_at, pieceCount: count ?? 0, createdAt: concert.created_at };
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
    }).select("id, ensemble_id, title, date, venue, description, archived_at, created_at").single();
    if (error) throw error;
    const { error: activityError } = await requestSupabase(req).from("activity_events").insert({
      ensemble_id: data.ensemble_id, concert_id: data.id, actor_id: req.user!.id, type: "concert_created", description: `Created ${data.title}`,
    });
    if (activityError) throw activityError;
    res.status(201).json({ id: data.id, ensembleId: data.ensemble_id, title: data.title, date: data.date, venue: data.venue, description: data.description, archivedAt: data.archived_at, pieceCount: 0, createdAt: data.created_at });
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/concerts/:concertId", async (req, res) => {
  try {
    const concert = await getConcertForMember(req.params.concertId, req);
    if (!concert) { res.status(404).json({ error: "Concert not found" }); return; }
    const membership = await getMembership(req, concert.ensemble_id);
    if (!membership) { res.status(404).json({ error: "Concert not found" }); return; }
    const supabase = requestSupabase(req);
    const [{ data: pieces, error }, { data: orders, error: orderError }] = await Promise.all([
      supabase.from("pieces").select("id, concert_id, title, composer, arranger, instrument, page_count, set_order, created_at").eq("concert_id", concert.id).order("set_order"),
      supabase.from("user_display_orders").select("item_id, position").eq("user_id", req.user!.id).eq("item_type", "piece").eq("parent_id", concert.id),
    ]);
    if (error || orderError) throw error ?? orderError;
    const displayPositions = new Map((orders ?? []).map((order) => [order.item_id, order.position]));
    const displayPieces = [...(pieces ?? [])].sort((left, right) => (displayPositions.get(left.id) ?? Number.MAX_SAFE_INTEGER) - (displayPositions.get(right.id) ?? Number.MAX_SAFE_INTEGER) || left.set_order - right.set_order);
    const pieceIds = (pieces ?? []).map((piece) => piece.id);
    const relevantFileKind = membership.role === "director" ? "conductor_score" : "musician_part";
    const { data: files, error: filesError } = pieceIds.length
      ? await supabase.from("piece_files")
        .select("piece_id, page_count, uploaded_at, version_number")
        .in("piece_id", pieceIds)
        .eq("file_kind", relevantFileKind)
        .order("uploaded_at", { ascending: false })
        .order("version_number", { ascending: false })
      : { data: [], error: null };
    if (filesError) throw filesError;

    // The query is RLS-scoped: directors receive conductor scores; musicians
    // can only receive their own musician-part rows. The first row is current.
    const currentFileByPiece = new Map<string, number | null>();
    for (const file of files ?? []) {
      if (!currentFileByPiece.has(file.piece_id)) currentFileByPiece.set(file.piece_id, file.page_count);
    }
    res.json({
      id: concert.id, ensembleId: concert.ensemble_id, title: concert.title, date: concert.date, venue: concert.venue, description: concert.description, archivedAt: concert.archived_at, pieceCount: (pieces ?? []).length, createdAt: concert.created_at,
      pieces: displayPieces.map((piece) => {
        const scoreUploaded = currentFileByPiece.has(piece.id);
        return {
          id: piece.id,
          concertId: piece.concert_id,
          title: piece.title,
          composer: piece.composer,
          arranger: piece.arranger,
          instrument: piece.instrument,
          pageCount: scoreUploaded ? currentFileByPiece.get(piece.id)! : null,
          scoreUploaded,
          annotationCount: 0,
          versionCount: 1,
          setOrder: piece.set_order,
          createdAt: piece.created_at,
        };
      }),
    });
  } catch (error) { sendDatabaseError(res, error); }
});

router.put("/concerts/:concertId", async (req, res) => {
  try {
    const concert = await getDirectorConcert(req.params.concertId, req, res); if (!concert) return;
    const { title, date, venue, description } = req.body ?? {};
    if (typeof title !== "string" || !title.trim()) { res.status(400).json({ error: "A title is required" }); return; }
    const { data, error } = await requestSupabase(req).from("concerts").update({ title: title.trim(), date: date || null, venue: venue || null, description: description || null }).eq("id", concert.id).select("id, ensemble_id, title, date, venue, description, archived_at, created_at").single();
    if (error) throw error;
    const { count, error: countError } = await requestSupabase(req).from("pieces").select("id", { count: "exact", head: true }).eq("concert_id", data.id); if (countError) throw countError;
    res.json({ id: data.id, ensembleId: data.ensemble_id, title: data.title, date: data.date, venue: data.venue, description: data.description, archivedAt: data.archived_at, pieceCount: count ?? 0, createdAt: data.created_at });
  } catch (error) { sendDatabaseError(res, error); }
});
router.post("/concerts/:concertId/archive", async (req, res) => { try { const c = await getDirectorConcert(req.params.concertId, req, res); if (!c) return; const { error } = await requestSupabase(req).from("concerts").update({ archived_at: new Date().toISOString() }).eq("id", c.id); if (error) throw error; res.status(204).end(); } catch (error) { sendDatabaseError(res, error); } });
router.post("/concerts/:concertId/restore", async (req, res) => { try { const c = await getDirectorConcert(req.params.concertId, req, res); if (!c) return; const { error } = await requestSupabase(req).from("concerts").update({ archived_at: null }).eq("id", c.id); if (error) throw error; res.status(204).end(); } catch (error) { sendDatabaseError(res, error); } });
router.delete("/concerts/:concertId", async (req, res) => { try { const c = await getDirectorConcert(req.params.concertId, req, res); if (!c) return; const { error } = await requestSupabase(req).from("concerts").delete().eq("id", c.id); if (error) throw error; res.status(204).end(); } catch (error) { sendDatabaseError(res, error); } });

router.get("/concerts/:concertId/participants", async (req, res) => {
  try {
    const concert = await getDirectorConcert(req.params.concertId, req, res);
    if (!concert) return;
    const { data, error } = await requestSupabase(req)
      .from("concert_participants")
      .select("ensemble_memberships!concert_participants_membership_id_fkey(id, user_id, role, main_instrument, leadership_title, profiles!ensemble_memberships_user_id_fkey(name, avatar_url))")
      .eq("concert_id", concert.id);
    if (error) throw error;
    const participants = (data ?? [])
      .map((row) => row.ensemble_memberships as unknown as Parameters<typeof participantResponse>[0] | null)
      .filter((member): member is Parameters<typeof participantResponse>[0] => member !== null)
      .map(participantResponse)
      .sort((left, right) => left.name.localeCompare(right.name));
    res.json(participants);
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/concerts/:concertId/participants", async (req, res) => {
  const parsed = AddConcertParticipantBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "membershipId is required" }); return; }
  try {
    const concert = await getDirectorConcert(req.params.concertId, req, res);
    if (!concert) return;
    const supabase = requestSupabase(req);
    const { data: member, error: memberError } = await supabase
      .from("ensemble_memberships")
      .select("id, user_id, role, main_instrument, leadership_title, profiles!ensemble_memberships_user_id_fkey(name, avatar_url)")
      .eq("id", parsed.data.membershipId).eq("ensemble_id", concert.ensemble_id).eq("role", "musician").maybeSingle();
    if (memberError) throw memberError;
    if (!member) { res.status(404).json({ error: "Musician not found in this ensemble" }); return; }
    const { error } = await supabase.from("concert_participants")
      .upsert({ concert_id: concert.id, membership_id: member.id }, { onConflict: "concert_id,membership_id", ignoreDuplicates: true });
    if (error) throw error;
    res.status(201).json(participantResponse(member));
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/concerts/:concertId/participants/add-all", async (req, res) => {
  try {
    const concert = await getDirectorConcert(req.params.concertId, req, res);
    if (!concert) return;
    const supabase = requestSupabase(req);
    const [{ data: members, error: membersError }, { data: existing, error: existingError }] = await Promise.all([
      supabase.from("ensemble_memberships").select("id").eq("ensemble_id", concert.ensemble_id).eq("role", "musician"),
      supabase.from("concert_participants").select("membership_id").eq("concert_id", concert.id),
    ]);
    if (membersError || existingError) throw membersError ?? existingError;
    const existingIds = new Set((existing ?? []).map((participant) => participant.membership_id));
    const additions = (members ?? []).filter((member) => !existingIds.has(member.id));
    if (additions.length) {
      const { error } = await supabase.from("concert_participants")
        .insert(additions.map((member) => ({ concert_id: concert.id, membership_id: member.id })));
      if (error) throw error;
    }
    res.json({ addedCount: additions.length });
  } catch (error) { sendDatabaseError(res, error); }
});

router.delete("/concerts/:concertId/participants/:membershipId", async (req, res) => {
  try {
    const concert = await getDirectorConcert(req.params.concertId, req, res);
    if (!concert) return;
    const { error } = await requestSupabase(req).from("concert_participants")
      .delete().eq("concert_id", concert.id).eq("membership_id", req.params.membershipId);
    if (error) throw error;
    res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

export default router;
