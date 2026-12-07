import { fragmentPilotEnabled } from "@/lib/fragment-pilot";
import { z } from "zod";
import { coachSchema, confirmedCreation, creationActionSchema, needsSafetySupport, profileSchema, redactFields, situationFeedback } from "@/lib/personal-creation";
import { normalizeCoachClarification } from "@/lib/personal-coach";
import { assemblePersonalStory, blueprintSchema, chapterOutputSchema, endingRequirements,
  GENERATION_VERSION, graphContract, validBlueprint, validChapter } from "@/lib/personal-generation";
import { currentSession } from "@/server/auth";
import { llmConfigured, storyModel } from "@/server/llm";
import { ASSESS_PROMPT, AUDIT_PROMPT, BLUEPRINT_PROMPT, CHAPTER_PROMPT, CLARIFY_PROMPT, PROFILE_PROMPT } from "@/server/personal-generation-prompts";
import { claimedJob, generationOverview, privateModel, publicJob, readGeneration, updateGeneration } from "@/server/personal-generation-store";
import { reflectionStoreConfigured } from "@/server/personal-reflection-store";
import { sandboxConfig } from "@/server/alipay-sandbox";
import { sameBrowserOrigin } from "@/server/request-origin";

export const maxDuration = 60;
const response = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = (message: string, status: number) => response({ message }, status);
const unavailable = () => fail("私人故事服务暂不可用。", 503);
const safety = () => fail("如果你或他人现在可能受到伤害，请先离开危险环境，联系当地紧急服务或可信任的人。你也可以寻求专业的线下支持。", 422);
const auditSchema = z.object({ ok: z.boolean(), issues: z.array(z.string().max(240)).max(8) });
const assessSchema = z.object({ ok: z.boolean(), missing: z.string().trim().max(160).default("") });
const errors: Record<string, [string, number]> = {
  eligibility: ["此账号尚未获得内测资格。", 403],
  credits: ["当前没有可用的生成资格。", 409],
  active: ["已有一段人生正在准备，请先回到原任务。", 409],
  missing: ["找不到这段私人故事。", 404],
  draft_limit: ["草稿已达上限，请先删除一个草稿。", 409],
};
function jobResult(result: Record<string, unknown>) {
  if (result.error === "busy") return response({ busy: true }, 202);
  const issue = typeof result.error === "string" && errors[result.error];
  if (issue) return fail(...issue);
  if (result.status === "cancelled") return response({ cancelled: true });
  return response({ job: publicJob(result) });
}

async function advance(userId: string, id: string) {
  const result = await updateGeneration(userId, id, "claim");
  if (result.error || result.status !== "running") return jobResult(result);
  const job = claimedJob(result);
  const change = (operation: string, payload: Record<string, unknown> = {}) =>
    updateGeneration(userId, id, operation, { ...payload, lease: job.lease }).then(jobResult);
  if (job.version !== GENERATION_VERSION) return change("defer");
  const options = { timeoutMs: 41000, maxTokens: 2800 };
  const creation = confirmedCreation(job.creation);
  try {
    if (job.stage === 0) {
      const out = await privateModel(userId, "blueprint", BLUEPRINT_PROMPT, {
        creation, graph: Array.from({ length: 5 }, (_, index) => graphContract(index)), endingRequirements,
      }, blueprintSchema, options);
      if (!out.ok) return change(out.error.code === "limited" ? "defer" : "failure");
      const blueprint = redactFields(out.data);
      return validBlueprint(blueprint) ? change("commit", { blueprint }) : change("failure");
    }

    const index = Math.floor((job.stage - 1) / 2);
    const graph = graphContract(index);
    const context = {
      creation, blueprint: job.blueprint, graph, chapterId: `chapter-${index + 1}`,
      earlierChapters: job.chapters.map(({ id, title, forks }) => ({
        id, title, forks: forks.map(({ id, echoes, options }) => ({
          id, echoes, options: options.map(({ id, text, outcome, sets }) => ({ id, text, outcome, sets })),
        })),
      })),
    };
    if (job.stage % 2 === 1) {
      const out = await privateModel(userId, "chapter", CHAPTER_PROMPT, { ...context, issues: job.issues },
        chapterOutputSchema, { ...options, model: storyModel(), maxTokens: 5800 });
      if (!out.ok) return change(out.error.code === "limited" ? "defer" : "failure");
      const candidate = redactFields(out.data);
      return validChapter(candidate, index) ? change("commit", { candidate }) : change("failure");
    }

    const out = await privateModel(userId, "audit", AUDIT_PROMPT, { ...context, chapter: job.candidate },
      auditSchema, { ...options, maxTokens: 500 });
    if (!out.ok) return change(out.error.code === "limited" ? "defer" : "failure");
    if (!out.data.ok || out.data.issues.length) return change("repair", { issues: redactFields(out.data.issues) });
    if (job.stage === 10 && job.blueprint && job.candidate) {
      const bundle = assemblePersonalStory(id, creation, job.blueprint, [...job.chapters, job.candidate]);
      return change("publish", { bundle });
    }
    return change("commit");
  } catch {
    return change("failure");
  }
}

export async function GET(request: Request) {
  try {
    const session = await currentSession();
    if (!session) return fail("请先登录账号。", 401);
    if (!reflectionStoreConfigured()) return unavailable();
    const id = new URL(request.url).searchParams.get("id");
    if (!id) {
      const modelAvailable = llmConfigured();
      let sandboxPriceFen: number | undefined;
      // Missing sandbox settings must not break the normal story entry.
      try { sandboxPriceFen = sandboxConfig()?.amount; } catch {}
      return response({ ...await generationOverview(session.userId), modelAvailable, sandboxPriceFen, fragmentPilot: fragmentPilotEnabled() });
    }
    if (!z.uuid().safeParse(id).success) return fail(...errors.missing);
    const job = await readGeneration(session.userId, id);
    return job ? response({ job: publicJob(job), ...(job.status === "draft" && { creation: confirmedCreation(job.creation) }) }) : fail(...errors.missing);
  } catch { return unavailable(); }
}

export async function POST(request: Request) {
  if (!sameBrowserOrigin(request)) return fail("请求来源无效。", 403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return fail("提交格式无效。", 415);
  try {
    const session = await currentSession();
    if (!session) return fail("请先登录账号。", 401);
    if (!reflectionStoreConfigured()) return unavailable();
    const text = await request.text();
    if (text.length > 14000) return fail("提交内容太长。", 413);
    const parsed = creationActionSchema.safeParse(JSON.parse(text));
    if (!parsed.success) return fail("请检查提交内容和授权。", 400);
    const userId = session.userId;
    const data = parsed.data;
    if (needsSafetySupport(data)) return safety();
    if (data.action === "assess") {
      if (!llmConfigured()) return fail("这会儿只能先按字数看看。", 503);
      const out = await privateModel(userId, "coach", ASSESS_PROMPT, redactFields({ situation: data.situation }), assessSchema,
        { timeoutMs: 15000, maxTokens: 180 });
      if (!out.ok) return fail("这会儿没能看清这段话，可以再补一两句具体的事。", out.error.code === "limited" ? 429 : 503);
      const value = out.data.ok || !situationFeedback(data.situation) ? { ok: true, missing: "" } : out.data;
      return response({ value: redactFields(value) });
    }
    if (data.action === "coach") {
      if (!llmConfigured()) return fail("这会儿还不能代为往下问，你可以自己写。", 503);
      const input = redactFields(data);
      const out = await privateModel(userId, "coach", CLARIFY_PROMPT, input, coachSchema, { timeoutMs: 18000, maxTokens: 500 });
      if (!out.ok) return fail(out.error.code === "limited" ? "这会儿问得太多了，请先自己写，或稍后再试。" : "这一问没有接住，你可以自己写，或再试一次。",
        out.error.code === "limited" ? 429 : 503);
      return response({ value: normalizeCoachClarification(redactFields(out.data), input.issue, input.answers) });
    }
    if (data.action === "profile") {
      if (!llmConfigured()) return fail("这会儿还不能代为往下问，你可以自己写。", 503);
      const input = redactFields(data);
      const out = await privateModel(userId, "profile", PROFILE_PROMPT, input, profileSchema, { timeoutMs: 25000, maxTokens: 950 });
      if (!out.ok) return fail(out.error.code === "limited" ? "这会儿问得太多了，请先自己写，或稍后再试。" : "这一问没有接住，你可以自己写，或再试一次。",
        out.error.code === "limited" ? 429 : 503);
      return response({ value: redactFields(out.data) });
    }
    if (data.action !== "draft" && data.action !== "cancel" && !llmConfigured()) return fail("故事这会儿还不能写成，请稍后再来。", 503);
    if (data.action === "advance" && "id" in data) return await advance(userId, data.id);
    if (!("id" in data)) return fail("提交内容无效。", 400);
    return jobResult(await updateGeneration(userId, data.id, data.action,
      "creation" in data ? { creation: confirmedCreation(data.creation), version: GENERATION_VERSION } : {}));
  } catch (error) {
    return error instanceof SyntaxError ? fail("提交内容无效。", 400) : unavailable();
  }
}
