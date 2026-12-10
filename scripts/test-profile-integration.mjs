// Runs the built app with a local fake Auth and Data API. No live user data.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";

const users = new Map([
  ["Bearer user-a", "ba725388-d67a-4c88-88e4-94ade95245bc"],
  ["Bearer user-b", "ba725388-d67a-4c88-88e4-94ade95245bd"],
]);
const profiles = new Map();
let upstreamUnavailable = false;
const bind = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const mock = createServer(async (request, response) => {
  const reply = (status, body) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };
  const id = users.get(request.headers.authorization);
  if (!id) return reply(401, {});
  const url = new URL(request.url, "http://127.0.0.1");
  if (url.pathname === "/auth/v1/user") return reply(200, { id });
  if (url.pathname !== "/rest/v1/user_profiles") return reply(404, {});
  if (upstreamUnavailable) return reply(503, { message: "Private upstream details" });
  assert.equal(url.searchParams.get("select"), "nickname");
  if (request.method === "GET") {
    assert.equal(url.searchParams.get("user_id"), "eq." + id);
    return reply(200, profiles.has(id) ? [{ nickname: profiles.get(id) }] : []);
  }
  let raw = "";
  for await (const chunk of request) raw += chunk;
  const body = JSON.parse(raw);
  assert.deepEqual(Object.keys(body).sort(), ["nickname", "user_id"]);
  assert.equal(body.user_id, id);
  assert.equal(url.searchParams.get("on_conflict"), "user_id");
  assert.match(request.headers.prefer, /resolution=merge-duplicates/);
  profiles.set(id, body.nickname);
  return reply(201, [{ nickname: body.nickname }]);
});
await bind(mock);
const spare = createServer();
await bind(spare);
const port = spare.address().port;
await new Promise((resolve) => spare.close(resolve));
const base = "http://127.0.0.1:" + port;
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1",
    SUPABASE_URL: "http://127.0.0.1:" + mock.address().port, SUPABASE_PUBLISHABLE_KEY: "test-public-key" },
  stdio: ["ignore", "pipe", "pipe"],
});
let logs = "";
child.stdout.on("data", (chunk) => { logs += chunk; });
child.stderr.on("data", (chunk) => { logs += chunk; });

const read = (user) => fetch(base + "/api/profile", { headers: user ? { cookie: "herpara-access=" + user } : {} });
const patch = (user, body, origin = base) => fetch(base + "/api/profile", {
  method: "PATCH",
  headers: { "Content-Type": "application/json", ...(user ? { cookie: "herpara-access=" + user } : {}), origin },
  body: JSON.stringify(body),
});
try {
  for (let attempt = 0; attempt < 80; attempt++) {
    try { if ((await fetch(base + "/api/auth/status")).ok) break; } catch { /* starting */ }
    if (attempt === 79) throw new Error("App did not start: " + logs);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.equal((await read()).status, 401);
  assert.equal((await patch(undefined, { nickname: "游客" })).status, 401);
  const first = await read("user-a");
  assert.equal(first.status, 200);
  assert.match(first.headers.get("cache-control"), /no-store/);
  assert.deepEqual(await first.json(), { profile: { nickname: null } });
  assert.equal((await patch("user-a", { nickname: "x" }, "https://example.com")).status, 403);
  assert.equal((await patch("user-a", { nickname: "x", userId: "user-b" })).status, 400);
  assert.equal((await patch("user-a", { nickname: "x".repeat(3000) })).status, 413);
  const updated = await patch("user-a", { nickname: "  栖光  " });
  assert.equal(updated.status, 200);
  assert.deepEqual(await updated.json(), { profile: { nickname: "栖光" } });
  assert.deepEqual(await (await read("user-b")).json(), { profile: { nickname: null } });
  assert.deepEqual(await (await read("user-a")).json(), { profile: { nickname: "栖光" } });
  assert.deepEqual(await (await patch("user-a", { nickname: null })).json(), { profile: { nickname: null } });
  upstreamUnavailable = true;
  assert.deepEqual(await (await read("user-a")).json(), { message: "资料服务暂不可用，请稍后再试。" });
  console.log("Profile HTTP integration passed: guest denial, CSRF, owner-only data, set/clear and upstream error handling.");
} finally {
  child.kill();
  mock.close();
}
