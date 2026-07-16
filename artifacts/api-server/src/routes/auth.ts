/**
 * Auth routes.
 * Login and logout are handled entirely client-side via Supabase Auth SDK.
 * This file exposes only GET /auth/me so the frontend can confirm identity.
 */

import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile.
 * Auth is enforced by the requireAuth middleware.
 */
router.get("/auth/me", requireAuth, (req, res) => {
  res.json(req.user);
});

export default router;
