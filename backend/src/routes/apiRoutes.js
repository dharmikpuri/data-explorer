import { Router } from "express";

import { ask } from "../controllers/askController.js";
import { getReport, getStats } from "../controllers/dataController.js";

const router = Router();

router.post("/ask", ask);
router.get("/stats", getStats);
router.get("/reports/:name", getReport);

export default router;
