import { Router } from "express";
import { createUser, getUsers, getLogs } from "../controllers/userController.js";

const router = Router();

router.post("/users", createUser);
router.get("/users", getUsers);
router.get("/logs", getLogs);

export default router;
