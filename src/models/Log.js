import mongoose from "mongoose";

const logSchema = new mongoose.Schema(
  {
    rfid_uid: {
      type: String,
      required: function () {
        return this.topic === "smartbin/rfid";
      }
    },
    bin_id: { type: String },
    topic: { type: String },
    event: { type: String },
    status: {
      type: String,
      enum: ["granted", "denied", "pending", "received"],
      required: true,
      default: "received"
    },
    uid: { type: String },
    user: { type: String },
    role: { type: String },
    reason: { type: String },
    timestamp: { type: Date, default: Date.now }
  },
  { collection: "logs" }
);

export default mongoose.model("Log", logSchema);
