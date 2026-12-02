import { z } from "zod";
import type { Story, StoryOption } from "./story-schema.ts";
import {
  earnedFragments,
  findFork,
  firstFork,
  isJourneyFinished,
  linearNext,
} from "./journey.ts";
import { DIMENSIONS, type Dimension } from "./dimensions.ts";

export const LIBRARY_KEY = "herparalives-v2-library";
export const recordSchema = z.object({
  id: z.string().min(1).max(100),
  storyId: z.string().min(1).max(100),
  choiceIds: z.array(z.string().max(100)).max(40),
  updatedAt: z.string().datetime({ offset: true }),
});
export type JourneyRecord = z.infer<typeof recordSchema>;

export function parseLibrary(raw: string | null): JourneyRecord[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.slice(0, 100).flatMap((item) => {
      const parsed = recordSchema.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    });
  } catch {
    return [];
  }
}

export function upsertJourney(records: JourneyRecord[], record: JourneyRecord) {
  return [record, ...records.filter((r) => r.id !== record.id)].slice(0, 100);
}

export type JourneyRecoveryReason = "invalid_format" | "unknown_story" | "unknown_choice" | "path_mismatch";

function restoreJourneyResult(record: JourneyRecord, stories: Story[]):
  | { story: Story; choices: StoryOption[] }
  | { reason: Exclude<JourneyRecoveryReason, "invalid_format"> } {
  const story = stories.find((s) => s.id === record.storyId);
  if (!story) return { reason: "unknown_story" };
  const choices: StoryOption[] = [];
  let current = firstFork(story);
  for (const id of record.choiceIds) {
    if (!current) return { reason: "path_mismatch" };
    const option = current.fork.options.find((o) => o.id === id);
    if (!option) {
      const known = story.chapters.some((c) => c.forks.some((f) => f.options.some((o) => o.id === id)));
      return { reason: known ? "path_mismatch" : "unknown_choice" };
    }
    choices.push(option);
    current = option.next ? findFork(story, option.next) : linearNext(story, current);
  }
  return { story, choices };
}

export function restoreJourney(record: JourneyRecord, stories: Story[]) {
  const result = restoreJourneyResult(record, stories);
  return "reason" in result ? undefined : result;
}

export function partitionJourneys(items: unknown[], stories: Story[]) {
  const records: JourneyRecord[] = [];
  const rejected: Array<{ index: number; reason: JourneyRecoveryReason }> = [];
  items.forEach((item, index) => {
    const parsed = recordSchema.safeParse(item);
    if (!parsed.success) {
      rejected.push({ index, reason: "invalid_format" });
      return;
    }
    const restored = restoreJourneyResult(parsed.data, stories);
    if ("reason" in restored) rejected.push({ index, reason: restored.reason });
    else records.push(parsed.data);
  });
  return { records, rejected };
}

export function summarizeLibrary(records: JourneyRecord[], stories: Story[]) {
  const fragments = Object.fromEntries(DIMENSIONS.map((d) => [d, 0])) as Record<
    Dimension,
    number
  >;
  const journeys = records.flatMap((record) => {
    const restored = restoreJourney(record, stories);
    if (!restored || restored.choices.length === 0) return [];
    const dropped = earnedFragments(restored.story, restored.choices);
    for (const d of dropped) fragments[d]++;
    return [
      {
        ...restored,
        record,
        complete: isJourneyFinished(restored.story, restored.choices),
      },
    ];
  });
  return {
    fragments,
    journeys,
    totalFragments: Object.values(fragments).reduce((a, b) => a + b, 0),
    completed: journeys.filter((j) => j.complete).length,
  };
}
