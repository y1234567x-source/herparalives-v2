import { z } from "zod";
import { currentSession } from "@/server/auth";
import { sameBrowserOrigin } from "@/server/request-origin";
import { fragmentEntitlements } from "@/server/fragment-entitlements";

export const dynamic = "force-dynamic";
const json = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
});
const requestSchema = z.strictObject({ requestId: z.uuid() });

function enabled() {
  // Pilot only: current public journey syncing is not an authoritative award log.
  return process.env.FRAGMENT_REDEMPTION_ENABLED === "true" && process.env.VERCEL_ENV !== "production";
}

async function handle(requestId?: string) {
  if (!enabled()) return json({ message: "碎片兑换暂未开放。" }, 404);
  try {
    const session = await currentSession();
    if (!session) return json({ message: "请先登录账号。" }, 401);
    const value = await fragmentEntitlements(session, requestId);
    if (value.status === "history_limit") return json({ message: "故事记录较多，请暂缓兑换。" }, 409);
    return json(value, value.status === "insufficient" ? 409 : 200);
  } catch {
    return json({ message: "暂时无法读取或兑换权益，请稍后再试。" }, 503);
  }
}

export function GET() {
  return handle();
}

export async function POST(request: Request) {
  if (!enabled()) return json({ message: "碎片兑换暂未开放。" }, 404);
  if (!sameBrowserOrigin(request)) return json({ message: "无效的请求来源。" }, 403);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? ""))
    return json({ message: "需要 JSON 请求。" }, 415);
  if (Number(request.headers.get("content-length")) > 1024)
    return json({ message: "兑换请求过长。" }, 413);
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 1024) return json({ message: "兑换请求过长。" }, 413);
    const data = requestSchema.safeParse(JSON.parse(raw));
    if (data.success) return handle(data.data.requestId);
  } catch { /* Invalid body. */ }
  return json({ message: "兑换请求格式无效。" }, 400);
}
