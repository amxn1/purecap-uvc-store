import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFile, stat, writeFile } from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";
import mongoose from "mongoose";
import { AuthChallenge, RefreshSession, User } from "../src/models/index.js";
import "../src/insights.js";

const { MongoClient, BSON } = mongoose.mongo;
const magic = Buffer.from("PCDB01");
const limit = 64 * 1024 * 1024;
const excluded = new Set([AuthChallenge.collection.name, RefreshSession.collection.name, "testcheckouts", "authwindows"]);
const allowed = new Set(Object.values(mongoose.models).map(model => model.collection.name)
  .filter(name => !excluded.has(name)));

function check(condition, message) {
  if (!condition) throw new Error(message);
}

async function withDatabase(uri, action) {
  check(uri, "A dedicated database URI is required.");
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    return await action(client.db(), client);
  } finally {
    await client.close();
  }
}

async function snapshot(db, client) {
  const names = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map(c => c.name).filter(name => allowed.has(name));
  check(names.includes(User.collection.name), "Expected PureCap users collection.");
  const collections = [];
  let size = 0;
  // A single snapshot session keeps orders and stock at the same point in time.
  await client.withSession({ snapshot: true }, async session => {
    for (const name of names) {
      const collection = db.collection(name);
      const indexes = (await collection.indexes()).filter(i => i.name !== "_id_")
        .map(({ v, ns, ...index }) => index);
      const documents = [];
      for await (const raw of collection.find({}, { session, raw: true })) {
        size += raw.length;
        check(size <= limit, "Database exceeds the small-store archive limit.");
        documents.push(Buffer.from(raw));
      }
      collections.push({ name, indexes, documents });
    }
  });
  const archive = { source: db.databaseName, createdAt: new Date(), collections };
  const bytes = BSON.calculateObjectSize(archive);
  check(bytes <= limit, "Archive exceeds 64 MiB. Use managed snapshots.");
  return BSON.serialize(archive, { minInternalBufferSize: bytes });
}

function encrypt(data, key) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(magic);
  const payload = cipher.update(gzipSync(data));
  return Buffer.concat([magic, nonce, payload, cipher.final(), cipher.getAuthTag()]);
}

async function readArchive(file, key) {
  check((await stat(file)).size < limit + 1024 * 1024, "Archive too large.");
  const data = await readFile(file);
  check(data.subarray(0, magic.length).equals(magic), "Unknown archive format.");
  const start = magic.length + 12;
  const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(magic.length, start));
  decipher.setAAD(magic);
  decipher.setAuthTag(data.subarray(-16));
  const verified = Buffer.concat([decipher.update(data.subarray(start, -16)), decipher.final()]);
  const archive = BSON.deserialize(gunzipSync(verified, { maxOutputLength: limit }), { promoteBuffers: true });
  check(typeof archive.source === "string" && archive.source.length > 0 &&
    archive.createdAt instanceof Date && Number.isFinite(archive.createdAt.getTime()) &&
    Array.isArray(archive.collections), "Invalid backup metadata.");
  const seen = new Set();
  for (const entry of archive.collections) {
    check(entry && allowed.has(entry.name) && !seen.has(entry.name) &&
      Array.isArray(entry.documents) && Array.isArray(entry.indexes), "Invalid collection in backup.");
    seen.add(entry.name);
    const indexes = new Set();
    for (const index of entry.indexes) {
      check(index && typeof index.name === "string" && index.name && !indexes.has(index.name) &&
        index.name !== "_id_" && index.key && typeof index.key === "object" &&
        !Array.isArray(index.key) && Object.keys(index.key).length > 0, "Invalid index in backup.");
      indexes.add(index.name);
    }
    for (const raw of entry.documents) {
      check(Buffer.isBuffer(raw) && Object.hasOwn(BSON.deserialize(raw), "_id"), "Invalid document in backup.");
    }
  }
  check(seen.has(User.collection.name), "Backup is missing users.");
  return archive;
}

async function restore(db, archive) {
  check(/^purecap_restore_[a-z0-9_]+$/.test(db.databaseName) && db.databaseName !== archive.source,
    "Restore requires a separate purecap_restore_ database.");
  check(!(await db.listCollections().hasNext()), "Restore destination must be empty.");
  for (const { name, indexes, documents } of archive.collections) {
    const collection = await db.createCollection(name);
    if (indexes.length) await collection.createIndexes(indexes);
    for (let i = 0; i < documents.length; i += 500) {
      const batch = documents.slice(i, i + 500).map(raw => BSON.deserialize(raw, { promoteValues: false }));
      await collection.insertMany(batch);
    }
    check(await collection.countDocuments() === documents.length, "Restored count mismatch.");
  }
}

export async function runDatabaseCommand(command, file, env) {
  check(["backup", "verify", "restore"].includes(command) && file?.endsWith(".pcbackup"),
    "Specify backup, verify or restore and a .pcbackup file.");
  const key = Buffer.from(env.BACKUP_KEY_BASE64 || "", "base64");
  check(key.length === 32, "Supply a 32-byte BACKUP_KEY_BASE64.");
  if (command === "backup") {
    const data = await withDatabase(env.BACKUP_MONGODB_URI, snapshot);
    await writeFile(file, encrypt(data, key), { flag: "wx", mode: 0o600 });
  }
  const archive = await readArchive(file, key);
  if (command === "restore") {
    await withDatabase(env.RESTORE_MONGODB_URI, db => restore(db, archive));
  }
  return { createdAt: archive.createdAt, collections: archive.collections.length,
    records: archive.collections.reduce((sum, c) => sum + c.documents.length, 0) };
}

if (import.meta.main) {
  try {
    console.log(await runDatabaseCommand(process.argv[2], process.argv[3], process.env));
  } catch (error) {
    // Driver errors can contain connection details or customer data.
    console.error("Database operation failed. Check the file, key, access and target database.", error.name, error.code ?? "");
    process.exitCode = 1;
  }
}
