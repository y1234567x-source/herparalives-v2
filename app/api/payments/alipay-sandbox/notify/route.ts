import { paidNotice, paymentFields } from "@/lib/alipay-sandbox";
import { sandboxConfig, settleSandboxOrder } from "@/server/alipay-sandbox";

export const runtime = "nodejs";
const reply = (body: string, status: number) => new Response(body, {
  status, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
});

export async function POST(request: Request) {
  try {
    const config = sandboxConfig(true);
    if (!config) return reply("failure", 404);
    if (!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(request.headers.get("content-type") ?? ""))
      return reply("failure", 415);
    if (Number(request.headers.get("content-length")) > 16384) return reply("failure", 413);
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 16384) return reply("failure", 413);
    const fields = paymentFields(raw);
    if (!fields?.sign || fields.sign_type !== "RSA2" || !config.client.checkNotifySignV2(fields))
      return reply("failure", 400);
    const notice = paidNotice(fields, config);
    if (!notice) return reply("failure", 400);
    if (config.preflight) return reply("failure", 503);
    const outcome = await settleSandboxOrder(notice);
    return outcome === "rejected" ? reply("failure", 400) : reply("success", 200);
  } catch {
    return reply("failure", 503);
  }
}
