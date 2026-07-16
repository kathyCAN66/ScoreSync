import { Router, type IRouter } from "express";
import healthRouter from "./health.js";
import authRouter from "./auth.js";
import dashboardRouter from "./dashboard.js";
import ensemblesRouter from "./ensembles.js";
import concertsRouter from "./concerts.js";
import piecesRouter from "./pieces.js";
import annotationsRouter from "./annotations.js";
import versionsRouter from "./versions.js";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(dashboardRouter);
router.use(ensemblesRouter);
router.use(concertsRouter);
router.use(piecesRouter);
router.use(annotationsRouter);
router.use(versionsRouter);

export default router;
