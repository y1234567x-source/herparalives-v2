import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";

const preflight = process.argv.includes("--preflight");
const owner = "ba725388-d67a-4c88-88e4-94ade95245bc";
const other = "ba725388-d67a-4c88-88e4-94ade95245bd";
const id = "038f40fa-c6d0-4b62-9124-5b1df990362c";
const requestId = "9a6ca134-b450-449b-b74f-8744d1ef9c50";
const appId = "2021000000000000";
const seller = "2088000000000000";
const merchant = "HPL" + id.replaceAll("-", "");
const trade = "20261202000000012345";
const keys = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" } });
let status = "pending";
let settleCalls = 0;
let orderCalls = 0;
const mock = createServer(async (req, res) => {
  const send = (code, body) => {
    res.writeHead(code, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const o = { id, merchant_number: merchant, amount_fen: 125, status };
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/auth/v1/user") {
    if (req.headers.authorization === "Bearer user-a") return send(200, { id: owner });
    if (req.headers.authorization === "Bearer user-b") return send(200, { id: other });
    return send(401, {});
  }
  assert.equal(req.headers.apikey, "test-service-key");
  if (url.pathname === "/rest/v1/alipay_sandbox_orders") {
    assert.equal(url.searchParams.get("id"), "eq." + id);
    return send(200, url.searchParams.get("user_id") === "eq." + owner ? [o] : []);
  }
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  if (url.pathname === "/rest/v1/rpc/create_alipay_sandbox_order") {
    orderCalls++;
    assert.deepEqual(body, { account_id: owner, client_request_id: requestId, cents: 125 });
    return send(200, o);
  }
  if (url.pathname === "/rest/v1/rpc/settle_alipay_sandbox_order") {
    settleCalls++;
    assert.deepEqual(body, { merchant_no: merchant, provider_no: trade, cents: 125 });
    const previous = status;
    status = "paid";
    return send(200, previous === "paid" ? "duplicate" : "paid");
  }
  return send(404, {});
});
const bind = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
await bind(mock);
const spare = createServer(); await bind(spare); const port = spare.address().port;
await new Promise((resolve) => spare.close(resolve));
const base = "http://127.0.0.1:" + port;
const endpoint = base + "/api/payments/alipay-sandbox";
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  env: { ...process.env, VERCEL_ENV: "preview", ALIPAY_SANDBOX_ENABLED: preflight ? "false" : "true", ALIPAY_SANDBOX_PREFLIGHT_ONLY: String(preflight),
    ALIPAY_SANDBOX_APP_ID: appId, ALIPAY_SANDBOX_SELLER_ID: seller, ALIPAY_SANDBOX_PRIVATE_KEY: keys.privateKey,
    ALIPAY_SANDBOX_ALIPAY_PUBLIC_KEY: keys.publicKey, ALIPAY_SANDBOX_ORIGIN: "https://example.test",
    ALIPAY_SANDBOX_PRICE_FEN: "125", SUPABASE_URL: "http://127.0.0.1:" + mock.address().port,
    SUPABASE_PUBLISHABLE_KEY: "test-public-key", SUPABASE_PERSONAL_SECRET_KEY: "test-service-key" },
  stdio: "ignore",
});
const buy = (data) => fetch(endpoint, { method: "POST",
  headers: { cookie: "herpara-access=user-a", origin: base, "Content-Type": "application/json" }, body: JSON.stringify(data) });
const read = (user) => fetch(endpoint + "?orderId=" + id, { headers: user ? { cookie: "herpara-access=" + user } : {} });
const sendNotice = (data) => fetch(endpoint + "/notify", { method: "POST", body: new URLSearchParams(data) });
try {
  for (let attempt = 0; attempt < 80; attempt++) {
    try { if ((await fetch(base + "/api/auth/status")).ok) break; } catch {}
    if (attempt === 79) throw new Error("App did not start");
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const notice = { app_id: appId, seller_id: seller, trade_status: "TRADE_SUCCESS", total_amount: "1.25", out_trade_no: merchant, trade_no: trade };
  const canonical = Object.entries(notice).sort().map(([k, v]) => k + "=" + v).join("&");
  const sign = createSign("RSA-SHA256").update(canonical).sign(keys.privateKey, "base64");
  const params = { ...notice, sign_type: "RSA2", sign };
  if (preflight) {
    assert.equal((await buy({ requestId })).status, 404);
    assert.equal((await read("user-a")).status, 404);
    assert.equal((await sendNotice({ ...params, total_amount: "1.26" })).status, 400);
    const valid = await sendNotice(params);
    assert.equal(valid.status, 503);
    assert.equal(await valid.text(), "failure");
    assert.equal(orderCalls, 0);
    assert.equal(settleCalls, 0);
    assert.equal(status, "pending");
    console.log("A4 preflight HTTP: rejects bad signatures and never creates or settles an order.");
  } else {
  assert.equal((await read()).status, 401);
  assert.equal((await read("user-b")).status, 404);
  assert.equal((await buy({ requestId, price: 1 })).status, 400);
  const order = await buy({ requestId });
  assert.equal(order.status, 200);
  const payment = await order.json();
  assert.equal(payment.status, "pending");
  assert.equal(payment.amountFen, 125);
  assert.equal(new URL(payment.checkoutUrl).hostname, "openapi-sandbox.dl.alipaydev.com");
  assert.equal((await sendNotice({ ...params, total_amount: "1.26" })).status, 400);
  assert.equal(settleCalls, 0);
  assert.equal((await (await read("user-a")).json()).status, "pending");
  for (let i = 0; i < 2; i++) assert.equal(await (await sendNotice(params)).text(), "success");
  assert.equal((await (await read("user-a")).json()).status, "paid");
  assert.equal("checkoutUrl" in await (await buy({ requestId })).json(), false);
  console.log("A4 HTTP: order ownership, sandbox-only payment URL, signature verification, callback replay and paid status passed. No network payment initiated.");
  }
} finally {
  app.kill();
  mock.close();
}
