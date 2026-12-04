import { test } from "node:test";
import assert from "node:assert/strict";
import { sampleStory } from "../content/stories/sample.ts";
import {
  chapterChoiceCounts,
  chapterNumberAt,
  chooseEnding,
  earnedFragments,
  journeyState,
  progressOf,
} from "./journey.ts";

test("sample still runs a fifteen-choice journey with five chapter rewards", () => {
  const choices = sampleStory.chapters.flatMap((c) =>
    c.forks.map((f) => f.options[0]),
  );
  assert.equal(choices.length, 15);
  assert.equal(earnedFragments(sampleStory, choices.slice(0, 2)).length, 0);
  assert.equal(earnedFragments(sampleStory, choices.slice(0, 3)).length, 1);
  assert.equal(earnedFragments(sampleStory, choices).length, 5);
  assert.equal(chooseEnding(sampleStory, choices).id, "window");
  assert.equal(journeyState(choices).freedom, 6);
});

test("chapter sizes are read from the story, not hard-coded to three", () => {
  assert.deepEqual(chapterChoiceCounts(sampleStory), [3, 3, 3, 3, 3]);

  // 可配置示例：2 + 4 + 3 = 9 次选择，三章
  const counts = [2, 4, 3];
  assert.deepEqual(progressOf(0, counts), { chapterIndex: 0, forkIndex: 0 });
  assert.deepEqual(progressOf(1, counts), { chapterIndex: 0, forkIndex: 1 });
  assert.deepEqual(progressOf(2, counts), { chapterIndex: 1, forkIndex: 0 });
  assert.deepEqual(progressOf(5, counts), { chapterIndex: 1, forkIndex: 3 });
  assert.deepEqual(progressOf(6, counts), { chapterIndex: 2, forkIndex: 0 });
  assert.deepEqual(progressOf(9, counts), { chapterIndex: 2, forkIndex: 2 });
  assert.equal(chapterNumberAt(0, [2, 6, 9]), 1);
  assert.equal(chapterNumberAt(5, [2, 6, 9]), 2);
  assert.equal(chapterNumberAt(8, [2, 6, 9]), 3);
});

test("all delayed consequences refer to a choice in an earlier chapter", () => {
  const known = new Set<string>();
  for (const chapter of sampleStory.chapters) {
    for (const fork of chapter.forks)
      for (const echo of fork.echoes) assert.ok(known.has(echo.ifFlag));
    for (const fork of chapter.forks)
      for (const option of fork.options)
        for (const flag of option.sets) known.add(flag);
  }
});

// ── 标杆故事（陈映真）：分叉 → 汇合 → 组合结局 ──
import { chenYingzhenStory } from "../content/stories/chen-yingzhen.ts";
import { findFork, traverse, isJourneyFinished } from "./journey.ts";

const optionById = (forkId: string, optionId: string) => {
  const ref = findFork(chenYingzhenStory, forkId);
  const option = ref?.fork.options.find((o) => o.id === optionId);
  if (!option) throw new Error(`missing option ${optionId}`);
  return option;
};

test("benchmark story branches into a different chapter-2 fork, then merges", () => {
  // 临床线：CH-01 继续劝说 → CH-02-clinic
  const clinical = [optionById("CH-01", "ch01-keep-talking")];
  const afterClinical = traverse(chenYingzhenStory, clinical);
  assert.equal(afterClinical.current?.fork.id, "CH-02-clinic");
  assert.equal(afterClinical.chapterJustCompleted, true);
  assert.deepEqual(afterClinical.boundaries, [1]);

  // 公共卫生线：CH-01 转介 → CH-02-public（同一章、不同岔路）
  const publicLine = [optionById("CH-01", "ch01-refer")];
  const afterPublic = traverse(chenYingzhenStory, publicLine);
  assert.equal(afterPublic.current?.fork.id, "CH-02-public");
  assert.equal(afterPublic.current?.chapterIndex, 1);

  // 两条线都汇合到 CH-03
  const merged = [
    ...publicLine,
    optionById("CH-02-public", "ch02-public-collab"),
  ];
  assert.equal(traverse(chenYingzhenStory, merged).current?.fork.id, "CH-03");
});

test("benchmark story yields three fragments and a flag-driven ending", () => {
  const clinicalPath = [
    optionById("CH-01", "ch01-keep-talking"),
    optionById("CH-02-clinic", "ch02-clinic-invest"),
    optionById("CH-03", "ch03-try"),
  ];
  const t = traverse(chenYingzhenStory, clinicalPath);
  assert.equal(t.finished, true);
  assert.deepEqual(t.boundaries, [1, 2, 3]);
  assert.equal(earnedFragments(chenYingzhenStory, clinicalPath).length, 3);
  assert.equal(chooseEnding(chenYingzhenStory, clinicalPath).id, "deep-clinic");

  const collaborativePath = [
    optionById("CH-01", "ch01-refer"),
    optionById("CH-02-public", "ch02-public-collab"),
    optionById("CH-03", "ch03-decline"),
  ];
  assert.equal(isJourneyFinished(chenYingzhenStory, collaborativePath), true);
  assert.equal(
    chooseEnding(chenYingzhenStory, collaborativePath).id,
    "collective",
  );

  const boundaryPath = [
    optionById("CH-01", "ch01-respect-choice"),
    optionById("CH-02-clinic", "ch02-clinic-boundary"),
    optionById("CH-03", "ch03-explain"),
  ];
  assert.equal(chooseEnding(chenYingzhenStory, boundaryPath).id, "sustainable");
});

// ── 正式标杆故事《陈映真·她接住的那一半》：5 章 × 3 次选择 ──
import { chenYingzhenHalfStory } from "../content/stories/chen-yingzhen-half.ts";

test("published benchmark story has five chapters and branch-aware structure", () => {
  assert.equal(chenYingzhenHalfStory.status, "published");
  assert.equal(chenYingzhenHalfStory.chapters.length, 5);
  // 第 3 章有两条支线（筛查线 / 门诊线），岔路数不再是固定 3。
  const third = chenYingzhenHalfStory.chapters[2];
  assert.equal(third.forks.length, 4);
  const thirdIds = third.forks.map((f) => f.id);
  assert.ok(thirdIds.includes("CH-3B-screening"));
  assert.ok(thirdIds.includes("CH-3B-clinic"));
  for (const chapter of chenYingzhenHalfStory.chapters)
    for (const fork of chapter.forks)
      assert.ok(fork.options.length >= 2 && fork.options.length <= 4);
  assert.ok(chenYingzhenHalfStory.endings.length >= 4);
  assert.ok(chenYingzhenHalfStory.endings.some((e) => e.fallback));
});

test("both chapter-3 branches finish with five fragments and reach an ending", () => {
  const byId = (forkId: string, optionId: string) => {
  const ref = findFork(chenYingzhenHalfStory, forkId);
  const option = ref?.fork.options.find((o) => o.id === optionId);
  if (!option) throw new Error(`missing option ${optionId} in ${forkId}`);
  return option;
};

  // 筛查线：接项目 → 筛查支线 → 汇合 CH-3C
  const screening = [
    byId("CH-1A", "ch1a-quiet-ask"),
    byId("CH-1B", "ch1b-stay"),
    byId("CH-1C", "ch1c-start-anyway"),
    byId("CH-2A", "ch2a-keep-helping"),
    byId("CH-2B", "ch2b-add-visit"),
    byId("CH-2C", "ch2c-stand-ground"),
    byId("CH-3A", "ch3a-lead"),
    byId("CH-3B-screening", "ch3b-invest"),
    byId("CH-3C", "ch3c-keep-writing"),
    byId("CH-4A", "ch4a-go-home"),
    byId("CH-4B", "ch4b-ask-how"),
    byId("CH-4C", "ch4c-meet"),
    byId("CH-5A", "ch5a-worth-it"),
    byId("CH-5B", "ch5b-hold"),
    byId("CH-5C", "ch5c-chosen"),
  ];
  const p1 = traverse(chenYingzhenHalfStory, screening);
  assert.equal(p1.finished, true);
  assert.equal(earnedFragments(chenYingzhenHalfStory, screening).length, 5);
  assert.deepEqual(p1.boundaries, [3, 6, 9, 12, 15]);

  // 门诊线：不接项目 → 门诊支线 → 同一处 CH-3C 汇合
  const clinic = [
    byId("CH-1A", "ch1a-quiet-ask"),
    byId("CH-1B", "ch1b-stay"),
    byId("CH-1C", "ch1c-start-anyway"),
    byId("CH-2A", "ch2a-keep-helping"),
    byId("CH-2B", "ch2b-add-visit"),
    byId("CH-2C", "ch2c-stand-ground"),
    byId("CH-3A", "ch3a-decline"),
    byId("CH-3B-clinic", "ch3b-clinic-slow"),
    byId("CH-3C", "ch3c-reply"),
    byId("CH-4A", "ch4a-go-home"),
    byId("CH-4B", "ch4b-ask-how"),
    byId("CH-4C", "ch4c-meet"),
    byId("CH-5A", "ch5a-worth-it"),
    byId("CH-5B", "ch5b-hold"),
    byId("CH-5C", "ch5c-chosen"),
  ];
  const p2 = traverse(chenYingzhenHalfStory, clinic);
  assert.equal(p2.finished, true);
  assert.equal(earnedFragments(chenYingzhenHalfStory, clinic).length, 5);
  // 两条线都落在同一处汇合：CH-3C 之后章节数一致
  assert.equal(p1.boundaries.length, p2.boundaries.length);

  // 从 CH-3A 直接看：不接项目应当落到门诊支线，而不是筛查支线
  const afterDecline = traverse(chenYingzhenHalfStory, [
    ...screening.slice(0, 3),
    byId("CH-3A", "ch3a-decline"),
  ]);
  assert.equal(afterDecline.current?.fork.id, "CH-3B-clinic");
  const afterLead = traverse(chenYingzhenHalfStory, [
    ...screening.slice(0, 3),
    byId("CH-3A", "ch3a-lead"),
  ]);
  assert.equal(afterLead.current?.fork.id, "CH-3B-screening");
});
