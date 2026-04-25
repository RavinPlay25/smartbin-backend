import mongoose from "mongoose";

const logSchema = new mongoose.Schema(
  {
    bin_id: { type: String, required: true },
    topic: { type: String, required: true },
    event: { type: String, required: true },
    status: { type: String, default: "received" },
    uid: { type: String },
    user: { type: String },
    role: { type: String },
    reason: { type: String },
    timestamp: { type: Date, default: Date.now }
  },
  { collection: "logs" }
);

export default mongoose.model("Log", logSchema);