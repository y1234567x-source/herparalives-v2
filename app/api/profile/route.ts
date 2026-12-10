import { profileUpdateSchema, type Profile } from "@/lib/profile-contract";
import { authConfigured, currentSession } from "@/server/auth";
import { accountProfile } from "@/server/profile-store";
import { sameBrowserOrigin } from "@/server/request-origin";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const unavailable = () => json({ message: "资料服务暂不可用，请稍后再试。" }, 503);

async function handle(patch?: Profile) {
  if (!authConfigured()) return unavailable();
  try {
    const session = await currentSession();
    if (!session) return json({ message: "请先登录账号。" }, 401);
    return json({ profile: await accountProfile(session, patch) });
  } catch {
    return unavailable();
  }
}

export function GET() {
  return handle();
}

export async function PATCH(request: Request) {
  if (!sameBrowserOrigin(request)) return json({ message: "无效的请求来源。" }, 403);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? ""))
    return json({ message: "需要 JSON 请求。" }, 415);
  if (Number(request.headers.get("content-length")) > 2048)
    return json({ message: "资料请求过长。" }, 413);
  let data: unknown;
  try {
    const body = await request.text();
    if (new TextEncoder().encode(body).length > 2048)
      return json({ message: "资料请求过长。" }, 413);
    data = JSON.parse(body);
  } catch {
    return json({ message: "资料格式无效。" }, 400);
  }
  const parsed = profileUpdateSchema.safeParse(data);
  if (!parsed.success) return json({ message: "请输入不超过 24 个字符的昵称，或清空。" }, 400);
  return handle(parsed.data);
}
