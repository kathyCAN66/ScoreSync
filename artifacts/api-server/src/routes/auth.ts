/**
 * Auth routes — login / logout / current user.
 * Uses in-memory session store (mock). Replace with Supabase Auth when ready.
 */

import { Router } from "express";
import { users, createToken, getUserFromToken, sessions } from "../data/mockData.js";
import { LoginBody } from "@workspace/api-zod";

const router = Router();

/** POST /api/auth/login */
router.post("/auth/login", (req, res) => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid request body" });
    return;
  }

  const { email, password } = parsed.data;
  const user = users.find((u) => u.email === email && u.password === password);

  if (!user) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const token = createToken(user.id);

  res.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      avatarUrl: user.avatarUrl,
    },
    token,
  });
});

/** POST /api/auth/logout */
router.post("/auth/logout", (req, res) => {
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ")) {
    sessions.delete(auth.slice(7));
  }
  res.json({ success: true });
});

/** GET /api/auth/me */
router.get("/auth/me", (req, res) => {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const user = getUserFromToken(auth.slice(7));
  if (!user) {
    res.status(401).json({ error: "Invalid or expired session" });
    return;
  }

  res.json({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    avatarUrl: user.avatarUrl,
  });
});

export default router;
