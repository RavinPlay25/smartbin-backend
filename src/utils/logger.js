export function log(type, message) {
  const time = new Date().toLocaleTimeString();
  console.log(`[${time}] [${type}] ${message}`);
}
