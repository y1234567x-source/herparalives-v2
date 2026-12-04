import { strict as assert } from "node:assert";
import { test } from "node:test";
import { demoProfile } from "./personal-coach.ts";
import { applyGuestCreation, applyGuestLibrary, emptyGuestState, parseGuestState } from "./personal-guest.ts";
import { buildReflectionFacts, validateReflection } from "./personal-reflection.ts";
import { reflectionCases } from "../scripts/fixtures/personal-reflection-cases.ts";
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
  assert.match(bundle.story.chapters[0].forks[0].scenes.join(""), /新项目邀请/);
  assert.equal(bundle.portrait, "moon");
  const started = applyGuestLibrary(state, { action: "start", storyId });
  const startedId = (started.data as { id: string }).id;
  const loaded = applyGuestLibrary(started.state, undefined, startedId);
  assert.equal((loaded.data as { bundle: { intention: string } }).bundle.intention, "看清先试一次会失去什么。");
  const again = parseGuestState(JSON.stringify(started.state));
  assert.equal(again.journeys[0]?.story_id, storyId);
});

test("the three sample routes restore a validated retrospective", () => {
  const { state: opened, storyId } = readySample();
  const started = applyGuestLibrary(opened, { action: "start", storyId });
  let state: GuestState = started.state;
  let journeyId = (started.data as { id: string }).id;
  for (const choiceId of reflectionCases[1].ids) {
    const journey = state.journeys.find((item) => item.id === journeyId)!;
    const chosen = applyGuestLibrary(state, { action: "choose", journeyId, revision: journey.revision, choiceId });
    state = chosen.state;
    journeyId = (chosen.data as { journey: { id: string } }).journey.id;
  }
  const journey = state.journeys.find((item) => item.id === journeyId)!;
  const bundle = state.stories.find((story) => story.id === journey.story_id)!.bundle;
  const facts = buildReflectionFacts(bundle, journey.choice_ids);
  assert.equal(journey.completed, true);
  assert.ok(facts.ending);
  assert.equal(journey.choice_ids.length, 15);
  assert.equal(journey.reflection_status, "ready");
  assert.equal(validateReflection(journey.reflection, facts)?.reflectionTitle, reflectionCases[1].report.reflectionTitle);
});

test("corrupt guest storage falls back to an empty shelf", () => {
  assert.deepEqual(parseGuestState("not-json"), emptyGuestState());
  assert.equal(parseGuestState("{\"stories\":[]}").stories.length, 0);
});
