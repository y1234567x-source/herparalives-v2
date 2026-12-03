import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { sampleStory } from "../content/stories/sample.ts";
import { eligibleFragments } from "../lib/fragment-entitlements.ts";

const requireFixture = createRequire(resolve(process.env.HPL_TEST_TOOLS ?? ".", "package.json"));
const { PGlite } = requireFixture("@electric-sql/pglite");
const { chromium } = requireFixture("playwright");
const db = new PGlite();
const mode = process.argv[2] ?? "both";
assert.ok(["both", "pay-only", "fragment-only", "neither"].includes(mode));
const fragmentEnabled = ["both", "fragment-only"].includes(mode);
const paymentEnabled = ["both", "pay-only"].includes(mode);
const appId = "2021000000000000", sellerId = "2088000000000000";
const keys = generateKeyPairSync("rsa", { modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" },
});
const account = "05522a0d-24ee-4b4d-a741-c1cedd4a88b0";
const missing = "1225b2eb-3d90-40f6-b49c-d190754d7b1c";
const auth = { complete: account, missing };
const makeRow = (id, choiceIds) => ({
  id, storyId: sampleStory.id, choiceIds, updatedAt: "2026-12-02T12:00:00.000Z",
});
let complete;
for (let candidate = 0; candidate < 3 ** sampleStory.chapters.length && !complete; candidate++) {
  const path = sampleStory.chapters.flatMap((chapter, i) =>
    chapter.forks.map((fork) => fork.options[Math.floor(candidate / 3 ** i) % 3].id));
  const row = makeRow("complete-fixture", path);
  if (Object.values(eligibleFragments([row], [sampleStory])).every((n) => n === 1)) complete = row;
}
assert.ok(complete, "Test path must earn exactly one of each of the five kinds");
const partial = makeRow("partial-fixture", complete.choiceIds.slice(0, 3));
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
`);
const migrations = new URL("../supabase/migrations/", import.meta.url);
for (const name of (await readdir(migrations)).filter((n) => n.endsWith(".sql")).sort()) {
  await db.exec(await readFile(new URL(name, migrations), "utf8"));
}
await db.exec(await readFile(new URL("../supabase/tests/fragment_redemptions.sql", import.meta.url), "utf8"));
for (const [owner, row] of [[account, complete], [missing, partial]]) {
  await db.query("insert into auth.users values ($1)", [owner]);
  await db.query("insert into journey_records(user_id,id,story_id,choice_ids,updated_at) values ($1,$2,$3,$4,$5)",
    [owner, row.id, row.storyId, row.choiceIds, row.updatedAt]);
}

let dropResponse = true;
let dropOrderResponse = true;
const redeemedRequests = [];
const checkoutRequests = [];
const trouble = [];
const store = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const roleKey = req.headers.apikey;
  const caller = auth[req.headers.authorization?.slice(7)];
  const fromQuery = url.searchParams.get("user_id")?.slice(3);
  function send(code, data, extra) { res.writeHead(code, { "content-type": "application/json", ...extra }); res.end(JSON.stringify(data)); }
  try {
    if (url.pathname === "/auth/v1/user") return caller ? send(200, { id: caller }) : send(401, {});
    const name = url.pathname.replace("/rest/v1/", "");
    if (name === "journey_records") {
      assert.equal(fromQuery, caller);
      assert.equal(roleKey, "test-publishable");
      const { rows } = await db.query("select id,story_id,choice_ids,updated_at from journey_records where user_id=$1", [caller]);
      return send(200, rows, { "Content-Range": rows.length ? "0-" + (rows.length - 1) + "/" + rows.length : "*/0" });
    }
    assert.equal(roleKey, "test-privileged");
    if (name === "rpc/fragment_entitlements") {
      const body = JSON.parse(await new Response(req).text());
      const { rows: [{ value }] } = await db.query("select fragment_entitlements($1,$2,$3) as value",
        [body.account_id, JSON.stringify(body.earned), body.request_id]);
      if (body.request_id) {
        redeemedRequests.push([body.request_id, value.status]);
        if (dropResponse) { dropResponse = false; return send(503, {}); }
      }
      return send(200, value);
    }
    if (name === "rpc/create_alipay_sandbox_order") {
      const p = JSON.parse(await new Response(req).text());
      const { rows: [{ value }] } = await db.query("select create_alipay_sandbox_order($1,$2,$3) as value",
        [p.account_id, p.client_request_id, p.cents]);
      checkoutRequests.push({ requestId: p.client_request_id, orderId: value.id });
      if (dropOrderResponse) { dropOrderResponse = false; return send(503, {}); }
      return send(200, value);
    }
    if (name === "rpc/settle_alipay_sandbox_order") {
      const p = JSON.parse(await new Response(req).text());
      return send(200, (await db.query("select settle_alipay_sandbox_order($1,$2,$3) as value",
        [p.merchant_no, p.provider_no, p.cents])).rows[0].value);
    }
    if (name === "alipay_sandbox_orders") {
      const id = url.searchParams.get("id").slice(3);
      return send(200, (await db.query("select id,merchant_number,amount_fen,status from alipay_sandbox_orders where id=$1 and user_id=$2", [id, fromQuery])).rows);
    }
    if (name === "personal_beta_credits") return send(200,
      (await db.query("select remaining from personal_beta_credits where user_id=$1", [fromQuery])).rows);
    if (["personal_stories", "personal_generation_jobs", "personal_journeys"].includes(name)) return send(200, []);
    return send(404, {});
  } catch (cause) { trouble.push(cause); send(500, {}); }
});
const bind = (server) => new Promise((done) => server.listen(0, "127.0.0.1", done));
await bind(store);
const spare = createServer(); await bind(spare);
const port = spare.address().port;
await new Promise((done) => spare.close(done));
const base = "http://127.0.0.1:" + port;
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
  env: { ...process.env, VERCEL_ENV: "preview", FRAGMENT_REDEMPTION_ENABLED: String(fragmentEnabled), ALIPAY_SANDBOX_ENABLED: String(paymentEnabled),
    ALIPAY_SANDBOX_PREFLIGHT_ONLY: "false", ALIPAY_SANDBOX_APP_ID: appId, ALIPAY_SANDBOX_SELLER_ID: sellerId,
    ALIPAY_SANDBOX_PRIVATE_KEY: keys.privateKey, ALIPAY_SANDBOX_ALIPAY_PUBLIC_KEY: keys.publicKey,
    ALIPAY_SANDBOX_PRICE_FEN: "1", ALIPAY_SANDBOX_ORIGIN: "https://example.test", ALIPAY_SANDBOX_NOTIFY_URL: "",
    SUPABASE_URL: "http://127.0.0.1:" + store.address().port,
    SUPABASE_PUBLISHABLE_KEY: "test-publishable", SUPABASE_PERSONAL_SECRET_KEY: "test-privileged" }, stdio: "ignore",
});
let browser;
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(base + "/personal-life")).ok) break; } catch {}
    assert.ok(i < 60, "Next.js did not start");
    await new Promise((done) => setTimeout(done, 250));
  }
  browser = await chromium.launch({
    ...(process.env.HPL_CHROMIUM ? { executablePath: process.env.HPL_CHROMIUM } : {}), args: ["--no-sandbox"],
  });
  const { width, height } = { width: 390, height: 844 };
  const first = await browser.newContext({ viewport: { width, height } });
  await first.addCookies([{ name: "herpara-access", value: "complete", url: base }]);
  const page = await first.newPage();
  await page.goto(base + "/personal-life");
  if (!fragmentEnabled) {
    await page.getByRole("button", { name:"创建我的故事", exact:true }).waitFor();
    if (paymentEnabled) {
      const card = page.getByRole("region",{name:"故事开启次数",exact:true});
      await card.locator('[aria-label="可用开启次数：0"]').waitFor();
      await card.getByRole("button",{name:"创建沙箱订单 · ¥0.01",exact:true}).waitFor();
      assert.equal(await card.getByRole("list",{name:"可兑换碎片余额"}).count(),0);
    } else {
      assert.equal(await page.getByRole("region",{name:"故事开启次数",exact:true}).count(),0);
      assert.equal(await page.getByRole("button",{name:/创建沙箱订单/}).count(),0);
    }
    assert.equal((await first.request.get(base + "/api/entitlements")).status(),404);
    assert.deepEqual(trouble, []);
    console.log("A3/A4 browser: " + mode + " configuration passed.");
  } else {
  const panel = page.getByRole("region", { name: "人生碎片兑换测试" });
  await panel.getByText("1 枚", { exact: true }).first().waitFor();
  await panel.locator('[aria-label="可用开启次数：0"]').waitFor();
  assert.equal(await panel.getByText("1 枚", { exact: true }).count(), 5);
  await panel.getByRole("button", { name: "用碎片兑换一次" }).dblclick();
  await panel.getByText("这次兑换还未确认。", { exact: false }).waitFor();
  assert.equal(redeemedRequests.length, 1);
  await panel.getByRole("button", { name: "重试确认这次兑换" }).click();
  await panel.getByText("这次兑换已确认，不会重复扣碎片。", { exact: true }).waitFor();
  await panel.locator('[aria-label="可用开启次数：1"]').waitFor();
  assert.equal(await panel.getByText("0 枚", { exact: true }).count(), 5);
  assert.deepEqual(redeemedRequests, [[redeemedRequests[0][0], "redeemed"], [redeemedRequests[0][0], "duplicate"]]);
  assert.equal(await panel.getByRole("button", { name: "用碎片兑换一次" }).count(), 0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(overflow, false, "Mobile page must not scroll horizontally");
  const other = await browser.newContext();
  await other.addCookies([{ name: "herpara-access", value: "missing", url: base }]);
  const otherPage = await other.newPage();
  await otherPage.goto(base + "/personal-life");
  const otherPanel = otherPage.getByRole("region", { name: "人生碎片兑换测试" });
  await otherPanel.getByText("0 枚", { exact: true }).first().waitFor();
  await otherPanel.locator('[aria-label="可用开启次数：0"]').waitFor();
  assert.equal(await otherPanel.getByRole("button", { name: "用碎片兑换一次" }).count(), 0);
  if (paymentEnabled) {
    const createOrder = panel.getByRole("button", { name: "创建沙箱订单 · ¥0.01", exact: true });
    const checkout = panel.getByRole("link", { name: /打开支付宝沙箱/ });
    const requestKey = "herpara-sandbox-request:sandbox-only-entry";
    const legacyRequestId = "843ae0e6-97cf-4c1e-8a37-e64f5740e4ea";
    await page.evaluate(({ key, id }) => sessionStorage.setItem(key, id), { key: requestKey, id: legacyRequestId });
    const openOrder = async () => {
      await checkout.waitFor();
      // Use the signed-order shape as a local fixture without visiting the gateway.
      const signedUrl = new URL(await checkout.getAttribute("href"));
      assert.equal(signedUrl.origin, "https://openapi-sandbox.dl.alipaydev.com");
      await panel.getByText("待付款确认", { exact: true }).waitFor();
      assert.equal(await createOrder.count(), 0);
      return {
        merchant: JSON.parse(signedUrl.searchParams.get("biz_content")).out_trade_no,
        id: new URL(signedUrl.searchParams.get("return_url")).searchParams.get("sandboxOrder"),
      };
    };
    const pay = async (order, tradeNo, expected) => {
      const fields = { app_id: appId, seller_id: sellerId, trade_status: "TRADE_SUCCESS",
        total_amount: "0.01", out_trade_no: order.merchant, trade_no: tradeNo };
      const signed = Object.entries(fields).sort().map(([k, v]) => k + "=" + v).join("&");
      const sign = createSign("RSA-SHA256").update(signed).sign(keys.privateKey, "base64");
      for (let i = 0; i < 2; i++) {
        const response = await fetch(base + "/api/payments/alipay-sandbox/notify", {
          method: "POST", body: new URLSearchParams({ ...fields, sign, sign_type: "RSA2" }),
        });
        assert.equal(response.status, 200);
        assert.equal(await response.text(), "success");
      }
      await panel.getByText("已到账 · +1 次", { exact: true }).waitFor();
      await panel.locator(`[aria-label="可用开启次数：${expected}"]`).waitFor();
      const credited = await db.query("select remaining from personal_beta_credits where user_id=$1", [account]);
      assert.deepEqual(credited.rows, [{ remaining: expected }]);
    };

    await createOrder.click();
    await panel.getByRole("alert").filter({ hasText: "暂时无法读取支付宝沙箱订单" }).waitFor();
    await createOrder.click();
    const firstOrder = await openOrder();
    assert.deepEqual(checkoutRequests, Array(2).fill({ requestId: legacyRequestId, orderId: firstOrder.id }));
    await panel.locator('[aria-label="可用开启次数：1"]').waitFor();
    const pendingKey = "herpara-sandbox-request:other-draft";
    const pendingValue = JSON.stringify({ requestId: "ac72a218-d056-4fa9-8658-1502039c988d",
      orderId: "3d23bd95-6609-40fc-a491-8ce3afff32b3" });
    await page.evaluate(({ key, value }) => sessionStorage.setItem(key, value), { key: pendingKey, value: pendingValue });
    const noOtherAccess = await other.request.get(base + "/api/payments/alipay-sandbox?orderId=" + firstOrder.id);
    assert.equal(noOtherAccess.status(), 404);
    let navigations = 0;
    page.on("framenavigated", (frame) => { if (frame === page.mainFrame()) navigations++; });
    await pay(firstOrder, "20261203000000000123", 2);
    assert.equal(checkoutRequests.length, 2, "Settlement must not open a new order");
    assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), requestKey), null);
    assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), pendingKey), pendingValue);

    await createOrder.click();
    const secondOrder = await openOrder();
    assert.notEqual(secondOrder.id, firstOrder.id);
    assert.notEqual(secondOrder.merchant, firstOrder.merchant);
    assert.equal(checkoutRequests.length, 3);
    assert.notEqual(checkoutRequests[2].requestId, legacyRequestId);
    assert.equal(checkoutRequests[2].orderId, secondOrder.id);
    await panel.locator('[aria-label="可用开启次数：2"]').waitFor();

    const oldReturn = await first.newPage();
    const oldKey = "herpara-sandbox-request:older-draft";
    const activeValue = JSON.stringify(checkoutRequests[2]);
    await oldReturn.addInitScript(({ entries }) => {
      for (const [key, value] of entries) sessionStorage.setItem(key, value);
    }, { entries: [[requestKey, activeValue], [oldKey, JSON.stringify(checkoutRequests[0])]] });
    await oldReturn.goto(base + "/personal-life?sandboxOrder=" + firstOrder.id);
    await oldReturn.getByText("已到账 · +1 次", { exact: true }).waitFor();
    assert.equal(await oldReturn.evaluate((key) => sessionStorage.getItem(key), oldKey), null);
    assert.equal(await oldReturn.evaluate((key) => sessionStorage.getItem(key), requestKey), activeValue);
    await oldReturn.close();

    await pay(secondOrder, "20261203000000000124", 3);
    assert.equal(navigations, 0, "Neither payment should reload the original page");
    assert.equal(checkoutRequests.length, 3);
    assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), pendingKey), pendingValue);

    const returnPage = await first.newPage();
    await returnPage.goto(base + "/personal-life?sandboxOrder=" + secondOrder.id);
    await returnPage.getByText("已到账 · +1 次", { exact: true }).waitFor();
    await returnPage.locator('[aria-label="可用开启次数：3"]').waitFor();
  } else {
    assert.equal(await panel.getByRole("button", { name: /创建沙箱订单/ }).count(), 0);
  }
  assert.deepEqual(trouble, []);
  console.log("A3/A4 browser + isolated Postgres: " + mode + " passed (auth, debit, duplicate retry, owner isolation, and shared credit display).");
  }
} finally {
  await browser?.close();
  app.kill();
  store.close();
  await db.close();
}
