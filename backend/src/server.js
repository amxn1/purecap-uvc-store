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

function shutdown() {
  server.close(async () => {
    await mongoose.disconnect();
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
