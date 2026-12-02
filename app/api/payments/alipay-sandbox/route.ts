import { z } from "zod";
import { SANDBOX_GATEWAY } from "@/lib/alipay-sandbox";
import { currentSession } from "@/server/auth";
import { sameBrowserOrigin } from "@/server/request-origin";
import { createSandboxOrder, readSandboxOrder, sandboxConfig } from "@/server/alipay-sandbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
});
const disabled = () => json({ message: "支付宝沙箱尚未开放。" }, 404);
const offline = () => json({ message: "支付宝沙箱暂不可用。" }, 503);
const createSchema = z.strictObject({ requestId: z.uuid() });

export async function GET(request: Request) {
  try {
    if (!sandboxConfig()) return disabled();
    const session = await currentSession();
    if (!session) return json({ message: "请先登录。" }, 401);
    const id = z.uuid().safeParse(new URL(request.url).searchParams.get("orderId"));
    if (!id.success) return json({ message: "订单编号无效。" }, 400);
    const order = await readSandboxOrder(session.userId, id.data);
    if (!order) return json({ message: "订单不存在。" }, 404);
    return json({ orderId: order.id, status: order.status, amountFen: order.amount_fen, environment: "sandbox" });
  } catch {
    return offline();
  }
}

export async function POST(request: Request) {
  if (!sameBrowserOrigin(request)) return json({ message: "无效的请求来源。" }, 403);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? ""))
    return json({ message: "需要 JSON 请求。" }, 415);
  if (Number(request.headers.get("content-length")) > 1024) return json({ message: "下单请求过长。" }, 413);
  let raw: unknown;
  try {
    const body = await request.text();
    if (new TextEncoder().encode(body).length > 1024) return json({ message: "下单请求过长。" }, 413);
    raw = JSON.parse(body);
  } catch { return json({ message: "下单请求格式无效。" }, 400); }
  const data = createSchema.safeParse(raw);
  if (!data.success) return json({ message: "下单请求格式无效。" }, 400);

  try {
    const config = sandboxConfig();
    if (!config) return disabled();
    const session = await currentSession();
    if (!session) return json({ message: "请先登录。" }, 401);
    const order = await createSandboxOrder(session.userId, data.data.requestId, config.amount);
    const summary = { orderId: order.id, status: order.status, amountFen: order.amount_fen, environment: "sandbox" };
    if (order.status === "paid") return json(summary);

    const checkout = new URL(config.client.pageExec("alipay.trade.page.pay", "GET", {
      notifyUrl: config.origin + "/api/payments/alipay-sandbox/notify",
      returnUrl: config.origin + "/personal-life?sandboxOrder=" + encodeURIComponent(order.id),
      bizContent: {
        out_trade_no: order.merchant_number, product_code: "FAST_INSTANT_TRADE_PAY",
        total_amount: (order.amount_fen / 100).toFixed(2), subject: "HerParaLives 沙箱：一次个人故事",
      },
    }));
    if (checkout.origin !== new URL(SANDBOX_GATEWAY).origin) throw new Error("Unexpected checkout origin");
    return json({ ...summary, checkoutUrl: checkout.href });
  } catch {
    return offline();
  }
}
