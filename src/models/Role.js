import mongoose from "mongoose";

const roleSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true,
      trim: true,
    },
    permissions: {
      type: [String],
      default: [],
    },
  },
  {
    collection: "roles",
  }
);

const Role = mongoose.model("Role", roleSchema);

export default Role;