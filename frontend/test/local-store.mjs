import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { createApp } from "../../backend/src/app.js";

export async function startStore(t, config) {
  const host = "127.0.0.1";
  const socket = createServer().listen(0, host);
  await once(socket, "listening");
  const port = String(socket.address().port);
  const site = "http://" + host + ":" + port;
  const api = createApp({ ...config, frontendOrigin: site, frontendOrigins: [site] }).listen(0, host);
  await once(api, "listening");
  const requestCounts = new Map();
  api.prependListener("request", req => requestCounts.set(req.url, (requestCounts.get(req.url) ?? 0) + 1));
  t.after(() => api.close());
  const apiUrl = "http://" + host + ":" + api.address().port + "/api";
  const launch = (...args) => spawn(process.execPath, ["node_modules/next/dist/bin/next", ...args], {
    windowsHide: true, stdio: "inherit",
    env: {
      ...process.env, NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_API_BASE_URL: apiUrl,
      NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION: "purecap-smoke-verification",
      NEXT_PUBLIC_GA_MEASUREMENT_ID: "G-TEST1234",
      NEXT_PUBLIC_SITE_URL: site, BACKEND_API_URL: apiUrl, NEXT_PUBLIC_DEMO_CATALOG: "false",
    },
  });
  try {
    const build = launch("build");
    t.after(() => { if (build.exitCode === null) build.kill(); });
    assert.equal((await once(build, "exit"))[0], 0);
  } finally {
    socket.close();
  }
  const server = launch("start", "-H", host, "-p", port);
  const stop = async () => {
    if (server.exitCode !== null || server.signalCode) return;
    const closed = once(server, "exit");
    server.kill();
    await closed;
  };
  t.after(stop);
  for (let i = 0; i < 80 && server.exitCode === null; i++) {
    if ((await fetch(site + "/robots.txt").catch(() => null))?.ok) break;
    await sleep(250);
  }
  return { site, apiUrl, stop, requestCounts };
}
