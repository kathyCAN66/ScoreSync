/**
 * requireAuth — Express middleware that validates a Supabase JWT.
 *
 * Reads `Authorization: Bearer <access_token>` from the request,
 * verifies it with Supabase, fetches the caller's profile (for role + name),
 * and attaches a `req.user` object for downstream handlers to use.
 */

import { Request, Response, NextFunction } from "express";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminSupabase, createUserSupabase } from "../lib/supabase.js";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: "director" | "musician";
  avatarUrl: string | null;
}

// Extend Express's Request type so handlers can read req.user with types
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      supabase?: SupabaseClient;
    }
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const accessToken = authHeader.slice(7);

  // Verify the JWT with Supabase (checks signature + expiry)
  const {
    data: { user },
    error: authError,
  } = await adminSupabase.auth.getUser(accessToken);

  if (authError || !user) {
    res.status(401).json({ error: "Invalid or expired session" });
    return;
  }

  // Fetch the user's profile for name + role
  const { data: profile, error: profileError } = await adminSupabase
    .from("profiles")
    .select("name, role, avatar_url")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    res.status(401).json({ error: "Profile not found. Please complete sign-up." });
    return;
  }

  req.user = {
    id: user.id,
    email: user.email ?? "",
    name: (profile as { name: string; role: string; avatar_url: string | null }).name,
    role: (profile as { name: string; role: string; avatar_url: string | null }).role as "director" | "musician",
    avatarUrl: (profile as { name: string; role: string; avatar_url: string | null }).avatar_url,
  };
  req.supabase = createUserSupabase(accessToken);

  next();
}
