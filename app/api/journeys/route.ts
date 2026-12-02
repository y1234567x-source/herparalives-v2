import { z } from "zod";
import { storyCatalog } from "@/content/stories/catalog";
import { partitionJourneys } from "@/lib/local-library";
import { currentSession, supabaseKey } from "@/server/auth";
import { sameOrigin } from "@/server/request-origin";

const bodySchema = z.object({
  userId: z.string().uuid(),
  records: z.array(z.unknown()).max(100),
  recoveryVersion: z.literal(1).optional(),
});
export async function POST(request: Request) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const raw = await request.text();
  if (raw.length > 512000) return new Response(null, { status: 413 });
  const parsed = bodySchema.safeParse(
    await Promise.resolve()
      .then(() => JSON.parse(raw))
      .catch(() => null),
  );
  if (!parsed.success)
    return Response.json({ message: "存档同步请求无效。" }, { status: 400 });
  try {
    const session = await currentSession();
    if (!session || session.userId !== parsed.data.userId)
      return Response.json(
        { message: "账号状态已变化，请刷新页面后再同步。" },
        { status: 401 },
      );
    const stories = storyCatalog.map(({ story }) => story);
    const incoming = partitionJourneys(parsed.data.records, stories);
    // An older tab would drop rejected records when replacing its local cache.
    if (incoming.rejected.length && parsed.data.recoveryVersion !== 1)
      return Response.json({ message: "旧页面无法安全同步这些存档，请刷新后再试。" }, { status: 400 });
    const response = await fetch(
      process.env.SUPABASE_URL!.replace(/\/$/, "") +
        "/rest/v1/rpc/sync_journeys",
      {
        method: "POST",
        headers: {
          apikey: supabaseKey(),
          Authorization: "Bearer " + session.accessToken,
          "content-type": "application/json",
        },
        body: JSON.stringify({ records: incoming.records }),
        cache: "no-store",
        signal: AbortSignal.timeout(12000),
      },
    );
    if (!response.ok)
      return Response.json(
        { message: "云端暂时不可用，记录仍保存在本机。" },
        { status: 502 },
      );
    const rowSchema = z.object({
      id: z.string(),
      story_id: z.string(),
      choice_ids: z.array(z.string()),
      updated_at: z.string().datetime({ offset: true }),
    });
    const rows = z.array(z.unknown()).parse(await response.json());
    const cloud = partitionJourneys(rows.map((row) => {
      const result = rowSchema.safeParse(row);
      if (!result.success) return null;
      const r = result.data;
      return { id: r.id, storyId: r.story_id, choiceIds: r.choice_ids, updatedAt: new Date(r.updated_at).toISOString() };
    }), stories);
    if (cloud.rejected.length && parsed.data.recoveryVersion !== 1)
      return Response.json({ message: "旧页面无法安全同步这些存档，请刷新后再试。" }, { status: 400 });
    return Response.json(
      {
        records: cloud.records,
        rejected: incoming.rejected,
        unavailableCloudCount: cloud.rejected.length,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return Response.json(
      { message: "同步未完成，记录仍保存在本机。" },
      { status: 502 },
    );
  }
}
