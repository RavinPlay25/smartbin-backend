import mongoose from "mongoose";
import dotenv from "dotenv";
import Log from "../src/models/Log.js";

dotenv.config();

const MIN_RECORDS = 2000;
const MAX_RECORDS = 3000;
const BIN_IDS = [
  "BIN001",
  "BIN002",
  "BIN003",
  "BIN004",
  "BIN005",
  "BIN006",
  "BIN007",
  "BIN008",
  "BIN009",
  "BIN010"
];

const RFID_UID_POOL = [
  "04E3BED9380289",
  "04A1BC22334455",
  "04F9AA77889910",
  "04665544332211",
  "04DDCCBBAA0099",
  "04112233445566",
  "04ABCDEF112233",
  "04778899AABBCC"
];

const EVENT_STATUS_MAP = {
  tamper_detected: "received",
  service_mode_enabled: "received",
  service_mode_disabled: "received",
  rfid_granted: "granted",
  rfid_denied: "denied"
};

const EVENT_TOPIC_MAP = {
  tamper_detected: "smartbin/events",
  service_mode_enabled: "smartbin/access",
  service_mode_disabled: "smartbin/access",
  rfid_granted: "smartbin/rfid",
  rfid_denied: "smartbin/rfid"
};

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomFrom(items) {
  return items[Math.floor(Math.random() * items.length)];
}

function randomTimestampInLast7Days() {
  const now = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const offset = Math.floor(Math.random() * sevenDaysMs);
  return new Date(now - offset);
}

function weightedPick(weightedItems) {
  const totalWeight = weightedItems.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * totalWeight;

  for (const item of weightedItems) {
    r -= item.weight;
    if (r <= 0) {
      return item.value;
    }
  }

  return weightedItems[weightedItems.length - 1].value;
}

function getEventWeights({ hour, binId }) {
  const isDayTime = hour >= 6 && hour < 18;

  let weights = {
    tamper_detected: isDayTime ? 10 : 28,
    service_mode_enabled: isDayTime ? 18 : 9,
    service_mode_disabled: isDayTime ? 15 : 8,
    rfid_granted: isDayTime ? 45 : 8,
    rfid_denied: isDayTime ? 12 : 4
  };

  if (binId === "BIN001") {
    weights.tamper_detected *= 2.6;
    weights.rfid_denied *= 1.5;
  }

  if (binId === "BIN005") {
    weights.tamper_detected *= 0.12;
    weights.rfid_denied *= 0.25;
    weights.service_mode_enabled *= 0.6;
    weights.service_mode_disabled *= 0.6;
  }

  return Object.entries(weights).map(([value, weight]) => ({ value, weight }));
}

function getRoleForEvent(event) {
  if (event === "rfid_granted") {
    return weightedPick([
      { value: "admin", weight: 20 },
      { value: "supervisor", weight: 35 },
      { value: "garbage_collector", weight: 45 }
    ]);
  }

  if (event === "rfid_denied") {
    return weightedPick([
      { value: "garbage_collector", weight: 55 },
      { value: "supervisor", weight: 20 },
      { value: "unknown", weight: 25 }
    ]);
  }

  if (event === "service_mode_enabled" || event === "service_mode_disabled") {
    return weightedPick([
      { value: "admin", weight: 55 },
      { value: "supervisor", weight: 45 }
    ]);
  }

  return "system";
}

function buildLogDoc() {
  const timestamp = randomTimestampInLast7Days();
  const binId = randomFrom(BIN_IDS);
  const hour = timestamp.getHours();
  const event = weightedPick(getEventWeights({ hour, binId }));
  const status = EVENT_STATUS_MAP[event];
  const role = getRoleForEvent(event);
  const topic = EVENT_TOPIC_MAP[event];

  const doc = {
    bin_id: binId,
    event,
    status,
    role,
    topic,
    timestamp
  };

  if (event === "rfid_granted" || event === "rfid_denied") {
    const uid = randomFrom(RFID_UID_POOL);
    doc.rfid_uid = uid;
    doc.uid = uid;
    doc.user = event === "rfid_granted" ? `User-${uid.slice(-4)}` : undefined;
    doc.reason = event === "rfid_denied" ? "unauthorized" : "authorized";
  }

  if (event === "tamper_detected") {
    doc.reason = "misalignment_detected";
  }

  if (event === "service_mode_enabled" || event === "service_mode_disabled") {
    doc.reason = "maintenance_operation";
  }

  return doc;
}

async function run() {
  const recordCount = randomInt(MIN_RECORDS, MAX_RECORDS);
  const mongoUri = process.env.MONGO_URI;
  const dbName = process.env.MONGO_DB_NAME || "smartbin_dev";

  if (!mongoUri) {
    throw new Error("MONGO_URI is missing in environment");
  }

  await mongoose.connect(mongoUri, { dbName });

  const docs = Array.from({ length: recordCount }, () => buildLogDoc());
  await Log.insertMany(docs, { ordered: false });

  console.log(`Inserted ${docs.length} synthetic log records into '${dbName}.logs'`);
  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error("Synthetic log generation failed:", error.message);
  try {
    await mongoose.disconnect();
  } catch (_) {
    // no-op
  }
  process.exit(1);
});
