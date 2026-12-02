import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import test from "node:test";
import { AlipaySdk } from "alipay-sdk";
import { amountFen, paidNotice, paymentFields, SANDBOX_GATEWAY } from "./alipay-sandbox.ts";

const cfg = { appId: "2021000000000000", sellerId: "2088000000000000" };
const notice = {
  app_id: cfg.appId, seller_id: cfg.sellerId, trade_status: "TRADE_SUCCESS",
  out_trade_no: "HPLaabbccdd123412341234aabbccddeeff", trade_no: "20261202000000000000",
  total_amount: "1.25",
};

test("strict decimal parsing, merchant checks and duplicate form keys", () => {
  assert.equal(amountFen("999.99"), 99999);
  assert.equal(amountFen("0.1"), 10);
  for (const bad of ["0", "1.001", "-1", "1e2", "1."]) assert.equal(amountFen(bad), undefined);
  assert.equal(paymentFields("app_id=one&app_id=two"), undefined);
  assert.equal(paymentFields("__proto__=altered"), undefined);
  assert.equal(paidNotice({ ...notice, seller_id: "other" }, cfg), undefined);
  assert.equal(paidNotice({ ...notice, app_id: "other" }, cfg), undefined);
  assert.equal(paidNotice({ ...notice, trade_status: "WAIT_BUYER_PAY" }, cfg), undefined);
  assert.deepEqual(paidNotice(notice, cfg), {
    merchantNumber: notice.out_trade_no, tradeNumber: notice.trade_no, amountFen: 125,
  });
});

test("official Node SDK signs a sandbox checkout URL and verifies a signed callback fixture", () => {
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  const client = new AlipaySdk({ appId: cfg.appId, privateKey: keys.privateKey,
    alipayPublicKey: keys.publicKey, gateway: SANDBOX_GATEWAY, signType: "RSA2", keyType: "PKCS8" });
  const link = new URL(client.pageExec("alipay.trade.page.pay", "GET", {
    notifyUrl: "https://example.test/api/notify", returnUrl: "https://example.test/return",
    bizContent: { product_code: "FAST_INSTANT_TRADE_PAY", out_trade_no: notice.out_trade_no, total_amount: "1.25", subject: "sandbox" },
  }));
  assert.equal(link.origin, new URL(SANDBOX_GATEWAY).origin);
  assert.equal(link.searchParams.get("method"), "alipay.trade.page.pay");
  assert.ok(link.searchParams.get("sign"));
  const message = Object.entries(notice).sort().map(([k,v]) => k + "=" + v).join("&");
  const sign = createSign("RSA-SHA256").update(message).sign(keys.privateKey, "base64");
  const raw = new URLSearchParams({ ...notice, sign, sign_type: "RSA2" }).toString();
  const fields = paymentFields(raw)!;
  assert.equal(client.checkNotifySignV2(fields), true);
  assert.equal(client.checkNotifySignV2({ ...fields, total_amount: "1.26" }), false);
});
