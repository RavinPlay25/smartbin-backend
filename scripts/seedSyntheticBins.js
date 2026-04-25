import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config();

const CITY_CENTER = { lat: 6.9271, lng: 79.8612 };

const BIN_PROFILES = [
  { bin_id: "BIN001", pattern: "high_tamper", zone: "Zone A" },
  { bin_id: "BIN002", pattern: "normal", zone: "Zone B" },
  { bin_id: "BIN003", pattern: "high_usage", zone: "Zone A" },
  { bin_id: "BIN004", pattern: "sometimes_offline", zone: "Zone C" },
  { bin_id: "BIN005", pattern: "very_stable", zone: "Zone B" },
  { bin_id: "BIN006", pattern: "frequent_service", zone: "Zone C" },
  { bin_id: "BIN007", pattern: "random", zone: "Zone A" },
  { bin_id: "BIN008", pattern: "night_tamper", zone: "Zone C" },
  { bin_id: "BIN009", pattern: "low_activity", zone: "Zone B" },
  { bin_id: "BIN010", pattern: "mixed", zone: "Zone A" }
];

function randomRange(min, max) {
  return Math.random() * (max - min) + min;
}

function chance(probability) {
  return Math.random() < probability;
}

function randomLocation(index) {
  // Small clustered offsets around Colombo-like center (~3-4km spread)
  const ring = 0.004 + (index * 0.00035);
  const lat = CITY_CENTER.lat + randomRange(-ring, ring);
  const lng = CITY_CENTER.lng + randomRange(-ring, ring);

  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6))
  };
}

function profileState(pattern) {
  const now = new Date();

  let status = "online";
  let service_mode = false;
  let last_seen = new Date(now);

  switch (pattern) {
    case "high_tamper": {
      status = chance(0.9) ? "online" : "offline";
      service_mode = chance(0.15);
      last_seen = status === "online"
        ? new Date(now.getTime() - randomRange(1, 20) * 60 * 1000)
        : new Date(now.getTime() - randomRange(2, 8) * 60 * 60 * 1000);
      break;
    }

    case "normal": {
      status = chance(0.95) ? "online" : "offline";
      service_mode = chance(0.08);
      last_seen = status === "online"
        ? new Date(now.getTime() - randomRange(1, 15) * 60 * 1000)
        : new Date(now.getTime() - randomRange(1, 3) * 60 * 60 * 1000);
      break;
    }

    case "high_usage": {
      status = chance(0.97) ? "online" : "offline";
      service_mode = chance(0.12);
      last_seen = status === "online"
        ? new Date(now.getTime() - randomRange(0.5, 8) * 60 * 1000)
        : new Date(now.getTime() - randomRange(1, 2) * 60 * 60 * 1000);
      break;
    }

    case "sometimes_offline": {
      status = chance(0.7) ? "online" : "offline";
      service_mode = chance(0.1);
      last_seen = status === "online"
        ? new Date(now.getTime() - randomRange(2, 25) * 60 * 1000)
        : new Date(now.getTime() - randomRange(2, 10) * 60 * 60 * 1000);
      break;
    }

    case "very_stable": {
      status = chance(0.99) ? "online" : "offline";
      service_mode = chance(0.03);
      last_seen = status === "online"
        ? new Date(now.getTime() - randomRange(1, 10) * 60 * 1000)
        : new Date(now.getTime() - randomRange(1, 2) * 60 * 60 * 1000);
      break;
    }

    case "frequent_service": {
      status = chance(0.9) ? "online" : "offline";
      service_mode = chance(0.45);
      last_seen = status === "online"
        ? new Date(now.getTime() - randomRange(1, 20) * 60 * 1000)
        : new Date(now.getTime() - randomRange(1, 4) * 60 * 60 * 1000);
      break;
    }

    case "night_tamper": {
      const hour = now.getHours();
      const isNight = hour >= 18 || hour < 6;
      status = chance(0.92) ? "online" : "offline";
      service_mode = chance(0.12);
      last_seen = status === "online"
        ? new Date(now.getTime() - randomRange(1, 20) * 60 * 1000)
        : new Date(now.getTime() - randomRange(1, 5) * 60 * 60 * 1000);

      if (isNight && chance(0.3)) {
        service_mode = false;
      }
      break;
    }

    case "low_activity": {
      status = chance(0.85) ? "online" : "offline";
      service_mode = chance(0.06);
      last_seen = status === "online"
        ? new Date(now.getTime() - randomRange(10, 40) * 60 * 1000)
        : new Date(now.getTime() - randomRange(3, 12) * 60 * 60 * 1000);
      break;
    }

    case "mixed":
    default: {
      status = chance(0.88) ? "online" : "offline";
      service_mode = chance(0.2);
      last_seen = status === "online"
        ? new Date(now.getTime() - randomRange(1, 30) * 60 * 1000)
        : new Date(now.getTime() - randomRange(1, 6) * 60 * 60 * 1000);
      break;
    }
  }

  return { status, service_mode, last_seen };
}

async function run() {
  const mongoUri = process.env.MONGO_URI;
  const dbName = process.env.MONGO_DB_NAME || "smartbin_dev";

  if (!mongoUri) {
    throw new Error("MONGO_URI is missing in environment");
  }

  await mongoose.connect(mongoUri, { dbName });

  const binsCollection = mongoose.connection.collection("bins");

  for (let i = 0; i < BIN_PROFILES.length; i += 1) {
    const profile = BIN_PROFILES[i];
    const state = profileState(profile.pattern);
    const location = randomLocation(i + 1);

    const doc = {
      bin_id: profile.bin_id,
      status: state.status,
      service_mode: state.service_mode,
      last_seen: state.last_seen,
      location,
      zone: profile.zone,
      synthetic_profile: profile.pattern
    };

    await binsCollection.updateOne(
      { bin_id: profile.bin_id },
      { $setOnInsert: doc },
      { upsert: true }
    );
  }

  console.log(`Synthetic bins upsert complete in '${dbName}.bins' (existing bins preserved).`);
  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error("Synthetic bin generation failed:", error.message);
  try {
    await mongoose.disconnect();
  } catch (_) {
    // no-op
  }
  process.exit(1);
});
