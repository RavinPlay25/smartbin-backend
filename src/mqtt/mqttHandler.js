import { connectMQTT } from "../config/mqtt.js";
import Log from "../models/Log.js";
import Bin from "../models/Bin.js";
import User from "../models/User.js";
import Role from "../models/Role.js";
import { canonicalizeRole, resolveRoleDoc } from "../utils/roleUtils.js";
import { log } from "../utils/logger.js";

const SUB_TOPICS = [
  "smartbin/heartbeat",
  "smartbin/access",
  "smartbin/events",
  "smartbin/rfid"
];

let handlerInitialized = false;

const handleHeartbeat = async (data) => {
  const binId = data?.bin || "unknown";
  const status = data?.status || "unknown";
  log("MQTT", `📡 Heartbeat | ${binId} | ${status}`);

  try {
    await Bin.findOneAndUpdate(
      { bin_id: binId },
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
  } catch (err) {
    log("ERROR", `❗ ${err.message}`);
  }
};

const handleAccess = async (data) => {
  try {
    if (data.event === "service_mode_enabled" || data.event === "service_mode_disabled") {
      const nextServiceMode = data.event === "service_mode_enabled";
      const binId = data?.bin || "unknown";
      const source = data?.source || "device";

      await Bin.findOneAndUpdate(
        { bin_id: binId },
        { $set: { service_mode: nextServiceMode } },
        { new: true, upsert: true }
      );

      log("BIN", `🔄 Service Mode ${nextServiceMode ? "ON" : "OFF"} | ${binId} | Source: ${source}`);
    }

    await Log.create({
      bin_id: data.bin,
      topic: "smartbin/access",
      event: data.event,
      status: "received",
      timestamp: new Date()
    });
  } catch (err) {
    log("ERROR", `❗ ${err.message}`);
  }
};

const handleEvents = async (data) => {
  try {
    if (data?.event === "tamper_detected") {
      log("ALERT", `🚨 Tamper detected | ${data?.bin || "unknown"}`);
    }

    await Log.create({
      bin_id: data.bin,
      topic: "smartbin/events",
      event: data.event,
      status: "received",
      timestamp: new Date()
    });
  } catch (err) {
    log("ERROR", `❗ ${err.message}`);
  }
};

const publishRfidResponse = (client, binId, payload) => {
  const responseTopic = `smartbin/response/${binId || "unknown"}`;

  client.publish(responseTopic, JSON.stringify(payload), { qos: 0 }, (error) => {
    if (error) {
      log("ERROR", `❗ ${error.message}`);
    }
  });
};

const saveRfidLog = async ({ binId, status, uid, user, role, reason }) => {
  await Log.create({
    rfid_uid: uid,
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
  const binId = data?.bin;
  const uid = data?.uid;
  const requestedAction = data?.requested_action || "toggle_service_mode";
  void requestedAction;

  const deny = async ({ reason, user, role, saveDeniedLog = true }) => {
    const deniedPayload = {
      uid,
      bin: binId,
      status: "denied",
      action: "none",
      reason
    };

    publishRfidResponse(client, binId, deniedPayload);
    log("RFID", `❌ Denied | UID: ${uid || "unknown"} | Reason: ${reason}`);

    if (saveDeniedLog) {
      await saveRfidLog({
        binId,
        status: "denied",
        uid,
        user,
        role,
        reason
      });
    }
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
      await Log.create({
        rfid_uid: normalizedUid,
        bin_id: binId || "unknown",
        topic: "smartbin/rfid",
        event: "rfid_request",
        status: "pending",
        reason: "awaiting_admin_approval",
        timestamp: new Date()
      });

      log("RFID", `⏳ Pending | UID: ${normalizedUid} | Awaiting approval`);
      await deny({ reason: "pending_approval", saveDeniedLog: false });
      return;
    }

    if (user.status !== "active") {
      await deny({ reason: "inactive_user", user: user.name });
      return;
    }

    const role = await resolveRoleDoc(Role, user.role);
    if (!role) {
      await deny({ reason: "role_not_found", user: user.name });
      return;
    }

    const roleName = canonicalizeRole(role._id || user.role);
    const bin = await Bin.findOne({ bin_id: binId });

    if (!bin) {
      await deny({ reason: "bin_not_found", user: user.name, role: roleName });
      return;
    }

    const allowedRoles = Array.isArray(bin.allowed_roles) ? bin.allowed_roles : [];
    const allowedAsStrings = allowedRoles.map((value) => canonicalizeRole(value));
    const userRoleId = canonicalizeRole(user.role);

    const roleAllowed =
      allowedAsStrings.length === 0 ||
      allowedAsStrings.includes(userRoleId) ||
      allowedAsStrings.includes(roleName);

    if (!roleAllowed) {
      await deny({ reason: "role_not_allowed_for_bin", user: user.name, role: roleName });
      return;
    }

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

    publishRfidResponse(client, binId, grantedPayload);
    log("RFID", `✅ Granted | UID: ${normalizedUid} | Role: ${roleName}`);

    await saveRfidLog({
      binId,
      status: "granted",
      uid,
      user: user.name,
      role: roleName,
      reason: "authorized"
    });
  } catch (err) {
    log("ERROR", `❗ ${err.message}`);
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
        log("ERROR", `❗ ${error.message}`);
        return;
      }

      log("MQTT", `📡 Subscribed | ${SUB_TOPICS.join(", ")}`);
    });
  });

  client.on("message", async (topic, message) => {
    try {
      const data = JSON.parse(message.toString());
      log("MQTT", `📡 ${topic} | ${JSON.stringify(data)}`);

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
          break;
      }
    } catch (err) {
      log("ERROR", `❗ ${err.message}`);
    }
  });

  return client;
};

export default setupMQTTHandler;
