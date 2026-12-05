import assert from "node:assert/strict";
import test from "node:test";
import { forwardSandboxNotice } from "../supabase/functions/alipay-sandbox-notify/relay.mjs";

const origin = "https://herparalives-a1-a4-sandbox-scarletts-projects-7ee3a5af.vercel.app";
const config = { origin, token: "test-only" };
const notice = "sign=fixture%2Babc%3D&sign_type=RSA2&total_amount=1.25";
const incoming = (body = notice, type = "application/x-www-form-urlencoded") => new Request(
  "https://isolated.example/functions/v1/alipay-sandbox-notify", { method: "POST", body, headers: { "Content-Type": type } });

test("forwards the exact bytes to the fixed receiver, never follows redirects", async () => {
  const r = await forwardSandboxNotice(incoming(), config, async (url, options) => {
    assert.equal(url, origin + "/api/payments/alipay-sandbox/notify");
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers["x-vercel-protection-bypass"], "test-only");
    assert.equal(new TextDecoder().decode(options.body), notice);
    return new Response("success");
  });
  assert.equal(r.status, 200);
  assert.equal(await r.text(), "success");
  const next = await forwardSandboxNotice(incoming(), config,
    async () => new Response(null, { status: 302, headers: { Location: "https://untrusted.example" } }));
  assert.equal(next.status, 503);
  assert.equal(await next.text(), "failure");
});
test("denies incorrect method, body size, missing signature or alternate target without forwarding", async () => {
  const never = () => assert.fail("must not forward");
  assert.equal((await forwardSandboxNotice(new Request(origin), config, never)).status, 405);
  assert.equal((await forwardSandboxNotice(incoming(notice, "text/plain"), config, never)).status, 415);
  assert.equal((await forwardSandboxNotice(incoming("s=" + "x".repeat(16_400)), config, never)).status, 413);
  assert.equal((await forwardSandboxNotice(incoming("trade_status=WAIT_BUYER_PAY"), config, never)).status, 400);
  assert.equal((await forwardSandboxNotice(incoming(), { ...config, origin: "https://untrusted.example" }, never)).status, 503);
});
