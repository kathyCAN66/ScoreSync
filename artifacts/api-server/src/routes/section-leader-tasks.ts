import { Router } from "express";
import { randomUUID } from "node:crypto";
import { getMembership, requireDirector, requestSupabase, sendDatabaseError } from "../lib/library.js";
import { partsForInstrument } from "../lib/official-parts.js";

const router = Router();

function taskResponse(task: any) {
  const concert = task.concerts as any;
  const piece = task.pieces as any;
  const leader = task.ensemble_memberships as any;
  return {
    id: task.id, concertId: task.concert_id, pieceId: task.piece_id, instrument: task.instrument,
    leaderMembershipId: task.leader_membership_id, leaderName: leader?.profiles?.name ?? "Section leader",
    concertTitle: concert?.title ?? "Concert", pieceTitle: piece?.title ?? "Piece", dueAt: task.due_at,
    status: task.status, completedAt: task.completed_at, leaderSeenAt: task.leader_seen_at, createdAt: task.created_at,
  };
}

async function getPieceContext(req: Parameters<typeof requestSupabase>[0], pieceId: string) {
  const { data, error } = await requestSupabase(req).from("pieces")
    .select("id, concert_id, title, concerts!pieces_concert_id_fkey(id, ensemble_id, title, archived_at)").eq("id", pieceId).maybeSingle();
  if (error) throw error;
  const concert = data?.concerts as any;
  return data && concert ? { piece: data, concert } : null;
}

router.get("/section-leader/tasks", async (req, res) => {
  try {
    const { data, error } = await requestSupabase(req).from("section_leader_assignment_tasks")
      .select("id, concert_id, piece_id, instrument, leader_membership_id, due_at, status, completed_at, leader_seen_at, created_at, concerts!section_leader_assignment_tasks_concert_id_fkey(title), pieces!section_leader_assignment_tasks_piece_id_fkey(title), ensemble_memberships!section_leader_assignment_tasks_leader_membership_id_fkey(profiles!ensemble_memberships_user_id_fkey(name))")
      .order("due_at", { ascending: true, nullsFirst: false });
    if (error) throw error;
    const { data: myMemberships, error: membershipsError } = await requestSupabase(req).from("ensemble_memberships").select("id").eq("user_id", req.user!.id);
    if (membershipsError) throw membershipsError;
    const myMembershipIds = new Set((myMemberships ?? []).map((membership) => membership.id));
    const unreadCount = (data ?? []).filter((task) => myMembershipIds.has(task.leader_membership_id) && task.leader_seen_at === null && (task.status === "pending" || task.status === "in_progress")).length;
    res.json({ tasks: (data ?? []).map(taskResponse), unreadCount });
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/pieces/:pieceId/section-leader-tasks", async (req, res) => {
  try {
    const context = await getPieceContext(req, req.params.pieceId);
    if (!context) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireDirector(req, res, context.concert.ensemble_id)) return;
    const { data, error } = await requestSupabase(req).from("section_leader_assignment_tasks")
      .select("id, concert_id, piece_id, instrument, leader_membership_id, due_at, status, completed_at, leader_seen_at, created_at, concerts!section_leader_assignment_tasks_concert_id_fkey(title), pieces!section_leader_assignment_tasks_piece_id_fkey(title), ensemble_memberships!section_leader_assignment_tasks_leader_membership_id_fkey(profiles!ensemble_memberships_user_id_fkey(name))")
      .eq("piece_id", context.piece.id).order("created_at", { ascending: false });
    if (error) throw error;
    res.json({ tasks: (data ?? []).map(taskResponse) });
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/pieces/:pieceId/section-leader-tasks", async (req, res) => {
  const { leaderMembershipId, instrument, dueAt } = req.body ?? {};
  if (typeof leaderMembershipId !== "string" || typeof instrument !== "string" || !instrument.trim() || instrument.trim().length > 120 || (dueAt !== undefined && dueAt !== null && Number.isNaN(Date.parse(dueAt)))) {
    res.status(400).json({ error: "leaderMembershipId, instrument, and an optional valid dueAt are required" }); return;
  }
  try {
    const context = await getPieceContext(req, req.params.pieceId);
    if (!context) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireDirector(req, res, context.concert.ensemble_id)) return;
    if (context.concert.archived_at) { res.status(403).json({ error: "Archived concerts are read-only" }); return; }
    const supabase = requestSupabase(req);
    // Keep the INSERT's RLS evaluation separate from response representation.
    // Chaining .select() makes PostgREST apply task SELECT/RLS (and embedded
    // relation SELECT policies) to INSERT ... RETURNING, which can surface as
    // a misleading insert-policy failure even after INSERT WITH CHECK passed.
    const taskId = randomUUID();
    const { error } = await supabase.from("section_leader_assignment_tasks").insert({
      id: taskId, concert_id: context.piece.concert_id, piece_id: context.piece.id, instrument: instrument.trim(),
      leader_membership_id: leaderMembershipId, delegated_by: req.user!.id, due_at: dueAt ?? null,
    });
    if (error) throw error;
    res.status(201).json({
      id: taskId, concertId: context.piece.concert_id, pieceId: context.piece.id, instrument: instrument.trim(),
      leaderMembershipId, leaderName: "Section leader", concertTitle: context.concert.title,
      pieceTitle: context.piece.title, dueAt: dueAt ?? null, status: "pending", completedAt: null, leaderSeenAt: null,
      createdAt: new Date().toISOString(),
    });
  } catch (error) { sendDatabaseError(res, error); }
});

router.put("/section-leader/tasks/:taskId", async (req, res) => {
  const { leaderMembershipId, dueAt, status } = req.body ?? {};
  if ((leaderMembershipId !== undefined && typeof leaderMembershipId !== "string") || (dueAt !== undefined && dueAt !== null && Number.isNaN(Date.parse(dueAt))) || (status !== undefined && !["pending", "in_progress", "completed", "revoked"].includes(status))) { res.status(400).json({ error: "Invalid task update" }); return; }
  try {
    const supabase = requestSupabase(req);
    const { data: task, error: taskError } = await supabase.from("section_leader_assignment_tasks").select("id, concert_id").eq("id", req.params.taskId).maybeSingle();
    if (taskError) throw taskError;
    if (!task) { res.status(404).json({ error: "Task not found" }); return; }
    const { data: concert, error: concertError } = await supabase.from("concerts").select("ensemble_id, archived_at").eq("id", task.concert_id).single();
    if (concertError) throw concertError;
    if (!await requireDirector(req, res, concert.ensemble_id)) return;
    if (concert.archived_at) { res.status(403).json({ error: "Archived concerts are read-only" }); return; }
    const update: any = { updated_at: new Date().toISOString() };
    if (leaderMembershipId !== undefined) { update.leader_membership_id = leaderMembershipId; update.leader_seen_at = null; }
    if (dueAt !== undefined) update.due_at = dueAt;
    if (status !== undefined) { update.status = status; update.completed_at = status === "completed" ? new Date().toISOString() : null; }
    const { data, error } = await supabase.from("section_leader_assignment_tasks").update(update).eq("id", task.id).select("id, concert_id, piece_id, instrument, leader_membership_id, due_at, status, completed_at, leader_seen_at, created_at, concerts!section_leader_assignment_tasks_concert_id_fkey(title), pieces!section_leader_assignment_tasks_piece_id_fkey(title), ensemble_memberships!section_leader_assignment_tasks_leader_membership_id_fkey(profiles!ensemble_memberships_user_id_fkey(name))").single();
    if (error) throw error;
    res.json(taskResponse(data));
  } catch (error) { sendDatabaseError(res, error); }
});

router.get("/section-leader/tasks/:taskId", async (req, res) => {
  try {
    // This response contains short-lived private Storage URLs. Never allow a
    // browser or intermediary to replay an expired URL.
    res.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
    res.set("Pragma", "no-cache");
    res.set("Expires", "0");
    const supabase = requestSupabase(req);
    const { error: seenError } = await supabase.rpc("mark_section_leader_task_seen", { target_task_id: req.params.taskId });
    if (seenError) throw seenError;
    const { data: task, error } = await supabase.from("section_leader_assignment_tasks").select("id, concert_id, piece_id, instrument, leader_membership_id, due_at, status, completed_at, leader_seen_at, created_at, concerts!section_leader_assignment_tasks_concert_id_fkey(title, ensemble_id), pieces!section_leader_assignment_tasks_piece_id_fkey(title), ensemble_memberships!section_leader_assignment_tasks_leader_membership_id_fkey(profiles!ensemble_memberships_user_id_fkey(name))").eq("id", req.params.taskId).maybeSingle();
    if (error) throw error; if (!task) { res.status(404).json({ error: "Task not found" }); return; }
    const membership = await getMembership(req, (task.concerts as any).ensemble_id);
    // RLS has already limited leaders to their own task; directors retain full access.
    if (!membership) { res.status(404).json({ error: "Task not found" }); return; }
    const [{ data: parts, error: partsError }, { data: participants, error: participantsError }, { data: assignments, error: assignmentsError }] = await Promise.all([
      supabase.from("official_piece_parts").select("id, piece_id, instrument, subtype_label, part_label, original_filename, storage_path, uploaded_at, version_number, page_count").eq("piece_id", task.piece_id).order("instrument").order("part_label"),
      supabase.from("concert_participants").select("membership_id, ensemble_memberships!concert_participants_membership_id_fkey(main_instrument, role, profiles!ensemble_memberships_user_id_fkey(name))").eq("concert_id", task.concert_id),
      supabase.from("official_part_assignments").select("membership_id, official_part_id").eq("piece_id", task.piece_id),
    ]);
    if (partsError || participantsError || assignmentsError) throw partsError ?? participantsError ?? assignmentsError;
    const assignmentByMember = new Map((assignments ?? []).map((a: any) => [a.membership_id, a.official_part_id]));
    // RLS has already restricted this query to the leader's section. Normalize
    // only the section comparison; retain every distinct part row and ID.
    const sectionParts = partsForInstrument(parts ?? [], task.instrument);
    const resultParts = await Promise.all(sectionParts.map(async (p: any) => {
      const { data: signed, error: signedError } = await supabase.storage.from("piece-pdfs").createSignedUrl(p.storage_path, 300);
      if (signedError) throw signedError;
      return { id: p.id, pieceId: p.piece_id, instrument: p.instrument, subtypeLabel: p.subtype_label, partLabel: p.part_label, originalFilename: p.original_filename, uploadedAt: p.uploaded_at, versionNumber: p.version_number, pageCount: p.page_count, signedUrl: signed.signedUrl };
    }));
    res.json({ task: taskResponse(task), parts: resultParts, roster: (participants ?? []).filter((p: any) => p.ensemble_memberships?.role === "musician" && p.ensemble_memberships?.main_instrument?.trim().toLowerCase() === task.instrument.trim().toLowerCase()).map((p: any) => ({ membershipId: p.membership_id, musicianName: p.ensemble_memberships.profiles?.name ?? "Musician", ensembleInstrument: p.ensemble_memberships.main_instrument, assignedOfficialPartId: assignmentByMember.get(p.membership_id) ?? null })) });
  } catch (error) { sendDatabaseError(res, error); }
});

router.put("/section-leader/tasks/:taskId/assignments", async (req, res) => {
  const { membershipId, officialPartId } = req.body ?? {};
  if (typeof membershipId !== "string" || (officialPartId !== null && typeof officialPartId !== "string")) { res.status(400).json({ error: "membershipId and officialPartId (or null) are required" }); return; }
  try {
    const { error } = await requestSupabase(req).rpc("assign_delegated_official_part", { target_task_id: req.params.taskId, target_membership_id: membershipId, target_part_id: officialPartId });
    if (error) throw error; res.status(204).end();
  } catch (error) { sendDatabaseError(res, error); }
});

router.post("/section-leader/tasks/:taskId/complete", async (req, res) => {
  try { const { error } = await requestSupabase(req).rpc("complete_section_leader_assignment_task", { target_task_id: req.params.taskId }); if (error) throw error; res.status(204).end(); } catch (error) { sendDatabaseError(res, error); }
});

export default router;
