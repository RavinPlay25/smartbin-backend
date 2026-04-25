import User from "../models/User.js";
import Log from "../models/Log.js";
import Bin from "../models/Bin.js";

const REQUIRED_PERMISSION = "toggle_service_mode";

const processRFIDScan = async ({ uid, bin_id }) => {
  let decision = "deny";
  let reason = "Access denied";
  let roleName = "unknown";
  let userId = null;

  try {
    const user = await User.findOne({ rfid_uid: uid, status: "active" }).populate("role");

    if (!user) {
      reason = "User not found";
    } else if (!user.role) {
      userId = user._id;
      reason = "Role not assigned";
    } else {
      userId = user._id;
      roleName = user.role.name;

      const hasPermission = user.role.permissions.includes(REQUIRED_PERMISSION);

      if (!hasPermission) {
        reason = "Missing permission";
      } else {
        const bin = await Bin.findOne({ bin_id });
        if (bin && bin.allowed_roles.length > 0 && !bin.allowed_roles.includes(roleName)) {
          reason = "Role not allowed for this bin";
        } else {
          decision = "allow";
          reason = "Access granted";
        }
      }
    }
  } catch (error) {
    reason = `System error: ${error.message}`;
  }

  const log = new Log({
    bin_id,
    topic: "smartbin/rfid",
    event: REQUIRED_PERMISSION,
    status: decision,
    uid,
    user: userId ? String(userId) : undefined,
    role: roleName,
    reason,
    timestamp: new Date(),
  });

  await log.save();

  const count = await Log.countDocuments();
  console.log("DEBUG LOG COUNT:", count);
  console.log("DEBUG LOG COLLECTION:", Log.collection.name);
  console.log("DEBUG DB NAME:", Log.db.name);

  const latest = await Log.findOne().sort({ timestamp: -1 }).lean();
  console.log("DEBUG LATEST LOG:", latest);

  return {
    uid,
    bin_id,
    action: REQUIRED_PERMISSION,
    status: decision,
    reason,
    timestamp: new Date().toISOString(),
  };
};

export { processRFIDScan };