import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveGameScreen, screenForRestoredPath } from "./game-navigation.ts";

test("a stale browser entry cannot open a chapter reward without a finished chapter", () => {
  assert.equal(resolveGameScreen("chapter", 0, 15), "situation");
  assert.equal(resolveGameScreen("chapter", 1, 15), "read");
  assert.equal(resolveGameScreen("chapter", 3, 15), "chapter");
});
test("completed journeys never resume on an additional choice; incomplete endings return to play", () => {
  assert.equal(resolveGameScreen("read", 15, 15), "ending");
  assert.equal(resolveGameScreen("ending", 5, 15), "read");
  assert.equal(resolveGameScreen("ending", 6, 15), "chapter");
  assert.equal(resolveGameScreen("hall", 15, 15), "hall");
  assert.equal(resolveGameScreen("invalid", 0, 15), "home");
});

test("a finished 15-choice path stays on the ending when another fork was not taken", () => {
  const boundaries = [3, 6, 9, 12, 15];
  assert.equal(resolveGameScreen("ending", 15, 16, boundaries, true), "ending");
  assert.equal(resolveGameScreen("chapter", 15, 16, boundaries, true), "chapter");
  assert.equal(resolveGameScreen("read", 15, 16, boundaries, true), "ending");
  assert.equal(resolveGameScreen("ending", 15, 16, boundaries, false), "chapter");
  assert.equal(resolveGameScreen("chapter", 9, 16, boundaries, false), "chapter");
  assert.equal(resolveGameScreen("ending", 8, 16, boundaries, false), "read");
});

test("refreshing a finished public story stays on the ending, not the chapter review", () => {
  assert.equal(screenForRestoredPath(15, true, true), "ending");
  assert.equal(screenForRestoredPath(3, false, true), "chapter");
  assert.equal(screenForRestoredPath(1, false, false), "read");
  assert.equal(screenForRestoredPath(0, false, false), "situation");
});
