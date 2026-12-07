import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { sampleStory } from "../content/stories/sample.ts";

const userId = "ba725388-d67a-4c88-88e4-94ade95245bc";
const options = sampleStory.chapters[0].forks.map((fork) => fork.options[0]);
let truncated = false;
const requestId = "a1da8f64-5471-4abe-9c4a-f22c9cb60be9";
const mock = createServer(async (req, res) => {
  const send = (code, value, extra) => {
    res.writeHead(code, { "content-type": "application/json", ...extra });
    res.end(JSON.stringify(value));
  };
  const path = new URL(req.url, "http://localhost");
  if (path.pathname === "/auth/v1/user") {
    return req.headers.authorization === "Bearer user-token" ? send(200, { id: userId }) : send(401, {});
  }
  if (path.pathname === "/rest/v1/journey_records") {
    assert.equal(path.searchParams.get("user_id"), "eq." + userId);
    assert.equal(req.headers.authorization, "Bearer user-token");
    assert.equal(req.headers.prefer, "count=exact");
    const records = ["a", "b"].map((id) => ({
      id, story_id: sampleStory.id, choice_ids: options.map((o) => o.id), updated_at: "2026-12-02T12:00:00+00:00",
    }));
    return send(200, records, { "Content-Range": truncated ? "0-1/501" : "0-1/2" });
  }
  if (path.pathname === "/rest/v1/rpc/fragment_entitlements") {
    assert.equal(req.headers.apikey, "test-service-key");
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const request = JSON.parse(raw);
    assert.equal(request.account_id, userId);
    assert.equal(Object.values(request.earned).reduce((n, e) => n + e, 0), 1);
    assert.ok(request.request_id === null || request.request_id === requestId);
    return send(200, { status: request.request_id ? "insufficient" : "balance", available: request.earned, remaining: 0 });
  }
  return send(404, {});
});
const bind = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
await bind(mock);
const spare = createServer(); await bind(spare); const port = spare.address().port;
await new Promise((resolve) => spare.close(resolve));
const base = "http://127.0.0.1:" + port;
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  env: { ...process.env, FRAGMENT_REDEMPTION_ENABLED: "true", VERCEL_ENV: "preview",
    SUPABASE_URL: "http://127.0.0.1:" + mock.address().port, SUPABASE_PUBLISHABLE_KEY: "test-public-key",
    SUPABASE_PERSONAL_SECRET_KEY: "test-service-key" }, stdio: "ignore",
});
const cookie = "herpara-access=user-token";
const post = (body, origin = base) => fetch(base + "/api/entitlements", {
  method: "POST", headers: { origin, cookie, "Content-Type": "application/json" }, body: JSON.stringify(body),
});
try {
  for (let attempt = 0; attempt < 80; attempt++) {
    try { if ((await fetch(base + "/api/auth/status")).ok) break; } catch {}
    if (attempt === 79) throw new Error("App did not start");
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.equal((await fetch(base + "/api/entitlements")).status, 401);
  const balance = await fetch(base + "/api/entitlements", { headers: { cookie } });
  assert.equal(balance.status, 200);
  assert.equal((await balance.json()).status, "balance");
  assert.equal((await post({ requestId }, "https://example.test")).status, 403);
  assert.equal((await post({ requestId, eligible: 5 })).status, 400);
  const low = await post({ requestId });
  assert.equal(low.status, 409);
  assert.equal((await low.json()).status, "insufficient");
  truncated = true;
  const history = await post({ requestId });
  assert.equal(history.status, 409);
  assert.match((await history.json()).message, /记录较多/);
  console.log("A3 HTTP: unauthenticated denial, origin, owner token, deduplication and bounded wallet passed.");
} finally {
  app.kill();
  mock.close();
}
