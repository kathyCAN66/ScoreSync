import { Router } from "express";
import { randomBytes } from "node:crypto";
import { CreateEnsembleBody, JoinEnsembleBody, UpdateEnsembleMemberBody, CreateEnsembleInstrumentBody, PreviewEnsembleJoinBody, UpdateMyEnsembleMembershipBody, ImportEnsembleRosterBody, ReviewEnsembleRosterClaimBody } from "@workspace/api-zod";
import { getMembership, requireDirector, requireMember, requestSupabase, sendDatabaseError } from "../lib/library.js";

const router = Router();
const JOIN_CODE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function createJoinCode() {
  return randomBytes(5).toString("hex").toUpperCase();
}

async function countsForEnsemble(ensembleId: string, req: Parameters<typeof requestSupabase>[0]) {
  const supabase = requestSupabase(req);
  const [{ count: memberCount, error: memberError }, { count: concertCount, error: concertError }] = await Promise.all([
    supabase.from("ensemble_memberships").select("id", { count: "exact", head: true }).eq("ensemble_id", ensembleId),
    supabase.from("concerts").select("id", { count: "exact", head: true }).eq("ensemble_id", ensembleId).is("archived_at", null),
  ]);
  if (memberError || concertError) throw memberError ?? concertError;
  return { memberCount: memberCount ?? 0, concertCount: concertCount ?? 0 };
}

router.get("/ensembles", async (req, res) => {
  try {
    const supabase = requestSupabase(req);
    const [{ data, error }, { data: orders, error: orderError }] = await Promise.all([
      supabase.from("ensembles").select("id, name, description, cover_color, archived_at, created_at").is("archived_at", null).order("created_at", { ascending: false }),
      supabase.from("user_display_orders").select("item_id, position").eq("user_id", req.user!.id).eq("item_type", "ensemble").is("parent_id", null),
    ]);
    if (error || orderError) throw error ?? orderError;
    const positions = new Map((orders ?? []).map((order) => [order.item_id, order.position]));
    const sorted = [...(data ?? [])].sort((left, right) => (positions.get(left.id) ?? Number.MAX_SAFE_INTEGER) - (positions.get(right.id) ?? Number.MAX_SAFE_INTEGER) || new Date(right.created_at).getTime() - new Date(left.created_at).getTime());
    res.json(await Promise.all(sorted.map(async (ensemble) => ({ ...await countsForEnsemble(ensemble.id, req), id: ensemble.id, name: ensemble.name, description: ensemble.description, coverColor: ensemble.cover_color, archivedAt: ensemble.archived_at, createdAt: ensemble.created_at }))));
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

router.put("/ensembles/order", async (req, res) => {
  try {
    if (req.user!.role !== "director") { res.status(403).json({ error: "Director access required" }); return; }
    const ids = req.body?.ensembleIds;
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) { res.status(400).json({ error: "ensembleIds is required" }); return; }
    const supabase = requestSupabase(req);
    const { data: ensembles, error: ensemblesError } = await supabase.from("ensembles").select("id").in("id", ids).is("archived_at", null);
    if (ensemblesError) throw ensemblesError;
    if ((ensembles ?? []).length !== ids.length || new Set(ids).size !== ids.length) { res.status(400).json({ error: "Order must contain each active accessible ensemble once" }); return; }
    const { error } = await supabase.from("ensemble_dashboard_orders").upsert(ids.map((ensembleId, position) => ({ user_id: req.user!.id, ensemble_id: ensembleId, position })), { onConflict: "user_id,ensemble_id" });
    if (error) throw error;
    res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

router.put("/display-order", async (req, res) => {
  try {
    const { itemType, parentId = null, itemIds } = req.body ?? {};
    if (!['ensemble', 'concert', 'piece'].includes(itemType) || !Array.isArray(itemIds) || itemIds.some((id) => typeof id !== 'string') || new Set(itemIds).size !== itemIds.length) { res.status(400).json({ error: 'Invalid display order' }); return; }
    if ((itemType === 'ensemble') !== (parentId === null) || (itemType !== 'ensemble' && typeof parentId !== 'string')) { res.status(400).json({ error: 'Invalid display-order scope' }); return; }
    const supabase = requestSupabase(req);
    let query = itemType === 'ensemble'
      ? supabase.from('ensembles').select('id').in('id', itemIds).is('archived_at', null)
      : itemType === 'concert'
        ? supabase.from('concerts').select('id').in('id', itemIds).eq('ensemble_id', parentId).is('archived_at', null)
        : supabase.from('pieces').select('id, concerts!pieces_concert_id_fkey!inner(ensemble_id, archived_at, ensembles!concerts_ensemble_id_fkey!inner(archived_at))').in('id', itemIds).eq('concert_id', parentId);
    const { data, error } = await query;
    if (error) throw error;
    if ((data ?? []).length !== itemIds.length) { res.status(403).json({ error: 'Items must be active and accessible' }); return; }
    const deleteQuery = supabase.from('user_display_orders').delete().eq('user_id', req.user!.id).eq('item_type', itemType);
    if (parentId === null) deleteQuery.is('parent_id', null); else deleteQuery.eq('parent_id', parentId);
    const { error: deleteError } = await deleteQuery; if (deleteError) throw deleteError;
    if (itemIds.length) { const { error: insertError } = await supabase.from('user_display_orders').insert(itemIds.map((itemId, position) => ({ user_id: req.user!.id, item_type: itemType, parent_id: parentId, item_id: itemId, position }))); if (insertError) throw insertError; }
    res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/ensembles/archive", async (req, res) => {
  try {
    if (req.user!.role !== "director") { res.status(403).json({ error: "Director access required" }); return; }
    const supabase = requestSupabase(req);
    const { data, error } = await supabase.from("ensembles").select("id, name, description, cover_color, archived_at, created_at").not("archived_at", "is", null).order("archived_at", { ascending: false });
    if (error) throw error;
    res.json(await Promise.all((data ?? []).map(async (ensemble) => ({ ...await countsForEnsemble(ensemble.id, req), id: ensemble.id, name: ensemble.name, description: ensemble.description, coverColor: ensemble.cover_color, archivedAt: ensemble.archived_at, createdAt: ensemble.created_at }))));
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/ensembles/join", async (req, res) => {
  if (req.user!.role !== "musician") {
    res.status(403).json({ error: "Only musician accounts can join with a code" });
    return;
  }
  const parsed = JoinEnsembleBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid join code" }); return; }

  try {
    const { data, error } = await requestSupabase(req).rpc("join_ensemble_by_code", {
      code_input: parsed.data.code,
      grade_input: parsed.data.grade,
      main_instrument_input: parsed.data.mainInstrument,
    });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : null;
    const joinStatus = result?.join_status ?? result?.status;
    const joinedEnsembleId = result?.joined_ensemble_id ?? result?.ensemble_id;
    const joinedEnsembleName = result?.joined_ensemble_name ?? result?.ensemble_name;
    if (!result || joinStatus === "invalid_code") {
      res.status(400).json({ error: "That join code is invalid, expired, or has been revoked." });
      return;
    }
    if (joinStatus === "already_member") {
      res.status(409).json({ error: "You have already joined this ensemble." });
      return;
    }
    if (joinStatus === "not_allowed") {
      res.status(403).json({ error: "Ensemble directors cannot use their own join code." });
      return;
    }
    if (joinStatus === "invalid_roster_details") {
      res.status(400).json({ error: "Choose a grade and an instrument from this ensemble's catalog." });
      return;
    }
    if (joinStatus === "claim_unavailable") {
      res.status(409).json({ error: "A roster record with your name is already being reviewed. Ask your director for help." });
      return;
    }
    if (joinStatus !== "claim_pending" || !joinedEnsembleId || !joinedEnsembleName) {
      console.error("[join ensemble] unexpected RPC result", {
        joinStatus,
        hasEnsembleId: Boolean(joinedEnsembleId),
        hasEnsembleName: Boolean(joinedEnsembleName),
        userId: req.user!.id,
      });
      res.status(500).json({ error: "Unable to join the ensemble. The server logged the underlying join result." });
      return;
    }
    res.status(201).json({ ensembleId: joinedEnsembleId, ensembleName: joinedEnsembleName, status: "pending_confirmation" });
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/ensembles/join/preview", async (req, res) => {
  if (req.user!.role !== "musician") { res.status(403).json({ error: "Only musician accounts can join with a code" }); return; }
  const parsed = PreviewEnsembleJoinBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid join code" }); return; }
  try {
    const { data, error } = await requestSupabase(req).rpc("get_join_ensemble_catalog_by_code", { code_input: parsed.data.code });
    if (error) throw error;
    const rows = (data ?? []) as { join_status: string; ensemble_id: string | null; ensemble_name: string | null; instrument_id: string | null; instrument_name: string | null; is_default: boolean | null }[];
    const first = rows[0];
    if (!first || first.join_status === "invalid_code") { res.status(400).json({ error: "That join code is invalid, expired, or has been revoked." }); return; }
    if (first.join_status === "not_allowed") { res.status(403).json({ error: "Only musician accounts can join with a code" }); return; }
    if (first.join_status !== "valid" || !first.ensemble_id || !first.ensemble_name) { res.status(500).json({ error: "Unable to load this ensemble's catalog." }); return; }
    res.json({ ensembleId: first.ensemble_id, ensembleName: first.ensemble_name, instruments: rows.filter((row) => row.instrument_id).map((row) => ({ id: row.instrument_id, name: row.instrument_name, isDefault: row.is_default })) });
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/ensembles/:ensembleId/join-code", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const { data, error } = await requestSupabase(req)
      .from("ensembles")
      .select("join_code, join_code_expires_at")
      .eq("id", req.params.ensembleId)
      .single();
    if (error) throw error;
    res.json({ code: data.join_code, expiresAt: data.join_code_expires_at });
  } catch (error) { sendDatabaseError(res, error); }
});

router.put("/ensembles/:ensembleId/join-code", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const expiresAt = new Date(Date.now() + JOIN_CODE_TTL_MS).toISOString();
    let data: { join_code: string | null; join_code_expires_at: string | null } | null = null;
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const result = await requestSupabase(req)
        .from("ensembles")
        .update({ join_code: createJoinCode(), join_code_expires_at: expiresAt })
        .eq("id", req.params.ensembleId)
        .select("join_code, join_code_expires_at")
        .single();
      if (!result.error) { data = result.data; break; }
      lastError = result.error;
      if (result.error.code !== "23505") break;
    }
    if (!data) throw lastError;
    res.json({ code: data.join_code, expiresAt: data.join_code_expires_at });
  } catch (error) { sendDatabaseError(res, error); }
});

router.delete("/ensembles/:ensembleId/join-code", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const { error } = await requestSupabase(req)
      .from("ensembles")
      .update({ join_code: null, join_code_expires_at: null })
      .eq("id", req.params.ensembleId);
    if (error) throw error;
    res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/ensembles/:ensembleId", async (req, res) => {
  try {
    if (!await requireMember(req, res, req.params.ensembleId)) return;
    const supabase = requestSupabase(req);
    const [{ data: ensemble, error: ensembleError }, { data: concerts, error: concertsError }, { data: archivedConcerts, error: archivedError }, { data: orders, error: orderError }] = await Promise.all([
      supabase.from("ensembles").select("id, name, description, cover_color, archived_at, created_at").eq("id", req.params.ensembleId).single(),
      supabase.from("concerts").select("id, ensemble_id, title, date, venue, description, archived_at, created_at").eq("ensemble_id", req.params.ensembleId).is("archived_at", null).order("date"),
      supabase.from("concerts").select("id, ensemble_id, title, date, venue, description, archived_at, created_at").eq("ensemble_id", req.params.ensembleId).not("archived_at", "is", null).order("archived_at", { ascending: false }),
      supabase.from("user_display_orders").select("item_id, position").eq("user_id", req.user!.id).eq("item_type", "concert").eq("parent_id", req.params.ensembleId),
    ]);
    if (ensembleError || concertsError || archivedError || orderError) throw ensembleError ?? concertsError ?? archivedError ?? orderError;
    const positions = new Map((orders ?? []).map((order) => [order.item_id, order.position]));
    const orderedConcerts = [...(concerts ?? [])].sort((left, right) => (positions.get(left.id) ?? Number.MAX_SAFE_INTEGER) - (positions.get(right.id) ?? Number.MAX_SAFE_INTEGER) || new Date(left.date ?? left.created_at).getTime() - new Date(right.date ?? right.created_at).getTime());
    const formatConcerts = async (items: typeof concerts) => Promise.all((items ?? []).map(async (concert) => {
      const { count, error } = await supabase.from("pieces").select("id", { count: "exact", head: true }).eq("concert_id", concert.id);
      if (error) throw error;
      return { id: concert.id, ensembleId: concert.ensemble_id, title: concert.title, date: concert.date, venue: concert.venue, description: concert.description, archivedAt: concert.archived_at, pieceCount: count ?? 0, createdAt: concert.created_at };
    }));
    const concertDetails = await formatConcerts(orderedConcerts);
    const archivedConcertDetails = await formatConcerts(archivedConcerts);
    const counts = await countsForEnsemble(ensemble.id, req);
    res.json({ id: ensemble.id, name: ensemble.name, description: ensemble.description, coverColor: ensemble.cover_color, archivedAt: ensemble.archived_at, createdAt: ensemble.created_at, ...counts, concerts: concertDetails, archivedConcerts: archivedConcertDetails });
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/ensembles/:ensembleId/archived-concerts", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const supabase = requestSupabase(req);
    const { data, error } = await supabase.from("concerts").select("id, ensemble_id, title, date, venue, description, archived_at, created_at").eq("ensemble_id", req.params.ensembleId).not("archived_at", "is", null).order("archived_at", { ascending: false });
    if (error) throw error;
    res.json(await Promise.all((data ?? []).map(async (concert) => { const { count, error: countError } = await supabase.from("pieces").select("id", { count: "exact", head: true }).eq("concert_id", concert.id); if (countError) throw countError; return { id: concert.id, ensembleId: concert.ensemble_id, title: concert.title, date: concert.date, venue: concert.venue, description: concert.description, archivedAt: concert.archived_at, pieceCount: count ?? 0, createdAt: concert.created_at }; })));
  } catch (error) { sendDatabaseError(res, error); }
});

router.put("/ensembles/:ensembleId", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const { name, description, coverColor } = req.body ?? {};
    if (typeof name !== "string" || !name.trim()) { res.status(400).json({ error: "A name is required" }); return; }
    const { data, error } = await requestSupabase(req).from("ensembles").update({ name: name.trim(), description: typeof description === "string" ? description : "", cover_color: typeof coverColor === "string" && coverColor ? coverColor : null }).eq("id", req.params.ensembleId).select("id, name, description, cover_color, archived_at, created_at").single();
    if (error) throw error;
    const counts = await countsForEnsemble(data.id, req);
    res.json({ id: data.id, name: data.name, description: data.description, coverColor: data.cover_color, archivedAt: data.archived_at, createdAt: data.created_at, ...counts });
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/ensembles/:ensembleId/archive", async (req, res) => {
  try { if (!await requireDirector(req, res, req.params.ensembleId)) return; const { error } = await requestSupabase(req).from("ensembles").update({ archived_at: new Date().toISOString() }).eq("id", req.params.ensembleId); if (error) throw error; res.status(204).end(); } catch (error) { sendDatabaseError(res, error); }
});
router.post("/ensembles/:ensembleId/restore", async (req, res) => {
  try { if (!await requireDirector(req, res, req.params.ensembleId)) return; const { error } = await requestSupabase(req).from("ensembles").update({ archived_at: null }).eq("id", req.params.ensembleId); if (error) throw error; res.status(204).end(); } catch (error) { sendDatabaseError(res, error); }
});
router.delete("/ensembles/:ensembleId", async (req, res) => {
  try { if (!await requireDirector(req, res, req.params.ensembleId)) return; const { error } = await requestSupabase(req).from("ensembles").delete().eq("id", req.params.ensembleId); if (error) throw error; res.status(204).end(); } catch (error) { sendDatabaseError(res, error); }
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
    const viewerMembership = await getMembership(req, req.params.ensembleId);
    const canManageRoster = viewerMembership?.role === "director";
    const { data, error } = await requestSupabase(req).from("ensemble_memberships").select("id, user_id, role, grade, main_instrument, leadership_title, created_at, profiles!ensemble_memberships_user_id_fkey(name, email, avatar_url)").eq("ensemble_id", req.params.ensembleId).order("created_at");
    if (error) throw error;
    res.json((data ?? []).map((member) => {
      const profile = member.profiles as unknown as { name: string; email: string; avatar_url: string | null } | null;
      return {
        id: member.id,
        userId: member.user_id,
        name: profile?.name ?? "Ensemble member",
        role: member.role,
        ...(canManageRoster ? { grade: member.grade } : {}),
        mainInstrument: member.main_instrument,
        leadershipTitle: member.leadership_title,
        avatarUrl: profile?.avatar_url ?? null,
        joinedAt: member.created_at,
      };
    }));
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/ensembles/:ensembleId/roster-import", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const parsed = ImportEnsembleRosterBody.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Provide 1–1000 reviewed roster records." }); return; }
    const supabase = requestSupabase(req);
    const catalogResult = await supabase.from("ensemble_instruments").select("name").eq("ensemble_id", req.params.ensembleId);
    if (catalogResult.error) throw catalogResult.error;
    const catalog = new Map((catalogResult.data ?? []).map((item) => [item.name.trim().toLocaleLowerCase(), item.name]));
    const normalizedName = (name: string) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
    const seen = new Set<string>();
    const rows = parsed.data.records.map((record) => {
      const studentName = record.studentName.trim().replace(/\s+/g, " ");
      const grade = record.grade.trim();
      const mainInstrument = catalog.get(record.mainInstrument.trim().toLocaleLowerCase());
      const key = normalizedName(studentName);
      if (!studentName || !grade) throw new Error("Each roster record needs a student name and grade");
      if (!mainInstrument) throw new Error(`Unknown instrument: ${record.mainInstrument}`);
      if (seen.has(key)) throw new Error(`Duplicate student name: ${studentName}`);
      seen.add(key);
      return { ensemble_id: req.params.ensembleId, student_name: studentName, normalized_name: key, grade, main_instrument: mainInstrument, source: "imported" };
    });
    const { data: existing, error: existingError } = await supabase.from("ensemble_roster_records")
      .select("student_name, normalized_name").eq("ensemble_id", req.params.ensembleId).in("normalized_name", [...seen]);
    if (existingError) throw existingError;
    if (existing?.length) { res.status(409).json({ error: `Roster records already exist for: ${existing.map((record) => record.student_name).join(", ")}` }); return; }
    const { error } = await supabase.from("ensemble_roster_records").insert(rows);
    if (error) throw error;
    res.status(201).json({ importedCount: rows.length });
  } catch (error) {
    if (error instanceof Error && (error.message.startsWith("Unknown instrument:") || error.message.startsWith("Duplicate student name:") || error.message.startsWith("Each roster record"))) { res.status(400).json({ error: error.message }); return; }
    sendDatabaseError(res, error);
  }
});

router.get("/ensembles/:ensembleId/roster-records", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const supabase = requestSupabase(req);
    const { data, error } = await supabase.from("ensemble_roster_records")
      .select("id, student_name, grade, main_instrument, source, claim_status, claimed_user_id, created_at, profiles!ensemble_roster_records_claimed_user_id_fkey(name)")
      .eq("ensemble_id", req.params.ensembleId).order("created_at");
    if (error) throw error;
    const { data: members, error: membersError } = await supabase.from("ensemble_memberships")
      .select("id, user_id, profiles!ensemble_memberships_user_id_fkey(name)").eq("ensemble_id", req.params.ensembleId);
    if (membersError) throw membersError;
    const membersByUserId = new Map((members ?? []).map((member) => [member.user_id, {
      id: member.id, name: (member.profiles as unknown as { name: string } | null)?.name ?? "Ensemble member",
    }]));
    res.json((data ?? []).map((record) => ({
      id: record.id, studentName: record.student_name, grade: record.grade, mainInstrument: record.main_instrument,
      source: record.source, claimStatus: record.claim_status,
      claimantName: (record.profiles as unknown as { name: string } | null)?.name ?? null, createdAt: record.created_at,
      memberId: record.claimed_user_id ? membersByUserId.get(record.claimed_user_id)?.id ?? null : null,
      memberName: record.claimed_user_id ? membersByUserId.get(record.claimed_user_id)?.name ?? null : null,
    })));
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/ensemble-requests/mine", async (req, res) => {
  try {
    if (req.user!.role !== "musician") { res.status(403).json({ error: "Only musician accounts can view pending requests" }); return; }
    const { data, error } = await requestSupabase(req).rpc("list_my_ensemble_requests");
    if (error) throw error;
    res.json(((data ?? []) as { id: string; ensemble_id: string; ensemble_name: string; grade: string; main_instrument: string; source: "imported" | "unlisted"; claim_status: "pending" | "rejected"; created_at: string }[]).map((request) => ({
      id: request.id, ensembleId: request.ensemble_id, ensembleName: request.ensemble_name,
      grade: request.grade, mainInstrument: request.main_instrument, source: request.source,
      status: request.claim_status, createdAt: request.created_at,
    })));
  } catch (error) { sendDatabaseError(res, error); }
});

router.patch("/ensembles/:ensembleId/roster-records/:recordId/claim", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const parsed = ReviewEnsembleRosterClaimBody.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Provide an approval decision." }); return; }
    const { data, error } = await requestSupabase(req).rpc("review_ensemble_roster_claim", { record_id_input: req.params.recordId, approve_input: parsed.data.approve });
    if (error) throw error;
    if (data !== "approved" && data !== "rejected") { res.status(409).json({ error: "That roster claim is no longer pending." }); return; }
    res.json({ status: data });
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/ensembles/:ensembleId/roster-records/approve-all", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const { data, error } = await requestSupabase(req).rpc("approve_pending_ensemble_roster_claims", { target_ensemble_id: req.params.ensembleId });
    if (error) throw error;
    const results = (data ?? []) as { record_id: string; status: string }[];
    const approvedCount = results.filter((result) => result.status === "approved").length;
    const skipped = results.filter((result) => result.status !== "approved").map((result) => ({ recordId: result.record_id, reason: result.status }));
    res.json({ approvedCount, skipped });
  } catch (error) { sendDatabaseError(res, error); }
});

router.patch("/ensembles/:ensembleId/my-membership", async (req, res) => {
  try {
    if (!await requireMember(req, res, req.params.ensembleId)) return;
    const parsed = UpdateMyEnsembleMembershipBody.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Choose a main instrument" }); return; }
    const mainInstrument = parsed.data.mainInstrument.trim();
    const supabase = requestSupabase(req);
    const { data: updated, error: updateError } = await supabase.rpc("update_my_ensemble_main_instrument", { target_ensemble_id: req.params.ensembleId, main_instrument_input: mainInstrument });
    if (updateError) throw updateError;
    if (!updated) { res.status(400).json({ error: "Choose an instrument from this ensemble's catalog." }); return; }
    const { data, error } = await supabase.from("ensemble_memberships")
      .select("id, user_id, role, main_instrument, leadership_title, created_at, profiles!ensemble_memberships_user_id_fkey(name, avatar_url)")
      .eq("ensemble_id", req.params.ensembleId).eq("user_id", req.user!.id).single();
    if (error) throw error;
    const profile = data.profiles as unknown as { name: string; avatar_url: string | null } | null;
    res.json({ id: data.id, userId: data.user_id, name: profile?.name ?? "Ensemble member", role: data.role, mainInstrument: data.main_instrument, leadershipTitle: data.leadership_title, avatarUrl: profile?.avatar_url ?? null, joinedAt: data.created_at });
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/ensembles/:ensembleId/instruments", async (req, res) => {
  try {
    if (!await requireMember(req, res, req.params.ensembleId)) return;
    const { data, error } = await requestSupabase(req)
      .from("ensemble_instruments")
      .select("id, name, is_default")
      .eq("ensemble_id", req.params.ensembleId)
      .order("name");
    if (error) throw error;
    res.json((data ?? []).map((instrument) => ({ id: instrument.id, name: instrument.name, isDefault: instrument.is_default })));
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/ensembles/:ensembleId/instruments", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const parsed = CreateEnsembleInstrumentBody.safeParse(req.body);
    const name = parsed.success ? parsed.data.name.trim() : "";
    if (!name) { res.status(400).json({ error: "Enter an instrument name" }); return; }
    const { data, error } = await requestSupabase(req)
      .from("ensemble_instruments")
      .insert({ ensemble_id: req.params.ensembleId, name, is_default: false })
      .select("id, name, is_default")
      .single();
    if (error?.code === "23505") { res.status(409).json({ error: "That instrument is already in this ensemble's catalog." }); return; }
    if (error) throw error;
    res.status(201).json({ id: data.id, name: data.name, isDefault: data.is_default });
  } catch (error) { sendDatabaseError(res, error); }
});

router.patch("/ensembles/:ensembleId/instruments/:instrumentId", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const parsed = CreateEnsembleInstrumentBody.safeParse(req.body);
    const name = parsed.success ? parsed.data.name.trim() : "";
    if (!name) { res.status(400).json({ error: "Enter an instrument name" }); return; }
    const supabase = requestSupabase(req);
    const { data: instrument, error: instrumentError } = await supabase.from("ensemble_instruments")
      .select("id, is_default").eq("id", req.params.instrumentId).eq("ensemble_id", req.params.ensembleId).maybeSingle();
    if (instrumentError) throw instrumentError;
    if (!instrument) { res.status(404).json({ error: "Instrument not found" }); return; }
    if (instrument.is_default) { res.status(403).json({ error: "Built-in instruments cannot be renamed." }); return; }
    const { data, error } = await supabase.from("ensemble_instruments")
      .update({ name }).eq("id", instrument.id).eq("ensemble_id", req.params.ensembleId)
      .select("id, name, is_default").single();
    if (error?.code === "23505") { res.status(409).json({ error: "That instrument is already in this ensemble's catalog." }); return; }
    if (error) throw error;
    res.json({ id: data.id, name: data.name, isDefault: data.is_default });
  } catch (error) { sendDatabaseError(res, error); }
});

router.delete("/ensembles/:ensembleId/instruments/:instrumentId", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const supabase = requestSupabase(req);
    const { data: instrument, error: instrumentError } = await supabase.from("ensemble_instruments")
      .select("id, name, is_default").eq("id", req.params.instrumentId).eq("ensemble_id", req.params.ensembleId).maybeSingle();
    if (instrumentError) throw instrumentError;
    if (!instrument) { res.status(404).json({ error: "Instrument not found" }); return; }
    if (instrument.is_default) { res.status(403).json({ error: "Built-in instruments cannot be deleted." }); return; }
    const { count, error: useError } = await supabase.from("ensemble_memberships")
      .select("id", { count: "exact", head: true }).eq("ensemble_id", req.params.ensembleId).eq("main_instrument", instrument.name);
    if (useError) throw useError;
    if ((count ?? 0) > 0) { res.status(409).json({ error: `This instrument is assigned to ${count} musician${count === 1 ? "" : "s"}. Reassign affected musicians before deleting it.` }); return; }
    const { count: rosterCount, error: rosterUseError } = await supabase.from("ensemble_roster_records")
      .select("id", { count: "exact", head: true }).eq("ensemble_id", req.params.ensembleId).eq("main_instrument", instrument.name);
    if (rosterUseError) throw rosterUseError;
    if ((rosterCount ?? 0) > 0) { res.status(409).json({ error: `This instrument is used by ${rosterCount} imported roster record${rosterCount === 1 ? "" : "s"}. Update or remove those records before deleting it.` }); return; }
    const { error } = await supabase.from("ensemble_instruments").delete().eq("id", instrument.id).eq("ensemble_id", req.params.ensembleId);
    if (error?.code === "23503") { res.status(409).json({ error: "This instrument is in use. Reassign affected musicians before deleting it." }); return; }
    if (error) throw error;
    res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

router.patch("/ensembles/:ensembleId/members/:memberId", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const memberId = req.params.memberId;
    const parsed = UpdateEnsembleMemberBody.safeParse(req.body);
    if (!memberId || !parsed.success || Object.keys(parsed.data).length === 0) { res.status(400).json({ error: "Provide a roster member and at least one change" }); return; }
    const supabase = requestSupabase(req);
    const { data: existing, error: existingError } = await supabase
      .from("ensemble_memberships")
      .select("id, user_id, role, grade, main_instrument")
      .eq("id", memberId).eq("ensemble_id", req.params.ensembleId).maybeSingle();
    if (existingError) throw existingError;
    if (!existing) { res.status(404).json({ error: "Roster member not found" }); return; }
    const update: Record<string, string | null> = {};
    if (Object.hasOwn(parsed.data, "grade")) update.grade = parsed.data.grade?.trim() || null;
    if (Object.hasOwn(parsed.data, "mainInstrument")) {
      const name = parsed.data.mainInstrument?.trim() || null;
      if (name && !(await supabase.from("ensemble_instruments").select("id").eq("ensemble_id", req.params.ensembleId).eq("name", name).maybeSingle()).data) {
        res.status(400).json({ error: "Choose an instrument from this ensemble's catalog." }); return;
      }
      update.main_instrument = name;
    }
    if (Object.hasOwn(parsed.data, "leadershipTitle")) update.leadership_title = parsed.data.leadershipTitle ?? null;
    const grade = Object.hasOwn(update, "grade") ? update.grade : existing.grade;
    const instrument = Object.hasOwn(update, "main_instrument") ? update.main_instrument : existing.main_instrument;
    if (existing.role === "musician" && (!grade || !instrument)) { res.status(400).json({ error: "Musicians must have a grade and main instrument." }); return; }
    const { data, error } = await supabase.from("ensemble_memberships")
      .update(update).eq("id", memberId).eq("ensemble_id", req.params.ensembleId)
      .select("id, user_id, role, grade, main_instrument, leadership_title, created_at, profiles!ensemble_memberships_user_id_fkey(name, email, avatar_url)").single();
    if (error) throw error;
    const profile = data.profiles as unknown as { name: string; email: string; avatar_url: string | null } | null;
    res.json({ id: data.id, userId: data.user_id, name: profile?.name ?? "Ensemble member", role: data.role, grade: data.grade, mainInstrument: data.main_instrument, leadershipTitle: data.leadership_title, avatarUrl: profile?.avatar_url ?? null, joinedAt: data.created_at });
  } catch (error) { sendDatabaseError(res, error); }
});

router.delete("/ensembles/:ensembleId/members/:memberId", async (req, res) => {
  try {
    if (!await requireDirector(req, res, req.params.ensembleId)) return;
    const memberId = req.params.memberId;
    if (!memberId) { res.status(400).json({ error: "Provide a roster member" }); return; }
    const supabase = requestSupabase(req);
    const { data: member, error: memberError } = await supabase.from("ensemble_memberships")
      .select("id, role").eq("id", memberId).eq("ensemble_id", req.params.ensembleId).maybeSingle();
    if (memberError) throw memberError;
    if (!member) { res.status(404).json({ error: "Roster member not found" }); return; }
    if (member.role !== "musician") { res.status(400).json({ error: "Only musician memberships can be removed here." }); return; }
    const { error } = await supabase.from("ensemble_memberships").delete().eq("id", memberId).eq("ensemble_id", req.params.ensembleId);
    if (error) throw error;
    res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

export default router;
