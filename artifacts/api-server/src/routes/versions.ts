/** Version uploads are out of scope, but the history endpoint is access-scoped. */
import { Router } from "express";
import { requireMember, requestSupabase, sendDatabaseError } from "../lib/library.js";

const router = Router();

router.get("/pieces/:pieceId/versions", async (req, res) => {
  try {
    const { data, error } = await requestSupabase(req).from("pieces").select("id, page_count, created_at, concerts!pieces_concert_id_fkey(ensemble_id)").eq("id", req.params.pieceId).maybeSingle();
    if (error) throw error;
    const concert = data?.concerts as unknown as { ensemble_id: string } | null;
    if (!data || !concert) { res.status(404).json({ error: "Piece not found" }); return; }
    if (!await requireMember(req, res, concert.ensemble_id)) return;
    res.json([{ id: `initial-${data.id}`, pieceId: data.id, versionNumber: 1, label: "v1 — Metadata record", changelog: null, uploadedBy: "Director", uploadedAt: data.created_at, pageCount: data.page_count, isCurrent: true }]);
  } catch (error) { sendDatabaseError(res, error); }
});

export default router;
