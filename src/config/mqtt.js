import mqtt from "mqtt";

let mqttClient;

const connectMQTT = () => {
  if (mqttClient) {
    return mqttClient;
  }

  const brokerUrl = process.env.MQTT_BROKER || "mqtt://broker.hivemq.com";

  mqttClient = mqtt.connect(brokerUrl, {
    reconnectPeriod: 3000,
    connectTimeout: 10000,
  });

  mqttClient.on("connect", () => {
    console.log(`MQTT connected to ${brokerUrl}`);
  });

  mqttClient.on("reconnect", () => {
    console.log("MQTT reconnecting...");
  });

  mqttClient.on("offline", () => {
    console.warn("MQTT client is offline");
  });

  mqttClient.on("close", () => {
    console.warn("MQTT connection closed");
  });

  mqttClient.on("disconnect", (packet) => {
    console.warn("MQTT disconnected:", packet?.reasonCode ?? "unknown");
  });

  mqttClient.on("error", (error) => {
    console.error("MQTT connection error:", error.message);
  });

  return mqttClient;
};

const getMQTTClient = () => mqttClient;

export { connectMQTT, getMQTTClient };
