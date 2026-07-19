import { Router, type IRouter } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import healthRouter from "./health.js";
import authRouter from "./auth.js";
import dashboardRouter from "./dashboard.js";
import ensemblesRouter from "./ensembles.js";
import concertsRouter from "./concerts.js";
import piecesRouter from "./pieces.js";
import annotationsRouter from "./annotations.js";
import versionsRouter from "./versions.js";
import sectionLeaderTasksRouter from "./section-leader-tasks.js";

const router: IRouter = Router();

// Public routes (no auth required)
router.use(healthRouter);

// Auth routes (/auth/me handles its own requireAuth internally)
router.use(authRouter);

// All data routes require a valid Supabase JWT
router.use(requireAuth);
router.use(dashboardRouter);
router.use(ensemblesRouter);
router.use(concertsRouter);
router.use(piecesRouter);
router.use(annotationsRouter);
router.use(versionsRouter);
router.use(sectionLeaderTasksRouter);

export default router;
