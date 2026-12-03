import assert from "node:assert/strict";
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
const redeemedRequests = [];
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
  env: { ...process.env, VERCEL_ENV: "preview", FRAGMENT_REDEMPTION_ENABLED: "true", ALIPAY_SANDBOX_ENABLED: "false",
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
  const panel = page.getByRole("region", { name: "人生碎片兑换测试" });
  await panel.getByText("可用开启次数：0", { exact: true }).waitFor();
  assert.equal(await panel.getByText("1 枚", { exact: true }).count(), 5);
  await panel.getByRole("button", { name: "用碎片兑换一次" }).dblclick();
  await panel.getByText("这次兑换还未确认。", { exact: false }).waitFor();
  assert.equal(redeemedRequests.length, 1);
  await panel.getByRole("button", { name: "重试确认这次兑换" }).click();
  await panel.getByText("这次兑换已确认，不会重复扣碎片。", { exact: true }).waitFor();
  assert.match(await panel.innerText(), /可用开启次数：1/);
  assert.equal(await panel.getByText("0 枚", { exact: true }).count(), 5);
  assert.deepEqual(redeemedRequests, [[redeemedRequests[0][0], "redeemed"], [redeemedRequests[0][0], "duplicate"]]);
  assert.equal(await panel.getByRole("button", { name: "用碎片兑换一次" }).isDisabled(), true);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(overflow, false, "Mobile page must not scroll horizontally");
  const other = await browser.newContext();
  await other.addCookies([{ name: "herpara-access", value: "missing", url: base }]);
  const otherPage = await other.newPage();
  await otherPage.goto(base + "/personal-life");
  const otherPanel = otherPage.getByRole("region", { name: "人生碎片兑换测试" });
  await otherPanel.getByText(/可用开启次数：0.*还缺/).waitFor();
  assert.equal(await otherPanel.getByRole("button", { name: "用碎片兑换一次" }).isDisabled(), true);
  assert.deepEqual(trouble, []);
  console.log("A3 UI + isolated Postgres: mobile layout, real five-way debit, one credit, lost-response retry, and second account isolation passed.");
} finally {
  await browser?.close();
  app.kill();
  store.close();
  await db.close();
}
