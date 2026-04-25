import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import morgan from "morgan";
import mongoose from "mongoose";
import connectDB from "./config/db.js";
import setupMQTTHandler from "./mqtt/mqttHandler.js";
import apiRoutes from "./routes/api.js";
import rfidRoutes from "./routes/rfidRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";
import { log } from "./utils/logger.js";

dotenv.config();

const app = express();
app.use(cors());
app.use(morgan("dev"));
app.use(express.json());
app.use("/api", apiRoutes);
app.use("/api/users", userRoutes);
app.use("/api/rfid", rfidRoutes);
app.use("/api/chat", chatRoutes);
log("BIN", "Routes mounted | /api, /api/users, /api/rfid, /api/chat");

app.get("/", (req, res) => {
  res.send("API Running");
});

app.get("/api/health", (_req, res) => {
  const state = mongoose.connection.readyState;
  const states = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting"
  };

  res.status(200).json({
    success: true,
    data: {
      server: "ok",
      mongo_state: states[state] || "unknown",
      mongo_db: mongoose.connection.name || null
    }
  });
});

const PORT = process.env.PORT || 3000;

const startServer = async () => {
  await connectDB();
  setupMQTTHandler();

  app.listen(PORT, () => {
    log("BIN", `Server running on port ${PORT}`);
  });
};

startServer();
