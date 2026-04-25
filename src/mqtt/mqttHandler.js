import { connectMQTT } from "../config/mqtt.js";
import Log from "../models/Log.js";
import Bin from "../models/Bin.js";
import User from "../models/User.js";
import Role from "../models/Role.js";

const SUB_TOPICS = [
  "smartbin/heartbeat",
  "smartbin/access",
  "smartbin/events",
  "smartbin/rfid"
];

let handlerInitialized = false;

const handleHeartbeat = async (data) => {
  console.log("Heartbeat received:", data);

  try {
    const updated = await Bin.findOneAndUpdate(
      { bin_id: data.bin },
      {
        $set: {
          status: "online",
          last_seen: new Date()
        }
      },
      {
        new: true,
        upsert: true
      }
    );

    console.log("? Bin heartbeat updated:", updated.bin_id);
  } catch (err) {
    console.error("? Heartbeat update failed:", err);
  }
};

const handleAccess = async (data) => {
  console.log("DEBUG ACCESS RECEIVED:", data);

  try {
    if (data.event === "service_mode_enabled" || data.event === "service_mode_disabled") {
      const nextServiceMode = data.event === "service_mode_enabled";

      await Bin.findOneAndUpdate(
        { bin_id: data.bin },
        { $set: { service_mode: nextServiceMode } },
        { new: true, upsert: true }
      );

      console.log(`Service mode state updated: ${nextServiceMode}`);
    }

    const log = new Log({
      bin_id: data.bin,
      topic: "smartbin/access",
      event: data.event,
      status: "received",
      timestamp: new Date()
    });

    console.log("DEBUG BEFORE SAVE:", log);

    const saved = await log.save();

    console.log("? LOG SAVED:", saved);

    const count = await Log.countDocuments();
    console.log("DEBUG LOG COUNT:", count);
    console.log("DEBUG LOG COLLECTION:", Log.collection.name);
    console.log("DEBUG DB NAME:", Log.db.name);

    const latest = await Log.findOne().sort({ timestamp: -1 }).lean();
    console.log("DEBUG LATEST LOG:", latest);
  } catch (err) {
    console.error("? LOG SAVE FAILED:", err);
  }
};

const handleEvents = async (data) => {
  console.log("DEBUG EVENT RECEIVED:", data);

  try {
    const log = new Log({
      bin_id: data.bin,
      topic: "smartbin/events",
      event: data.event,
      status: "received",
      timestamp: new Date()
    });

    console.log("DEBUG BEFORE SAVE:", log);

    const saved = await log.save();

    console.log("? LOG SAVED:", saved);

    const count = await Log.countDocuments();
    console.log("DEBUG LOG COUNT:", count);
    console.log("DEBUG LOG COLLECTION:", Log.collection.name);
    console.log("DEBUG DB NAME:", Log.db.name);

    const latest = await Log.findOne().sort({ timestamp: -1 }).lean();
    console.log("DEBUG LATEST LOG:", latest);
  } catch (err) {
    console.error("? LOG SAVE FAILED:", err);
  }
};

const publishRfidResponse = (client, binId, payload) => {
  const responseTopic = `smartbin/response/${binId || "unknown"}`;

  client.publish(responseTopic, JSON.stringify(payload), { qos: 0 }, (error) => {
    if (error) {
      console.error("RFID response publish failed:", error.message);
      return;
    }

    console.log("RFID response published:", responseTopic, payload);
  });
};

const saveRfidLog = async ({ binId, status, uid, user, role, reason }) => {
  await Log.create({
    bin_id: binId || "unknown",
    topic: "smartbin/rfid",
    event: "rfid_request",
    status,
    uid,
    user,
    role,
    reason,
    timestamp: new Date()
  });
};

const handleRfid = async (client, data) => {
  console.log("RFID request received:", data);

  const binId = data?.bin;
  const uid = data?.uid;
  const requestedAction = data?.requested_action || "toggle_service_mode";

  const deny = async ({ reason, user, role }) => {
    const deniedPayload = {
      uid,
      bin: binId,
      status: "denied",
      action: "none",
      reason
    };

    console.log("RFID denied:", deniedPayload);
    publishRfidResponse(client, binId, deniedPayload);

    await saveRfidLog({
      binId,
      status: "denied",
      uid,
      user,
      role,
      reason
    });
  };

  try {
    if (!binId || !uid) {
      await deny({ reason: "invalid_payload" });
      return;
    }

    const normalizedUid = String(uid).trim().toUpperCase();
    let user = await User.findOne({ rfid_uid: normalizedUid });

    if (!user) {
      user = await User.findOne({
        rfid_uid: { $regex: `^${normalizedUid}$`, $options: "i" }
      });
    }

    if (!user) {
      await deny({ reason: "unauthorized" });
      return;
    }

    if (user.status !== "active") {
      await deny({ reason: "inactive_user", user: user.name });
      return;
    }

    console.log("DEBUG USER FOUND:", user);
    console.log("DEBUG USER ROLE:", user.role);

    let role = await Role.findById(user.role);

    if (!role) {
      role = await Role.findOne({ _id: user.role });
    }

    console.log("DEBUG ROLE FOUND:", role);

    if (!role) {
      await deny({ reason: "role_not_found", user: user.name });
      return;
    }

    const roleName = String(role._id || role.name || "").toLowerCase();
    const bin = await Bin.findOne({ bin_id: binId });

    if (!bin) {
      await deny({ reason: "bin_not_found", user: user.name, role: roleName });
      return;
    }

    const allowedRoles = Array.isArray(bin.allowed_roles) ? bin.allowed_roles : [];
    const allowedAsStrings = allowedRoles.map((value) => String(value).toLowerCase());
    const userRoleId = String(user.role).toLowerCase();

    const roleAllowed =
      allowedAsStrings.length === 0 ||
      allowedAsStrings.includes(userRoleId) ||
      allowedAsStrings.includes(roleName);

    if (!roleAllowed) {
      await deny({ reason: "role_not_allowed_for_bin", user: user.name, role: roleName });
      return;
    }

    void requestedAction;

    const serviceMode = Boolean(bin.service_mode);
    let action = "none";

    if (roleName === "admin" || roleName === "supervisor") {
      action = serviceMode ? "disable_service_mode" : "enable_service_mode";
    } else if (roleName === "garbage_collector") {
      if (serviceMode) {
        await deny({ reason: "cannot_disable_service_mode", user: user.name, role: roleName });
        return;
      }
      action = "enable_service_mode";
    } else {
      await deny({ reason: "unauthorized", user: user.name, role: roleName });
      return;
    }

    const grantedPayload = {
      uid,
      bin: binId,
      status: "granted",
      action,
      role: roleName,
      user: user.name,
      reason: "authorized"
    };

    console.log("RFID granted:", grantedPayload);
    publishRfidResponse(client, binId, grantedPayload);

    await saveRfidLog({
      binId,
      status: "granted",
      uid,
      user: user.name,
      role: roleName,
      reason: "authorized"
    });
  } catch (err) {
    console.error("RFID handler error:", err);
    await deny({ reason: "unauthorized" });
  }
};

const setupMQTTHandler = () => {
  const client = connectMQTT();

  if (handlerInitialized) {
    return client;
  }

  handlerInitialized = true;

  client.on("connect", () => {
    client.subscribe(SUB_TOPICS, (error) => {
      if (error) {
        console.error("Failed to subscribe to MQTT topics:", error.message);
        return;
      }

      console.log("Subscribed to MQTT topics:", SUB_TOPICS.join(", "));
    });
  });

  client.on("message", async (topic, message) => {
    try {
      const data = JSON.parse(message.toString());

      console.log("Incoming MQTT:", topic, data);

      switch (topic) {
        case "smartbin/heartbeat":
          await handleHeartbeat(data);
          break;

        case "smartbin/access":
          await handleAccess(data);
          break;

        case "smartbin/events":
          await handleEvents(data);
          break;

        case "smartbin/rfid":
          await handleRfid(client, data);
          break;

        default:
          console.log("Unknown topic:", topic);
      }
    } catch (err) {
      console.error("MQTT message error:", err);
    }
  });

  return client;
};

export default setupMQTTHandler;
