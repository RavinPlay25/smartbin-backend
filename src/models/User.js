import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    rfid_uid: { type: String, required: true, unique: true },
    role: { type: String, required: true },
    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active"
    }
  },
  { collection: "users" }
);

export default mongoose.model("User", userSchema);
