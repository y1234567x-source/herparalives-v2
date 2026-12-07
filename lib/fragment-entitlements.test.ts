import assert from "node:assert/strict";
import test from "node:test";
import { sampleStory } from "../content/stories/sample.ts";
import { eligibleFragments } from "./fragment-entitlements.ts";

const opts = sampleStory.chapters.flatMap((chapter) => chapter.forks.map((fork) => fork.options[0].id));
const record = (id: string, choiceIds: string[], storyId = sampleStory.id) =>
  ({ id, storyId, choiceIds, updatedAt: "2026-12-02T15:00:00.000Z" });

test("only the finished chapters of valid public stories are redeemable", () => {
  const balance = eligibleFragments([
    record("valid", opts.slice(0, 5)),
    record("bad-story", opts.slice(0, 6), "old"),
    record("bad-option", [...opts.slice(0, 5), "removed"]),
    record("wrong-order", [opts[3], ...opts.slice(1, 6)]),
  ], [sampleStory]);
  assert.equal(Object.values(balance).reduce((sum, n) => sum + n, 0), 1);
});

test("duplicate playthrough IDs or divergent saves cannot repeat the same earned chapter", () => {
  const balance = eligibleFragments([
    record("one", opts.slice(0, 3)),
    record("one-copy", opts.slice(0, 3)),
    record("longer", opts.slice(0, 6)),
  ], [sampleStory]);
  assert.equal(Object.values(balance).reduce((sum, n) => sum + n, 0), 2);
});
