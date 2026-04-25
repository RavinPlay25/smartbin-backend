import mongoose from "mongoose";

const binSchema = new mongoose.Schema({
  bin_id: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  location: {
    type: String,
    trim: true,
  },
  allowed_roles: {
    type: [String],
    default: [],
  },
  service_mode: {
    type: Boolean,
    default: false,
  },
  status: {
    type: String,
    default: "offline",
    trim: true,
  },
  last_seen: {
    type: Date,
    default: null,
  },
});

const Bin = mongoose.model("Bin", binSchema);

export default Bin;