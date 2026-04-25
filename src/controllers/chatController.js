import Bin from "../models/Bin.js";
import Log from "../models/Log.js";
import { log } from "../utils/logger.js";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

const isQuestionAbout = (message, keywords) => {
  const text = String(message || "").toLowerCase();
  return keywords.some((keyword) => text.includes(keyword));
};

const safeHourLabel = (hour) => {
  if (hour === null || hour === undefined) return "N/A";
  return `${String(hour).padStart(2, "0")}:00`;
};

const normalizeContext = (context) => {
  if (!context || typeof context !== "object") {
    return {
      selectedBin: null,
      activeChart: null,
      visibleRange: null,
      highlightedMetric: null
    };
  }

  return {
    selectedBin: context.selectedBin || null,
    activeChart: context.activeChart || null,
    visibleRange: context.visibleRange || null,
    highlightedMetric: context.highlightedMetric || null
  };
};

const buildSummary = (bins, logs) => {
  const totalBins = bins.length;
  const onlineBins = bins.filter((bin) => String(bin?.status || "").toLowerCase() === "online").length;
  const offlineBins = totalBins - onlineBins;
  const serviceModeBins = bins.filter((bin) => Boolean(bin?.service_mode)).length;

  const totalEvents = logs.length;
  const tamperEvents = logs.filter((item) => item?.event === "tamper_detected").length;
  const rfidGranted = logs.filter((item) => String(item?.status || "").toLowerCase() === "granted").length;
  const rfidDenied = logs.filter((item) => String(item?.status || "").toLowerCase() === "denied").length;
  const pendingApprovals = logs.filter((item) => String(item?.status || "").toLowerCase() === "pending").length;

  const binIds = bins.map((bin) => bin?.bin_id).filter(Boolean);
  const tamperCountByBin = {};

  for (const binId of binIds) {
    tamperCountByBin[binId] = 0;
  }

  for (const item of logs) {
    const binId = item?.bin_id;
    if (!binId || item?.event !== "tamper_detected") continue;

    if (tamperCountByBin[binId] === undefined) {
      tamperCountByBin[binId] = 0;
    }

    tamperCountByBin[binId] += 1;
  }

  const tamperEntries = Object.entries(tamperCountByBin);
  const sortedDesc = [...tamperEntries].sort((a, b) => b[1] - a[1]);
  const sortedAsc = [...tamperEntries].sort((a, b) => a[1] - b[1]);

  const topProblematicBin = sortedDesc.length > 0
    ? { bin_id: sortedDesc[0][0], tamperCount: sortedDesc[0][1] }
    : { bin_id: "N/A", tamperCount: 0 };

  const mostStableBin = sortedAsc.length > 0
    ? { bin_id: sortedAsc[0][0], tamperCount: sortedAsc[0][1] }
    : { bin_id: "N/A", tamperCount: 0 };

  const tamperHourCounts = {};

  for (const item of logs) {
    if (item?.event !== "tamper_detected") continue;

    const date = new Date(item?.timestamp);
    if (Number.isNaN(date.getTime())) continue;

    const hour = date.getHours();
    tamperHourCounts[hour] = (tamperHourCounts[hour] || 0) + 1;
  }

  let peakTamperHour = null;
  let peakTamperCount = 0;

  for (const [hourStr, count] of Object.entries(tamperHourCounts)) {
    if (count > peakTamperCount) {
      peakTamperCount = count;
      peakTamperHour = Number(hourStr);
    }
  }

  return {
    totalBins,
    onlineBins,
    offlineBins,
    serviceModeBins,
    totalEvents,
    tamperEvents,
    rfidGranted,
    rfidDenied,
    pendingApprovals,
    topProblematicBin,
    mostStableBin,
    peakTamperHour: safeHourLabel(peakTamperHour),
    tamperCountByBin
  };
};

const summaryToPromptText = (summary) => {
  return [
    `totalBins: ${summary.totalBins}`,
    `onlineBins: ${summary.onlineBins}`,
    `offlineBins: ${summary.offlineBins}`,
    `serviceModeBins: ${summary.serviceModeBins}`,
    `totalEvents: ${summary.totalEvents}`,
    `tamperEvents: ${summary.tamperEvents}`,
    `rfidGranted: ${summary.rfidGranted}`,
    `rfidDenied: ${summary.rfidDenied}`,
    `pendingApprovals: ${summary.pendingApprovals}`,
    `topProblematicBin: ${summary.topProblematicBin.bin_id} (${summary.topProblematicBin.tamperCount})`,
    `mostStableBin: ${summary.mostStableBin.bin_id} (${summary.mostStableBin.tamperCount})`,
    `peakTamperHour: ${summary.peakTamperHour}`
  ].join("\n");
};

const contextToPromptText = (context) => {
  return [
    `Selected Bin: ${context.selectedBin ?? "null"}`,
    `Active Chart: ${context.activeChart ?? "null"}`,
    `Time Range: ${context.visibleRange ?? "null"}`,
    `Metric: ${context.highlightedMetric ?? "null"}`
  ].join("\n");
};

const buildFallbackReply = (message, summary, context) => {
  const defaultFallback = "System insight unavailable from AI right now. Based on current data, check the bins with the highest tamper count and pending RFID approvals first.";

  if (context.selectedBin) {
    const binTamper = summary.tamperCountByBin?.[context.selectedBin] ?? 0;
    return `${context.selectedBin} currently has ${binTamper} tamper events in recent data. Overall top problematic bin is ${summary.topProblematicBin.bin_id}.`;
  }

  if (context.activeChart === "tamper_trend") {
    return `Tamper events: ${summary.tamperEvents}. Focus on ${summary.topProblematicBin.bin_id}. Peak tamper hour is ${summary.peakTamperHour}.`;
  }

  if (context.activeChart === "rfid_activity") {
    return `RFID granted: ${summary.rfidGranted}, denied: ${summary.rfidDenied}, pending approvals: ${summary.pendingApprovals}.`;
  }

  if (context.activeChart === "service_mode") {
    return `Service mode bins: ${summary.serviceModeBins}. Online bins: ${summary.onlineBins}/${summary.totalBins}.`;
  }

  if (isQuestionAbout(message, ["what should i do", "what to do", "action", "recommend", "attention"])) {
    return `Prioritize inspection for ${summary.topProblematicBin.bin_id}. It has the highest tamper count (${summary.topProblematicBin.tamperCount}).`;
  }

  if (isQuestionAbout(message, ["tamper", "alert", "security"])) {
    return `Tamper events: ${summary.tamperEvents}. Focus on ${summary.topProblematicBin.bin_id}. Peak tamper hour is ${summary.peakTamperHour}.`;
  }

  if (isQuestionAbout(message, ["pending", "rfid", "denied", "approval", "access"])) {
    return `Pending approvals: ${summary.pendingApprovals}. RFID denied events: ${summary.rfidDenied}. Please review pending cards and denied access patterns.`;
  }

  return defaultFallback;
};

const askOpenRouter = async (message, summary, context) => {
  if (!process.env.OPENROUTER_API_KEY) {
    throw new Error("OPENROUTER_API_KEY is missing");
  }

  if (typeof fetch !== "function") {
    throw new Error("fetch is not available in this runtime");
  }

  const prompt = `System summary:\n${summaryToPromptText(summary)}\n\nUI context:\n${contextToPromptText(context)}\n\nUser Question:\n${message}`;

  const response = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: "openai/gpt-4o-mini",
      messages: [
        {
          role: "system",
          content: "You are a Smart Waste Monitoring decision-support assistant for administrators and supervisors. Use only the provided system summary and UI context. Keep answers under 5 bullet points. Prioritize actionable insights. If the user asks about 'this', use the UI context to infer the chart, bin, or metric they mean. Do not invent data. Format: start with a direct answer, then 1-3 supporting reasons, and end with one recommended action if relevant."
        },
        {
          role: "user",
          content: prompt
        }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(`OpenRouter request failed (${response.status})`);
  }

  const data = await response.json();
  const reply = data?.choices?.[0]?.message?.content?.trim();

  if (!reply) {
    throw new Error("OpenRouter returned no answer");
  }

  return reply;
};

const postChat = async (req, res) => {
  try {
    log("CHAT", "Request received");

    const message = String(req.body?.message || "").trim();
    const context = normalizeContext(req.body?.context);

    if (!message) {
      return res.status(400).json({
        success: false,
        message: "message is required"
      });
    }

    const [bins, logs] = await Promise.all([
      Bin.find({}, "bin_id status service_mode").lean(),
      Log.find({}, "bin_id event status timestamp").sort({ timestamp: -1 }).limit(1000).lean()
    ]);

    const summary = buildSummary(bins, logs);

    try {
      const reply = await askOpenRouter(message, summary, context);
      log("CHAT", "OpenRouter success");

      return res.status(200).json({
        success: true,
        reply
      });
    } catch (_openRouterError) {
      const fallbackReply = buildFallbackReply(message, summary, context);
      log("CHAT", "Fallback used");

      return res.status(200).json({
        success: true,
        reply: fallbackReply
      });
    }
  } catch (_error) {
    const emergencyReply = "System insight unavailable from AI right now. Based on current data, check the bins with the highest tamper count and pending RFID approvals first.";
    log("CHAT", "Fallback used");

    return res.status(200).json({
      success: true,
      reply: emergencyReply
    });
  }
};

export { postChat };
