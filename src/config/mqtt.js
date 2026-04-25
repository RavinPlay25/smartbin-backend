import mqtt from "mqtt";
import { log } from "../utils/logger.js";

let mqttClient;

const connectMQTT = () => {
  if (mqttClient) {
    return mqttClient;
  }

  const brokerUrl = process.env.MQTT_BROKER || "mqtt://broker.hivemq.com";

  mqttClient = mqtt.connect(brokerUrl, {
    reconnectPeriod: 3000,
    connectTimeout: 10000
  });

  mqttClient.on("connect", () => {
    log("MQTT", `📡 Connected | ${brokerUrl}`);
  });

  mqttClient.on("reconnect", () => {
    log("MQTT", "📡 Reconnecting...");
  });

  mqttClient.on("offline", () => {
    log("MQTT", "📡 Client offline");
  });

  mqttClient.on("close", () => {
    log("MQTT", "📡 Connection closed");
  });

  mqttClient.on("disconnect", (packet) => {
    log("MQTT", `📡 Disconnected | reason: ${packet?.reasonCode ?? "unknown"}`);
  });

  mqttClient.on("error", (error) => {
    log("ERROR", `❗ ${error.message}`);
  });

  return mqttClient;
};

const getMQTTClient = () => mqttClient;

export { connectMQTT, getMQTTClient };
