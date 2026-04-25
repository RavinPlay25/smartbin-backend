import express from "express";
import cors from "cors";
import morgan from "morgan";
import apiRoutes from "./routes/api.js";
import rfidRoutes from "./routes/rfidRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";
import { log } from "./utils/logger.js";

const app = express();

app.use(cors());
app.use(morgan("combined"));
app.use(express.json());

app.use("/api", apiRoutes);
app.use("/api/users", userRoutes);
app.use("/api/rfid", rfidRoutes);
app.use("/api/chat", chatRoutes);
log("BIN", "Routes mounted | /api, /api/users, /api/rfid, /api/chat");

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use((_req, res) => {
  res.status(404).json({ message: "Route not found." });
});

app.use((error, _req, res, _next) => {
  log("ERROR", `❗ ${error.message}`);
  res.status(500).json({ message: "Internal server error." });
});

export default app;
