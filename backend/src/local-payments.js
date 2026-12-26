// Persistent local test catalogue. Never connect this launcher to a production DB.
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import mongoose from "mongoose";
import { MongoMemoryReplSet, MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "./app.js";
import { getConfig, paymentsEnabled } from "./config.js";
import { ensureDbConnection } from "./db.js";
import { Inventory, Variant } from "./models/index.js";
import { releaseExpiredReservations } from "./reservations.js";

const config = getConfig();
const local = config.mongoUri.match(/^mongodb:\/\/purecap:([a-f0-9]{64})@127\.0\.0\.1:27189\/purecap_razorpay_test\?replicaSet=purecapTest$/);
if (config.production || process.env.RAZORPAY_TEST_ONLY !== "true" || !paymentsEnabled(config) || !local ||
    config.frontendOrigins.some((origin) => !["localhost", "127.0.0.1"].includes(new URL(origin).hostname))) {
  throw new Error("Expected local test-only configuration. See README for dev:payments.");
}

async function seedTestColors() {
  // Each model gets its standard finish plus three additional test-only SKUs.
  const variants = await Variant.find({ sku: { $in: [
    "PC-ONE-500-FOREST", "PC-PRO-750-SLATE", "PC-MINI-350-YELLOW", "PC-GO-500-ROSE",
  ] } }).lean();
  for (const base of variants) {
    if (base.sku === "PC-ONE-500-FOREST") {
      await Variant.updateOne({ _id: base._id }, { color: "Avocado Green", colorCode: "#89977d" });
    }
    for (const [color, colorCode] of [["Sandy Beige", "#e6d8c4"], ["Forest Black", "#373735"], ["Mint Breeze", "#b7d0b2"]]) {
      const sku = base.sku + "-" + colorCode.slice(1);
      const variant = await Variant.findOneAndUpdate({ sku }, { $setOnInsert: {
        productId: base.productId, capacityMl: base.capacityMl, pricePaise: base.pricePaise,
        sku, color, colorCode, status: "active",
      } }, { upsert: true, returnDocument: "after" });
      await Inventory.updateOne({ variantId: variant._id, lotCode: "TEST" },
        { $setOnInsert: { kind: "sellable", onHand: 8, status: "available" } }, { upsert: true });
    }
  }
}

const database = "purecap_razorpay_test";
const root = fileURLToPath(new URL("../../.purecap-test/", import.meta.url));
const dbPath = join(root, "data");
const keyfileLocation = join(root, "replica.key");
await mkdir(dbPath, { recursive: true, mode: 0o700 });
const fresh = (await readdir(dbPath)).length === 0;
if (fresh) {
  await writeFile(keyfileLocation, randomBytes(48).toString("base64"), { mode: 0o600, flag: "wx" })
    .catch((error) => { if (error.code !== "EEXIST") throw error; });
}
const keyfileContent = await readFile(keyfileLocation, "utf8");
const instance = { dbPath, port: 27189, ip: "127.0.0.1", portGeneration: false };
// Initialize replica membership and users only on the first run. Later launches
// open the already authenticated member without issuing replSetInitiate again.
const repl = fresh ? new MongoMemoryReplSet({
  instanceOpts: [instance],
  replSet: {
    name: "purecapTest", count: 1, ip: "127.0.0.1",
    auth: {
      enable: true, customRootPwd: randomBytes(32).toString("hex"),
      keyfileContent,
      extraUsers: [{ database, createUser: "purecap", pwd: local[1], roles: ["readWrite"] }],
    },
  },
}) : new MongoMemoryServer({
  instance: { ...instance, replSet: "purecapTest", keyfileLocation },
  auth: { enable: true, customRootPwd: randomBytes(32).toString("hex") },
});

let server;
let timer;
async function stop() {
  clearInterval(timer);
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await repl.stop();
}

try {
  await repl.start();
  if (new URL(repl.getUri()).port !== "27189") throw new Error("Test database port in use");
  // No admin account or real notifications in the test store.
  delete process.env.SEED_ADMIN_EMAIL;
  delete process.env.SEED_ADMIN_PASSWORD;
  await import("./seed.js");
  if (process.exitCode) throw new Error("Seed failed");
  await ensureDbConnection(config.mongoUri);
  await seedTestColors();
  // Optional local sign-in demos use the development console for one-time codes.
  const demoLogin = process.argv.includes("--demo-login");
  const app = createApp({ ...config, seedAdminEmail: "", seedAdminPassword: "", emailApiKey: "",
    authDelivery: demoLogin ? "console" : "disabled", consoleAuthDelivery: demoLogin, allowDemoCatalog: false });
  server = app.listen(config.port, "127.0.0.1");
  await once(server, "listening");
  timer = setInterval(() => releaseExpiredReservations().catch(() => console.error("Reservation cleanup failed")), 60000);
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  console.log("Razorpay TEST API ready on 127.0.0.1:%d. Test orders persist locally.", config.port);
} catch (error) {
  console.error("Test store startup failed:", error.name, error.code || "");
  await stop();
  process.exitCode = 1;
}
