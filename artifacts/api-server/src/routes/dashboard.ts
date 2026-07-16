/**
 * Dashboard route — returns summary data for the user's home screen.
 */

import { Router } from "express";
import {
  ensembles,
  concerts,
  pieces,
  members,
  activityItems,
  getUserFromToken,
} from "../data/mockData.js";

const router = Router();

/** GET /api/dashboard */
router.get("/dashboard", (req, res) => {
  const auth = req.headers.authorization;
  let currentUser = null;

  if (auth?.startsWith("Bearer ")) {
    currentUser = getUserFromToken(auth.slice(7)) ?? null;
  }

  // Determine which ensembles this user belongs to
  const userEnsembleIds = currentUser
    ? members
        .filter((m) => m.userId === currentUser!.id)
        .map((m) => m.ensembleId)
    : ensembles.map((e) => e.id);

  const userEnsembles = ensembles.filter((e) =>
    userEnsembleIds.includes(e.id)
  );

  const ensembleList = userEnsembles.map((e) => {
    const concertCount = concerts.filter((c) => c.ensembleId === e.id).length;
    const memberCount = members.filter((m) => m.ensembleId === e.id).length;
    return {
      id: e.id,
      name: e.name,
      description: e.description,
      coverColor: e.coverColor,
      memberCount,
      concertCount,
      createdAt: e.createdAt,
    };
  });

  const totalConcerts = concerts.filter((c) =>
    userEnsembleIds.includes(c.ensembleId)
  ).length;

  const concertIds = concerts
    .filter((c) => userEnsembleIds.includes(c.ensembleId))
    .map((c) => c.id);

  const totalPieces = pieces.filter((p) => concertIds.includes(p.concertId)).length;

  res.json({
    user: currentUser
      ? {
          id: currentUser.id,
          email: currentUser.email,
          name: currentUser.name,
          role: currentUser.role,
          avatarUrl: currentUser.avatarUrl,
        }
      : null,
    ensembles: ensembleList,
    recentActivity: activityItems.slice(0, 10),
    stats: {
      totalEnsembles: userEnsembles.length,
      totalConcerts,
      totalPieces,
    },
  });
});

export default router;
