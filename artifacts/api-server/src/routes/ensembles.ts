import { Router } from "express";
import { randomBytes } from "node:crypto";
import { CreateEnsembleBody, JoinEnsembleBody } from "@workspace/api-zod";
import { requireDirector, requireMember, requestSupabase, sendDatabaseError } from "../lib/library.js";

const router = Router();
const JOIN_CODE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function createJoinCode() {
  return randomBytes(5).toString("hex").toUpperCase();
}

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
    if (joinStatus !== "joined" || !joinedEnsembleId || !joinedEnsembleName) {
      console.error("[join ensemble] unexpected RPC result", {
        joinStatus,
        hasEnsembleId: Boolean(joinedEnsembleId),
        hasEnsembleName: Boolean(joinedEnsembleName),
        userId: req.user!.id,
      });
      res.status(500).json({ error: "Unable to join the ensemble. The server logged the underlying join result." });
      return;
    }
    res.status(201).json({ ensembleId: joinedEnsembleId, ensembleName: joinedEnsembleName });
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
      const profile = member.profiles as unknown as { name: string; email: string; avatar_url: string | null } | null;
      return {
        id: member.id,
        userId: member.user_id,
        name: profile?.name ?? "Ensemble member",
        email: profile?.email ?? "",
        role: member.role,
        instrument: member.instrument,
        avatarUrl: profile?.avatar_url ?? null,
        joinedAt: member.created_at,
      };
    }));
  } catch (error) { sendDatabaseError(res, error); }
});

export default router;
