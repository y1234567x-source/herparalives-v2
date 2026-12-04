import { strict as assert } from "node:assert";
import { test } from "node:test";
import { demoProfile } from "./personal-coach.ts";
import { applyGuestCreation, applyGuestLibrary, emptyGuestState, parseGuestState } from "./personal-guest.ts";
import { buildReflectionFacts } from "./personal-reflection.ts";
import { findFork, firstFork, linearNext } from "./journey.ts";
import type { Creation } from "./personal-creation.ts";
import type { GuestState } from "./personal-guest.ts";

const situation = "最近收到一个新项目邀请，同事希望我接下。我想做成这件事，又怕周末没了，还在犹豫。";

function creation(): Creation {
  return {
    category: "职业与发展",
    originalQuestion: "我能不能先试一次，同时保住周末？",
    explorationTheme: "在做成一件事和保住自己的时间之间，先看清哪一步走得动。",
    profile: demoProfile(situation, {}, "moon"),
    preferences: [3, 3, 2, 5],
    intention: "看清先试一次会失去什么。",
    sourceSituation: situation,
    lifeNotes: { lifeStage: "", crossroads: "", bonds: "", longing: "", unlived: "" },
    dialogue: [],
  };
}

function readySample() {
  const id = crypto.randomUUID();
  let state = applyGuestCreation(emptyGuestState(), { action: "enqueue", id, consent: true, creation: creation() }).state;
  let storyId = "";
  for (let step = 0; step < 4; step += 1) {
    const advanced = applyGuestCreation(state, { action: "advance", id });
    state = advanced.state;
    const job = advanced.data as { job?: { story_id: string | null } };
    storyId = job.job?.story_id ?? storyId;
  }
  return { state, storyId };
}

test("a guest sample opens without login and keeps the written situation", () => {
  const { state, storyId } = readySample();
  const bundle = state.stories[0]?.bundle;
  assert.ok(storyId);
  assert.ok(bundle);
  assert.equal(bundle.story.card.name, "周晚");
  assert.doesNotMatch(bundle.story.chapters.map((chapter) => chapter.forks.map((fork) => fork.scenes.join("")).join("")).join(""), /新项目邀请|律师|陈映真/);
  assert.match(bundle.originalQuestion, /先试一次|周末/);
  assert.equal(bundle.portrait, "moon");
  const started = applyGuestLibrary(state, { action: "start", storyId });
  const startedId = (started.data as { id: string }).id;
  const loaded = applyGuestLibrary(started.state, undefined, startedId);
  assert.equal((loaded.data as { bundle: { intention: string } }).bundle.intention, "看清先试一次会失去什么。");
  const again = parseGuestState(JSON.stringify(started.state));
  assert.equal(again.journeys[0]?.story_id, storyId);
});

function finishSample(pick: (forkId: string, optionIds: string[]) => string) {
  const { state: opened, storyId } = readySample();
  const started = applyGuestLibrary(opened, { action: "start", storyId });
  let state: GuestState = started.state;
  let journeyId = (started.data as { id: string }).id;
  const bundle = state.stories.find((story) => story.id === storyId)!.bundle;
  let node = firstFork(bundle.story);
  const ids: string[] = [];
  while (node) {
    const choiceId = pick(node.fork.id, node.fork.options.map((option) => option.id));
    ids.push(choiceId);
    const choice = node.fork.options.find((option) => option.id === choiceId)!;
    node = choice.next ? findFork(bundle.story, choice.next) : linearNext(bundle.story, node);
  }
  for (const choiceId of ids) {
    const journey = state.journeys.find((item) => item.id === journeyId)!;
    const chosen = applyGuestLibrary(state, { action: "choose", journeyId, revision: journey.revision, choiceId });
    state = chosen.state;
    journeyId = (chosen.data as { journey: { id: string } }).journey.id;
  }
  const journey = state.journeys.find((item) => item.id === journeyId)!;
  const facts = buildReflectionFacts(bundle, journey.choice_ids);
  return { journey, facts };
}

test("the official sample can be finished on its own choices", () => {
  const { journey, facts } = finishSample((_forkId, optionIds) => optionIds[0]);
  assert.equal(journey.completed, true);
  assert.equal(facts.steps.length, 8);
  assert.equal(facts.ending?.id, "contract-nights");
  assert.equal(facts.ending?.title, "合同上的夜晚");
  assert.equal(journey.reflection_status, "idle");
});

test("all four official-sample endings are reachable", () => {
  const expected = [
    ["wan-4a-yes", "contract-nights", "合同上的夜晚"],
    ["wan-4a-no", "corner-light", "儿童角的灯"],
    ["wan-4a-short", "three-months", "三个月的折页"],
    ["wan-4a-hold", "unsent-answer", "还搁在草稿里"],
  ] as const;
  for (const [choiceId, endingId, title] of expected) {
    const { facts } = finishSample((forkId, optionIds) => forkId === "wan-4a" ? choiceId : optionIds[0]);
    assert.equal(facts.ending?.id, endingId, choiceId);
    assert.equal(facts.ending?.title, title, choiceId);
    assert.equal(facts.steps.length, 8, choiceId);
  }
});

test("corrupt guest storage falls back to an empty shelf", () => {
  assert.deepEqual(parseGuestState("not-json"), emptyGuestState());
  assert.equal(parseGuestState("{\"stories\":[]}").stories.length, 0);
});
