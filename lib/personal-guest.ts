import { z } from "zod";
import { adaptPersonalPremise } from "./personal-coach.ts";
import { creationSchema, type Creation } from "./personal-creation.ts";
import { buildReflectionFacts, personalStorySchema, REFLECTION_VERSION, reflectionNoteSchema, validateReflection, type PersonalStory, type ReflectionNote } from "./personal-reflection.ts";
import { reflectionCases, testBundle } from "../scripts/fixtures/personal-reflection-cases.ts";

export const GUEST_STORAGE_KEY = "herpara-guest-personal-v1";

const journeySchema = z.object({
  id: z.uuid(),
  story_id: z.uuid(),
  choice_ids: z.array(z.string()).max(32),
  revision: z.number().int(),
  completed: z.boolean(),
  reflection: z.unknown(),
  reflection_version: z.number().nullable(),
  reflection_status: z.enum(["idle", "generating", "ready", "failed"]),
  reflection_started_at: z.string().nullable(),
  reflection_attempts: z.number(),
  reflection_note: reflectionNoteSchema.nullable(),
  intention: z.string().nullable(),
  last_reviewed: z.number().int(),
  last_feedback: z.number().int(),
  scene_index: z.number().int(),
  started: z.boolean(),
  reflection_consent: z.boolean(),
});

const jobSchema = z.object({
  id: z.uuid(),
  status: z.enum(["draft", "queued", "running", "failed", "ready", "cancelled"]),
  stage: z.number().int(),
  story_id: z.uuid().nullable(),
  lease_until: z.string().nullable(),
  creation: creationSchema.optional(),
});

const stateSchema = z.object({
  stories: z.array(z.object({ id: z.uuid(), bundle: personalStorySchema })).max(8),
  journeys: z.array(journeySchema).max(40),
  jobs: z.array(jobSchema).max(25),
});

export type GuestJourney = z.infer<typeof journeySchema>;
export type GuestState = z.infer<typeof stateSchema>;

export function emptyGuestState(): GuestState {
  return { stories: [], journeys: [], jobs: [] };
}

export function parseGuestState(raw: string | null): GuestState {
  if (!raw) return emptyGuestState();
  try {
    const parsed = stateSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : emptyGuestState();
  } catch {
    return emptyGuestState();
  }
}

export function readGuestState(): GuestState {
  if (typeof localStorage === "undefined") return emptyGuestState();
  try { return parseGuestState(localStorage.getItem(GUEST_STORAGE_KEY)); }
  catch { return emptyGuestState(); }
}

export function writeGuestState(state: GuestState) {
  localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(state));
}

export function hasGuestProgress(state: GuestState = readGuestState()) {
  return state.stories.length > 0 || state.journeys.length > 0 || state.jobs.some((job) => job.status !== "cancelled");
}

let memory: GuestState | undefined;

function current() {
  if (!memory) memory = readGuestState();
  return memory;
}

function commit(state: GuestState) {
  memory = state;
  if (typeof localStorage !== "undefined") writeGuestState(state);
  return state;
}

function fail(message: string): never {
  throw new Error(message);
}

function bundleOf(state: GuestState, storyId: string) {
  return state.stories.find((story) => story.id === storyId)?.bundle;
}

function replaceJourney(state: GuestState, journey: GuestJourney): GuestState {
  return { ...state, journeys: state.journeys.map((item) => item.id === journey.id ? journey : item) };
}

export function reflectionFor(bundle: PersonalStory, choiceIds: string[]) {
  const facts = buildReflectionFacts(bundle, choiceIds);
  const match = reflectionCases.find((item) => item.ids.length === choiceIds.length && item.ids.every((id, index) => id === choiceIds[index]));
  if (!match) return;
  return validateReflection(match.report, facts);
}

function listing(state: GuestState) {
  const currentJourney = state.journeys.find((journey) => !journey.completed) ?? state.journeys[0];
  const bundle = currentJourney && bundleOf(state, currentJourney.story_id);
  let resume;
  if (currentJourney && bundle) {
    let chapterIndex = 0;
    let forkIndex = 0;
    let chapterTitle = bundle.story.chapters[0]?.title ?? "";
    try {
      const facts = buildReflectionFacts(bundle, currentJourney.choice_ids);
      const position = facts.next;
      chapterIndex = position?.chapterIndex ?? Math.max(0, bundle.story.chapters.length - 1);
      forkIndex = position?.forkIndex ?? 0;
      chapterTitle = bundle.story.chapters[chapterIndex]?.title ?? chapterTitle;
    } catch { /* A damaged path still shows the story card. */ }
    const line = currentJourney.completed ? "已经读完" : !currentJourney.started ? "还没开始读" : "可以接着读";
    resume = {
      journeyId: currentJourney.id, storyId: currentJourney.story_id, name: bundle.story.card.name,
      title: bundle.story.card.tagline, chapterTitle, chapterIndex, forkIndex,
      chapterCount: bundle.story.chapters.length, completed: currentJourney.completed,
      started: currentJourney.started, line,
    };
  }
  return {
    stories: state.stories.map(({ id, bundle: item }) => ({ id, name: item.story.card.name, title: item.story.card.tagline })),
    journeys: state.journeys.map(({ id, story_id, completed, reflection_status }) => ({ id, story_id, completed, reflection_status })),
    ...(resume && { resume }),
  };
}

function blankJourney(storyId: string, awareness?: string): GuestJourney {
  return {
    id: crypto.randomUUID(),
    story_id: storyId,
    choice_ids: [],
    revision: 0,
    completed: false,
    reflection: null,
    reflection_version: null,
    reflection_status: "idle",
    reflection_started_at: null,
    reflection_attempts: 0,
    reflection_note: awareness ? { agreement: null, selectedPrompt: null, note: awareness.slice(0, 2000) } : null,
    intention: null,
    last_reviewed: 0,
    last_feedback: 0,
    scene_index: 0,
    started: false,
    reflection_consent: false,
  };
}

export function applyGuestLibrary(state: GuestState, body?: unknown, id?: string): { state: GuestState; data: unknown } {
  if (body === undefined) {
    if (!id) return { state, data: listing(state) };
    const journey = state.journeys.find((item) => item.id === id);
    const bundle = journey && bundleOf(state, journey.story_id);
    if (!journey || !bundle) fail("找不到这段私人旅程。");
    return { state, data: { journey, bundle } };
  }
  if (!body || typeof body !== "object") fail("请检查提交内容。");
  const action = body as Record<string, unknown>;
  if (action.action === "delete_story") {
    const storyId = String(action.storyId ?? "");
    return {
      state: {
        stories: state.stories.filter((story) => story.id !== storyId),
        journeys: state.journeys.filter((journey) => journey.story_id !== storyId),
        jobs: state.jobs.filter((job) => job.story_id !== storyId),
      },
      data: { deleted: true },
    };
  }
  if (action.action === "start") {
    const storyId = String(action.storyId ?? "");
    if (!bundleOf(state, storyId)) fail("找不到这段私人旅程。");
    const journey = blankJourney(storyId, typeof action.awareness === "string" ? action.awareness : undefined);
    return { state: { ...state, journeys: [journey, ...state.journeys].slice(0, 40) }, data: { id: journey.id } };
  }
  if (action.action === "intention") {
    const storyId = String(action.storyId ?? "");
    const story = state.stories.find((item) => item.id === storyId);
    const intention = typeof action.intention === "string" ? action.intention.trim() : "";
    if (!story || !intention) fail("找不到这段私人旅程。");
    const bundle = personalStorySchema.parse({
      ...story.bundle,
      intention,
      story: {
        ...story.bundle.story,
        card: { ...story.bundle.story.card, question: intention },
        situation: { ...story.bundle.story.situation, wants: intention },
      },
    });
    return {
      state: { ...state, stories: state.stories.map((item) => item.id === storyId ? { ...item, bundle } : item) },
      data: { intention, bundle },
    };
  }
  const journey = state.journeys.find((item) => item.id === action.journeyId);
  const bundle = journey && bundleOf(state, journey.story_id);
  if (!journey || !bundle) fail("找不到这段私人旅程。");
  if (action.action === "enter" || action.action === "scene" || action.action === "feedback") {
    if (action.action === "enter") {
      if (journey.started) return { state, data: { journey } };
      const next = { ...journey, started: true, reflection_consent: action.consent === true };
      return { state: replaceJourney(state, next), data: { journey: next } };
    }
    if (action.revision !== journey.revision) fail("存档已更新，请重新加载后继续。");
    if (action.action === "scene") {
      const index = Number(action.index);
      const position = buildReflectionFacts(bundle, journey.choice_ids).next;
      if (!position || index > position.fork.scenes.length) fail("这个场景暂不可读。");
      if (index <= journey.scene_index) return { state, data: { journey } };
      const next = { ...journey, scene_index: index };
      return { state: replaceJourney(state, next), data: { journey: next } };
    }
    const next = { ...journey, last_feedback: journey.revision };
    return { state: replaceJourney(state, next), data: { journey: next } };
  }
  if (action.action === "review") {
    const facts = buildReflectionFacts(bundle, journey.choice_ids);
    const boundary = facts.points.at(-1);
    if (action.revision !== journey.revision || boundary?.id === "start" ||
        boundary?.id !== facts.steps.at(-1)?.chapterId ||
        facts.next?.chapterIndex === bundle.story.chapters.findIndex((chapter) => chapter.id === boundary?.id))
      fail("请重新加载后继续。");
    const next = { ...journey, last_reviewed: journey.revision };
    return { state: replaceJourney(state, next), data: { journey: next } };
  }
  if (action.action === "choose") {
    if (journey.completed || journey.revision !== action.revision) fail("存档已更新，请重新加载后继续。");
    const ids = [...journey.choice_ids, String(action.choiceId ?? "")];
    let facts;
    try { facts = buildReflectionFacts(bundle, ids); }
    catch { fail("这个选择不属于当前故事节点。"); }
    const report = facts.ending ? reflectionFor(bundle, ids) : undefined;
    const next: GuestJourney = {
      ...journey,
      choice_ids: ids,
      revision: journey.revision + 1,
      completed: Boolean(facts.ending),
      scene_index: 0,
      started: true,
      ...(report ? { reflection: report, reflection_status: "ready", reflection_version: REFLECTION_VERSION } : {}),
    };
    return { state: replaceJourney(state, next), data: { journey: next } };
  }
  if (action.action === "note") {
    const note = reflectionNoteSchema.safeParse(action.note);
    if (!note.success) fail("请检查提交内容。");
    const saved: ReflectionNote = note.data;
    const next = { ...journey, reflection_note: saved };
    return { state: replaceJourney(state, next), data: { journey: next } };
  }
  if (action.action === "generate") {
    if (!journey.completed) fail("完成故事后可以查看回望。");
    const facts = buildReflectionFacts(bundle, journey.choice_ids);
    if (!facts.ending) fail("当前存档尚未抵达结局。");
    const report = reflectionFor(bundle, journey.choice_ids);
    const next: GuestJourney = report
      ? { ...journey, reflection: report, reflection_status: "ready", reflection_version: REFLECTION_VERSION }
      : { ...journey, reflection_status: "idle" };
    return { state: replaceJourney(state, next), data: { status: next.reflection_status } };
  }
  fail("请检查提交内容。");
}

function publicJob(job: GuestState["jobs"][number]) {
  return { id: job.id, status: job.status, stage: job.stage, story_id: job.story_id, lease_until: job.lease_until };
}

function publishSample(state: GuestState, job: GuestState["jobs"][number], creation: Creation): GuestState {
  const bundle = adaptPersonalPremise(structuredClone(testBundle), {
    sourceSituation: creation.sourceSituation || creation.profile.situation,
    intention: creation.intention,
    originalQuestion: creation.originalQuestion,
    explorationTheme: creation.explorationTheme,
    lifeNotes: creation.lifeNotes,
    dialogue: creation.dialogue,
  });
  bundle.portrait = creation.profile.portrait;
  if (creation.intention.trim()) bundle.intention = creation.intention.trim();
  const storyId = crypto.randomUUID();
  const stories = [{ id: storyId, bundle }, ...state.stories].slice(0, 8);
  const kept = new Set(stories.map((story) => story.id));
  const ready = { ...job, status: "ready" as const, stage: 10, story_id: storyId };
  return {
    stories,
    journeys: state.journeys.filter((journey) => kept.has(journey.story_id)),
    jobs: state.jobs.map((item) => item.id === job.id ? ready : item).filter((item) => !item.story_id || kept.has(item.story_id) || item.id === job.id),
  };
}

export function applyGuestCreation(state: GuestState, body?: unknown, id?: string): { state: GuestState; data: unknown } {
  if (body === undefined) {
    if (!id) {
      return {
        state,
        data: {
          eligible: true,
          remaining: 1,
          jobs: state.jobs.filter((job) => job.status !== "cancelled").map(publicJob),
          modelAvailable: false,
        },
      };
    }
    const job = state.jobs.find((item) => item.id === id);
    if (!job) fail("找不到这段私人故事。");
    return { state, data: { job: publicJob(job), ...(job.status === "draft" && job.creation && { creation: job.creation }) } };
  }
  if (!body || typeof body !== "object") fail("请检查提交内容。");
  const action = body as Record<string, unknown>;
  if (action.action === "draft" || action.action === "enqueue") {
    const parsed = creationSchema.safeParse(action.creation);
    const jobId = typeof action.id === "string" ? action.id : "";
    if (!parsed.success || !z.uuid().safeParse(jobId).success) fail("请检查提交内容和授权。");
    const job = {
      id: jobId,
      status: action.action === "draft" ? "draft" as const : "queued" as const,
      stage: 0,
      story_id: null,
      lease_until: null,
      creation: parsed.data,
    };
    const jobs = [job, ...state.jobs.filter((item) => item.id !== job.id)].slice(0, 25);
    return { state: { ...state, jobs }, data: { job: publicJob(job) } };
  }
  const job = state.jobs.find((item) => item.id === action.id);
  if (!job) fail("找不到这段私人故事。");
  if (action.action === "cancel") {
    const next = { ...job, status: "cancelled" as const };
    return { state: { ...state, jobs: state.jobs.map((item) => item.id === job.id ? next : item) }, data: { cancelled: true } };
  }
  if (action.action === "retry") {
    const next = { ...job, status: "queued" as const, stage: 0 };
    return { state: { ...state, jobs: state.jobs.map((item) => item.id === job.id ? next : item) }, data: { job: publicJob(next) } };
  }
  if (action.action === "advance") {
    if (job.status !== "queued" && job.status !== "running") return { state, data: { job: publicJob(job) } };
    if (!job.creation) {
      const failed = { ...job, status: "failed" as const };
      return { state: { ...state, jobs: state.jobs.map((item) => item.id === job.id ? failed : item) }, data: { job: publicJob(failed) } };
    }
    const stage = job.stage < 2 ? 2 : job.stage < 6 ? 6 : 10;
    if (stage < 10) {
      const running = { ...job, status: "running" as const, stage };
      return { state: { ...state, jobs: state.jobs.map((item) => item.id === job.id ? running : item) }, data: { job: publicJob(running) } };
    }
    const published = publishSample(state, job, job.creation);
    const ready = published.jobs.find((item) => item.id === job.id)!;
    return { state: published, data: { job: publicJob(ready) } };
  }
  fail("请检查提交内容。");
}

export async function guestLibraryCall<T>(body?: unknown, id?: string): Promise<T> {
  const result = applyGuestLibrary(current(), body, id);
  commit(result.state);
  return result.data as T;
}

export async function guestCreationCall<T>(body?: unknown, id?: string, _signal?: AbortSignal): Promise<T> {
  const result = applyGuestCreation(current(), body, id);
  commit(result.state);
  return result.data as T;
}
