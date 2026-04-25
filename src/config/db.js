import mongoose from "mongoose";
import Role from "../models/Role.js";
import { ensureDefaultRoles } from "../utils/roleUtils.js";
import { log } from "../utils/logger.js";
mongoose.set("debug", false);

const connectDB = async () => {
  try {
    mongoose.connection.on("error", (err) => {
      log("ERROR", `❗ ${err.message}`);
    });

    mongoose.connection.once("open", async () => {
      try {
        log("BIN", `DB connected | ${mongoose.connection.name}`);
      } catch (err) {
        log("ERROR", `❗ ${err.message}`);
      }
    });

    const options = {
      dbName: process.env.MONGO_DB_NAME || "smartbin_dev"
    };

    await mongoose.connect(process.env.MONGO_URI, options);
    await ensureDefaultRoles(Role);
    log("BIN", "Default roles ensured | admin, supervisor, garbage_collector");
  } catch (error) {
    log("ERROR", `❗ ${error.message}`);
    process.exit(1);
  }
};

export default connectDB;
