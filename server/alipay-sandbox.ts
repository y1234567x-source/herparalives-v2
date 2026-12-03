import "server-only";
import { AlipaySdk } from "alipay-sdk";
import { z } from "zod";
import { SANDBOX_GATEWAY } from "@/lib/alipay-sandbox";
import { privateRest } from "./personal-reflection-store";

const order = z.object({
  id: z.uuid(), merchant_number: z.string().regex(/^HPL[0-9a-f]{32}$/u),
  amount_fen: z.number().int().min(1).max(100000), status: z.enum(["pending", "paid"]),
});

export function sandboxConfig(verifyOnly = false) {
  if (process.env.VERCEL_ENV === "production") return undefined;
  const preflight = process.env.ALIPAY_SANDBOX_PREFLIGHT_ONLY === "true";
  if (preflight ? !verifyOnly : process.env.ALIPAY_SANDBOX_ENABLED !== "true") return undefined;
  const appId = process.env.ALIPAY_SANDBOX_APP_ID?.trim() ?? "";
  const sellerId = process.env.ALIPAY_SANDBOX_SELLER_ID?.trim() ?? "";
  const privateKey = process.env.ALIPAY_SANDBOX_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  const alipayPublicKey = process.env.ALIPAY_SANDBOX_ALIPAY_PUBLIC_KEY?.replace(/\\n/g, "\n").trim();
  const amount = Number(process.env.ALIPAY_SANDBOX_PRICE_FEN);
  const origin = new URL(process.env.ALIPAY_SANDBOX_ORIGIN ?? "");
  if (!/^\d{12,32}$/u.test(appId) || !/^\d{12,32}$/u.test(sellerId) || !privateKey || !alipayPublicKey ||
      !Number.isInteger(amount) || amount < 1 || amount > 100000 ||
      origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" ||
      origin.search || origin.hash) throw new Error("Alipay sandbox configuration unavailable");
  const notifyPath = "/api/payments/alipay-sandbox/notify";
  const db = new URL(process.env.SUPABASE_URL ?? "");
  const configuredNotify = process.env.ALIPAY_SANDBOX_NOTIFY_URL?.trim();
  let notifyUrl = origin.origin + notifyPath;
  if (configuredNotify) {
    const url = new URL(configuredNotify);
    if (url.protocol !== "https:" || !/^[a-z0-9]+\.supabase\.co$/u.test(url.hostname) || url.origin !== db.origin ||
        url.username || url.password || url.search || url.hash || url.pathname !== "/functions/v1/alipay-sandbox-notify")
      throw new Error("Alipay sandbox notification URL unavailable");
    notifyUrl = url.href;
  } else if (db.origin !== "http://127.0.0.1:" + db.port || !db.port) {
    // Hosted previews should fail closed if a provider-accessible receiver is missing.
    throw new Error("Alipay sandbox notification URL is required");
  }
  return { appId, sellerId, amount, origin: origin.origin, notifyUrl, preflight,
    client: new AlipaySdk({ appId, privateKey, alipayPublicKey, keyType: "PKCS8", signType: "RSA2", gateway: SANDBOX_GATEWAY }) };
}

export async function createSandboxOrder(owner: string, requestId: string, amount: number) {
  const data = await privateRest("rpc/create_alipay_sandbox_order", "POST", {
    account_id: owner, client_request_id: requestId, cents: amount,
  });
  return order.parse(data);
}

export async function readSandboxOrder(owner: string, id: string) {
  const query = new URLSearchParams({ select: "id,merchant_number,amount_fen,status", user_id: "eq." + owner, id: "eq." + id, limit: "1" });
  return z.array(order).max(1).parse(await privateRest("alipay_sandbox_orders?" + query))[0];
}

export async function settleSandboxOrder(notice: { merchantNumber: string; tradeNumber: string; amountFen: number }) {
  const result = await privateRest("rpc/settle_alipay_sandbox_order", "POST", {
    merchant_no: notice.merchantNumber, provider_no: notice.tradeNumber, cents: notice.amountFen,
  });
  return z.enum(["paid", "duplicate", "rejected"]).parse(result);
}
