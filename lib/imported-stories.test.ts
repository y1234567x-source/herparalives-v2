import test from "node:test";
import assert from "node:assert/strict";
import { radiusStory } from "../content/stories/radius.ts";
import { allThingsGrowStory } from "../content/stories/all-things-grow.ts";
import { acrossThePacificStory } from "../content/stories/across-the-pacific.ts";
import {
  chooseEnding,
  findFork,
  linearNext,
  maxPathLength,
  traverse,
} from "./journey.ts";
import type { ForkRef } from "./journey.ts";
import type { Story, StoryOption } from "./story-schema.ts";

const imported = [radiusStory, allThingsGrowStory, acrossThePacificStory];

function firstPath(story: Story) {
  const choices: StoryOption[] = [];
  let current: ForkRef | null = {
    chapterIndex: 0,
    forkIndex: 0,
    fork: story.chapters[0].forks[0],
  };
  while (current && choices.length < 40) {
    const option: StoryOption = current.fork.options[0];
    choices.push(option);
    current = option.next
      ? findFork(story, option.next)
      : linearNext(story, current);
  }
  return choices;
}

for (const story of imported) {
  test(`${story.id}: five chapters and a 15-choice route`, () => {
    assert.equal(story.chapters.length, 5);
    assert.equal(maxPathLength(story), 15);
    const choices = firstPath(story);
    assert.equal(choices.length, 15);
    const walk = traverse(story, choices);
    assert.equal(walk.finished, true);
    assert.equal(walk.boundaries.length, 5);
    assert.ok(chooseEnding(story, choices).id);
  });
}
