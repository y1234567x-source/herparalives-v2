import { DIMENSIONS } from "./dimensions.ts";
import { traverse, earnedFragments } from "./journey.ts";
import { restoreJourney, type JourneyRecord } from "./local-library.ts";
import type { Story } from "./story-schema.ts";

export function eligibleFragments(records: JourneyRecord[], catalog: Story[]) {
  const totals = Object.fromEntries(DIMENSIONS.map((d) => [d, 0])) as Record<typeof DIMENSIONS[number], number>;
  const seen = new Set<string>();
  for (const record of records) {
    const journey = restoreJourney(record, catalog);
    if (!journey) continue;
    const { story, choices } = journey;
    const drops = earnedFragments(story, choices);
    const { boundaries } = traverse(story, choices);
    boundaries.forEach((end, index) => {
      const key = JSON.stringify([story.id, record.choiceIds.slice(0, end)]);
      if (seen.has(key)) return;
      seen.add(key);
      totals[drops[index]]++;
    });
  }
  return totals;
}
