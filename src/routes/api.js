import { Router } from "express";
import Bin from "../models/Bin.js";
import Log from "../models/Log.js";
import Role from "../models/Role.js";
import { connectMQTT, getMQTTClient } from "../config/mqtt.js";

const router = Router();
const OFFLINE_TIMEOUT_MS = Number(process.env.BIN_OFFLINE_TIMEOUT_MS || 30000);

const resolveStatusFromHeartbeat = (bin) => {
  const lastSeenTs = bin?.last_seen ? new Date(bin.last_seen).getTime() : 0;
  const isOnline = lastSeenTs > 0 && (Date.now() - lastSeenTs) <= OFFLINE_TIMEOUT_MS;
  return isOnline ? "online" : "offline";
};

const syncBinStatuses = async (bins) => {
  if (!Array.isArray(bins) || bins.length === 0) {
    return bins || [];
  }

  const ops = [];
  const normalizedBins = bins.map((binDoc) => {
    const bin = binDoc.toObject ? binDoc.toObject() : binDoc;
    const resolvedStatus = resolveStatusFromHeartbeat(bin);

    if (bin.status !== resolvedStatus) {
      ops.push({
        updateOne: {
          filter: { _id: bin._id },
          update: { $set: { status: resolvedStatus } }
        }
      });
    }

    return {
      ...bin,
      status: resolvedStatus
    };
  });

  if (ops.length > 0) {
    await Bin.bulkWrite(ops);
  }

  return normalizedBins;
};

router.get("/bins", async (_req, res) => {
  try {
    const bins = await Bin.find({}, "bin_id status service_mode last_seen").sort({ bin_id: 1 });
    const syncedBins = await syncBinStatuses(bins);

    return res.status(200).json({
      success: true,
      data: syncedBins
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

router.get("/bins/:binId", async (req, res) => {
  try {
    const bin = await Bin.findOne(
      { bin_id: req.params.binId },
      "bin_id status service_mode last_seen"
    );

    if (!bin) {
      return res.status(404).json({
        success: false,
        error: "Bin not found"
      });
    }

    const [syncedBin] = await syncBinStatuses([bin]);

    return res.status(200).json({
      success: true,
      data: syncedBin
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

router.get("/logs", async (_req, res) => {
  try {
    const logs = await Log.find().sort({ timestamp: -1 });
    return res.status(200).json({
      success: true,
      data: logs
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

router.get("/logs/:binId", async (req, res) => {
  try {
    const logs = await Log.find({ bin_id: req.params.binId }).sort({ timestamp: -1 });
    return res.status(200).json({
      success: true,
      data: logs
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

router.get("/logs/:binId/tamper", async (req, res) => {
  try {
    const logs = await Log.find({
      bin_id: req.params.binId,
      event: "tamper_detected"
    }).sort({ timestamp: -1 });

    return res.status(200).json({
      success: true,
      data: logs
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

router.get("/roles", async (_req, res) => {
  try {
    const roles = await Role.find({}, "_id permissions").sort({ _id: 1 });
    return res.status(200).json({
      success: true,
      data: roles
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
});

router.post("/bins/:binId/service-mode", async (req, res) => {
  try {
    const { binId } = req.params;
    const { enabled, requested_by } = req.body;

    if (typeof enabled !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "enabled must be a boolean"
      });
    }

    await Bin.findOneAndUpdate(
      { bin_id: binId },
      { $set: { service_mode: enabled } },
      { new: true, upsert: true }
    );

    const commandPayload = {
      action: enabled ? "enable_service_mode" : "disable_service_mode",
      source: "dashboard"
    };

    const mqttClient = getMQTTClient() || connectMQTT();

    await new Promise((resolve, reject) => {
      mqttClient.publish(
        `smartbin/command/${binId}`,
        JSON.stringify(commandPayload),
        { qos: 0 },
        (error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        }
      );
    });

    await Log.create({
      bin_id: binId,
      topic: "dashboard/service-mode",
      event: enabled
        ? "virtual_service_mode_enabled"
        : "virtual_service_mode_disabled",
      status: "granted",
      role: requested_by || "admin",
      reason: "dashboard_control",
      timestamp: new Date()
    });

    return res.status(200).json({
      success: true,
      message: "Service mode updated"
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
});

export default router;
