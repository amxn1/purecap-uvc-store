import { releaseExpiredReservations } from "./reservations.js";
import mongoose from "mongoose";
import { createApp } from "./app.js";
import { getConfig } from "./config.js";
import { ensureDbConnection } from "./db.js";

const config = getConfig();
mongoose.set("bufferCommands", false);
const app = createApp(config);
const server = app.listen(config.port, () => {
  console.info("API is listening", { port: config.port });
});

if (config.mongoUri) {
  try {
    await ensureDbConnection(config.mongoUri);
    console.info("MongoDB is connected.");
  } catch (error) {
    console.error("MongoDB did not connect. Database operations are unavailable.", { errorType: error.name });
  }
}

// Long-lived deployments also release holds during idle periods.
// Serverless deployments perform the same cleanup on availability reads.
const cleanup = config.mongoUri && setInterval(() => {
  releaseExpiredReservations().catch((error) => console.error("Reservation cleanup failed", { errorType: error.name }));
}, 60_000).unref();

function shutdown() {
  if (cleanup) clearInterval(cleanup);
  server.close(async () => {
    await mongoose.disconnect();
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
