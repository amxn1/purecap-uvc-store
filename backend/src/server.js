import mongoose from "mongoose";
import { createApp } from "./app.js";
import { getConfig } from "./config.js";

const config = getConfig();
mongoose.set("bufferCommands", false);
const app = createApp(config);
const server = app.listen(config.port, () => {
  console.info("API is listening", { port: config.port });
});

if (config.mongoUri) {
  try {
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5_000 });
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
