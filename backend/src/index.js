import { createApp } from "./app.js";
import { getConfig } from "./config.js";
import { ensureDbConnection } from "./db.js";

const config = getConfig();
const app = createApp(config);

if (config.mongoUri) {
  ensureDbConnection(config.mongoUri).catch(() => {});
}

export default app;
