import "server-only";
import { z } from "zod";
import { storyCatalog } from "@/content/stories/catalog";
import { eligibleFragments } from "@/lib/fragment-entitlements";
import { recordSchema } from "@/lib/local-library";
import { privateRest } from "./personal-reflection-store";
import { supabaseKey } from "./auth";

const balance = z.object({
  stability: z.number().int().nonnegative(), freedom: z.number().int().nonnegative(),
  achievement: z.number().int().nonnegative(), relationship: z.number().int().nonnegative(),
  self: z.number().int().nonnegative(),
});
const payload = z.object({
  status: z.enum(["balance", "redeemed", "duplicate", "insufficient"]),
  available: balance, remaining: z.number().int().nonnegative(),
});
const row = z.object({ id: z.string(), story_id: z.string(), choice_ids: z.array(z.string()), updated_at: z.string() });

export async function fragmentEntitlements(session: { userId: string; accessToken: string }, requestId?: string) {
  const { userId, accessToken } = session;
  const root = new URL(process.env.SUPABASE_URL ?? "");
  if (root.username || root.password || (root.protocol !== "https:" && !root.origin.startsWith("http://127.0.0.1:")))
    throw new Error("Journey store unavailable");
  // Refuse rather than silently calculate a wrong balance from an incomplete history.
  const limit = 501;
  const query = new URLSearchParams({
    select: "id,story_id,choice_ids,updated_at", user_id: "eq." + userId, order: "id.asc", limit: String(limit),
  });
  const response = await fetch(root.origin + "/rest/v1/journey_records?" + query, {
    headers: { apikey: supabaseKey(), Authorization: "Bearer " + accessToken, Prefer: "count=exact" },
    cache: "no-store", signal: AbortSignal.timeout(8500),
  });
  if (!response.ok) throw new Error("Journey store unavailable");
  const count = response.headers.get("Content-Range")?.match(/\/(\d+)$/)?.[1];
  if (count === undefined) throw new Error("Missing history count");
  if (Number(count) >= limit) return { status: "history_limit" as const };
  const entries = z.array(z.unknown()).parse(await response.json());
  if (entries.length !== Number(count)) throw new Error("Incomplete history");
  const records = entries.flatMap((entry) => {
    const result = row.safeParse(entry);
    if (!result.success) return [];
    const data = result.data;
    const ms = Date.parse(data.updated_at);
    if (!Number.isFinite(ms)) return [];
    const record = recordSchema.safeParse({
      id: data.id, storyId: data.story_id, choiceIds: data.choice_ids, updatedAt: new Date(ms).toISOString(),
    });
    return record.success ? [record.data] : [];
  });
  return payload.parse(await privateRest("rpc/fragment_entitlements", "POST", {
    account_id: userId,
    earned: eligibleFragments(records, storyCatalog.map(({ story }) => story)),
    request_id: requestId ?? null,
  }));
}
