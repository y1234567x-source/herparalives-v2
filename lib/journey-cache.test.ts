import assert from "node:assert/strict";
import test from "node:test";
import { sampleStory } from "../content/stories/sample.ts";
import {
  combineRecovery, mergeGuestJourneys, readJourneyCache, writeJourneyCache,
} from "./journey-cache.ts";
import { LIBRARY_KEY, partitionJourneys, type JourneyRecord, summarizeLibrary } from "./local-library.ts";

const stories = [sampleStory];
const first = sampleStory.chapters[0].forks[0].options;
const second = sampleStory.chapters[0].forks[1].options[0].id;
const third = sampleStory.chapters[0].forks[2].options[0].id;
const record = (id: string, choiceIds = [first[0].id]): JourneyRecord => ({
  id, storyId: sampleStory.id, choiceIds, updatedAt: "2026-12-02T14:42:00.000Z",
});
function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value); },
  };
}

test("mixed sync batches preserve valid progress and report safe indexes only", () => {
  const valid = record("valid");
  const withOffset = { ...record("offset"), updatedAt: "2026-12-02T22:42:00+08:00" };
  assert.deepEqual(partitionJourneys([
    valid, {}, { ...record("old"), storyId: "removed-story" },
    record("unknown", ["missing-choice"]), record("mismatch", [second]), withOffset,
  ], stories), {
    records: [valid, withOffset],
    rejected: [
      { index: 1, reason: "invalid_format" }, { index: 2, reason: "unknown_story" },
      { index: 3, reason: "unknown_choice" }, { index: 4, reason: "path_mismatch" },
    ],
  });
});

test("raw legacy records survive a cache replacement and stay account-scoped", () => {
  const storage = memoryStorage();
  const key = LIBRARY_KEY + ":account-a";
  const valid = record("new");
  const old = { ...record("retired"), storyId: "old-edition", extra: "preserved" };
  const malformed = { timestamp: 45, choices: ["legacy"] };
  storage.setItem(key, JSON.stringify([old, malformed, valid]));
  const firstRead = readJourneyCache(storage, key, stories);
  assert.deepEqual(firstRead, { records: [valid], recovery: [old, malformed] });
  writeJourneyCache(storage, key, firstRead.records, firstRead.recovery);
  writeJourneyCache(storage, key, firstRead.records, combineRecovery(firstRead.recovery, [old]));
  assert.deepEqual(readJourneyCache(storage, key, stories), firstRead);
  assert.deepEqual(readJourneyCache(storage, LIBRARY_KEY + ":account-b", stories), { records: [], recovery: [] });
  assert.deepEqual(readJourneyCache(storage, LIBRARY_KEY, stories), { records: [], recovery: [] });
});

test("backup quota failure never replaces the original local cache", () => {
  const storage = memoryStorage();
  const key = LIBRARY_KEY + ":account-a";
  const raw = "[recoverable damaged bytes";
  storage.setItem(key, raw);
  const found = readJourneyCache(storage, key, stories);
  assert.deepEqual(found.recovery, [{ unreadableCache: raw }]);
  assert.throws(() => writeJourneyCache({ ...storage, setItem: (k, value) => {
    if (k.endsWith(":recovery")) throw Error("quota");
    storage.setItem(k, value);
  } }, key, [record("new")], found.recovery), /quota/);
  assert.equal(storage.getItem(key), raw);
});

test("a temporarily missing story becomes readable again without duplicate credit", () => {
  const storage = memoryStorage();
  const completeChapter = record("progress", [first[0].id, second, third]);
  const key = LIBRARY_KEY + ":account-a";
  writeJourneyCache(storage, key, [], [completeChapter]);
  const restored = readJourneyCache(storage, key, stories);
  assert.deepEqual(restored, { records: [completeChapter], recovery: [] });
  writeJourneyCache(storage, key, restored.records, restored.recovery);
  const reread = readJourneyCache(storage, key, stories);
  assert.equal(reread.records.length, 1);
  assert.equal(summarizeLibrary(reread.records, stories).totalFragments, 1);
});

test("manual guest import keeps longer account progress, divergent choices and deduplicates retries", () => {
  const account = record("same", [first[0].id, second]);
  const guestShort = record("same");
  let counter = 0;
  const newId = () => "rekey-" + ++counter;
  assert.deepEqual(mergeGuestJourneys([account], [guestShort], newId), [account]);
  const alternate = record("same", [first[1].id]);
  const merged = mergeGuestJourneys([account], [alternate], newId);
  assert.deepEqual(merged, [{ ...alternate, id: "rekey-1" }, account]);
  assert.deepEqual(mergeGuestJourneys(merged, [alternate], newId), merged);
  assert.deepEqual(mergeGuestJourneys([guestShort], [account], newId), [account]);
});
