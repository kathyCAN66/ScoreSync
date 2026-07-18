import type { Request, Response } from "express";

export function requestSupabase(req: Request) {
  if (!req.user || !req.supabase) throw new Error("Authenticated request context missing");
  return req.supabase;
}

export async function getMembership(req: Request, ensembleId: string) {
  const { data, error } = await requestSupabase(req)
    .from("ensemble_memberships")
    .select("ensemble_id, role")
    .eq("ensemble_id", ensembleId)
    .eq("user_id", req.user!.id)
    .maybeSingle();
  if (error) throw error;
  return data as { ensemble_id: string; role: "director" | "musician" | "section_leader" } | null;
}

export async function requireMember(req: Request, res: Response, ensembleId: string): Promise<boolean> {
  const membership = await getMembership(req, ensembleId);
  if (membership) return true;
  res.status(404).json({ error: "Ensemble not found" });
  return false;
}

export async function requireDirector(req: Request, res: Response, ensembleId: string): Promise<boolean> {
  const membership = await getMembership(req, ensembleId);
  if (!membership) {
    res.status(404).json({ error: "Ensemble not found" });
    return false;
  }
  if (membership.role !== "director") {
    res.status(403).json({ error: "Director access required" });
    return false;
  }
  return true;
}

export function sendDatabaseError(res: Response, error: unknown) {
  const databaseError = error as {
    code?: unknown;
    details?: unknown;
    hint?: unknown;
    message?: unknown;
  };
  const message = error instanceof Error
    ? error.message
    : typeof databaseError.message === "string"
      ? databaseError.message
      : "Database request failed";

  console.error("[database] request failed", {
    code: databaseError.code,
    details: databaseError.details,
    hint: databaseError.hint,
    message,
  });
  res.status(500).json({ error: message });
}
