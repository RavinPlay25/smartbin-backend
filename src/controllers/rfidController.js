import Log from "../models/Log.js";
import Role from "../models/Role.js";
import User from "../models/User.js";
import { canonicalizeRole, ensureDefaultRoles, resolveRoleDoc } from "../utils/roleUtils.js";
import { log } from "../utils/logger.js";

const getPendingRfids = async (_req, res) => {
  try {
    const pending = await Log.find(
      { topic: "smartbin/rfid", status: "pending" },
      "rfid_uid bin_id timestamp"
    ).sort({ timestamp: -1 });

    return res.status(200).json({
      success: true,
      data: pending
    });
  } catch (error) {
    log("ERROR", `❗ ${error.message}`);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch pending RFID list"
    });
  }
};

const approveRfid = async (req, res) => {
  try {
    const { rfid_uid, name, role } = req.body;

    if (!rfid_uid || !name || !role) {
      return res.status(400).json({
        success: false,
        message: "rfid_uid, name, and role are required"
      });
    }

    const normalizedUid = String(rfid_uid).trim().toUpperCase();
    const requestedRole = String(role).trim();
    await ensureDefaultRoles(Role);
    const roleDoc = await resolveRoleDoc(Role, requestedRole);
    if (!roleDoc) {
      return res.status(400).json({
        success: false,
        message: `Role '${requestedRole}' not found`
      });
    }
    const resolvedRole = String(roleDoc._id).trim();

    let user = await User.findOne({ rfid_uid: normalizedUid });
    if (!user) {
      user = await User.create({
        name: String(name).trim(),
        rfid_uid: normalizedUid,
        role: resolvedRole,
        status: "active"
      });
    } else {
      user.name = String(name).trim();
      user.role = resolvedRole;
      user.status = "active";
      await user.save();
    }

    await Log.updateMany(
      { topic: "smartbin/rfid", rfid_uid: normalizedUid, status: "pending" },
      {
        $set: {
          status: "granted",
          role: canonicalizeRole(resolvedRole),
          user: user.name,
          reason: "approved_by_admin"
        }
      }
    );

    return res.status(200).json({
      success: true,
      message: "RFID approved and user created"
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "RFID UID already exists"
      });
    }

    log("ERROR", `❗ ${error.message}`);
    return res.status(500).json({
      success: false,
      message: "Failed to approve RFID"
    });
  }
};

export { approveRfid, getPendingRfids };
