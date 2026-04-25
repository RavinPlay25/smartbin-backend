import { Router } from "express";
import { approveRfid, getPendingRfids } from "../controllers/rfidController.js";

const router = Router();

router.get("/pending", getPendingRfids);
router.post("/approve", approveRfid);

export default router;

