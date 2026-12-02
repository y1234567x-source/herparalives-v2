import "server-only";
import { z } from "zod";
import { profileSchema, type Profile } from "@/lib/profile-contract";
import { supabaseKey } from "./auth";

type OwnerSession = { userId: string; accessToken: string };

export async function accountProfile(session: OwnerSession, patch?: Profile): Promise<Profile> {
  const base = process.env.SUPABASE_URL?.replace(/\/$/u, "");
  if (!base || (!base.startsWith("https://") && !base.startsWith("http://127.0.0.1:")))
    throw new Error("Profile store not configured");
  const query = new URLSearchParams({ select: "nickname" });
  if (patch) query.set("on_conflict", "user_id");
  else {
    query.set("user_id", "eq." + session.userId);
    query.set("limit", "1");
  }
  const response = await fetch(base + "/rest/v1/user_profiles?" + query, {
    method: patch ? "POST" : "GET",
    headers: {
      apikey: supabaseKey(),
      Authorization: "Bearer " + session.accessToken,
      ...(patch ? {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=representation",
      } : {}),
    },
    ...(patch ? { body: JSON.stringify({ user_id: session.userId, nickname: patch.nickname }) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Profile store unavailable");
  const rows = z.array(profileSchema).max(1).parse(await response.json());
  if (patch && !rows[0]) throw new Error("Profile update not confirmed");
  return rows[0] ?? { nickname: null };
}
