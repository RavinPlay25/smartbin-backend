import { Router } from "express";
import Bin from "../models/Bin.js";
import Log from "../models/Log.js";

const router = Router();

router.get("/bins", async (_req, res) => {
  try {
    const bins = await Bin.find({}, "bin_id status service_mode last_seen").sort({ bin_id: 1 });
    return res.status(200).json({
      success: true,
      data: bins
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

    return res.status(200).json({
      success: true,
      data: bin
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

export default router;
