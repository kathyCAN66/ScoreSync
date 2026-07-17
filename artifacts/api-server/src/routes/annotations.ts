/** Annotation persistence is intentionally deferred; routes still enforce piece access. */
import { Router } from "express";
import { requireMember, requestSupabase, sendDatabaseError } from "../lib/library.js";

const router = Router();

async function requireAccessiblePiece(req: Parameters<typeof requestSupabase>[0], res: Parameters<typeof requireMember>[1]) {
  const { data, error } = await requestSupabase(req).from("pieces").select("id, concerts!pieces_concert_id_fkey(ensemble_id)").eq("id", req.params.pieceId).maybeSingle();
  if (error) throw error;
  const concert = data?.concerts as unknown as { ensemble_id: string } | null;
  if (!data || !concert) { res.status(404).json({ error: "Piece not found" }); return null; }
  return await requireMember(req, res, concert.ensemble_id) ? data : null;
}

router.get("/pieces/:pieceId/annotations", async (req, res) => {
  try { if (await requireAccessiblePiece(req, res)) res.json([]); } catch (error) { sendDatabaseError(res, error); }
});

router.post("/pieces/:pieceId/annotations", async (req, res) => {
  try {
    if (!await requireAccessiblePiece(req, res)) return;
    res.status(501).json({ error: "Annotation editing is not part of this persistence milestone" });
  } catch (error) { sendDatabaseError(res, error); }
});

export default router;
