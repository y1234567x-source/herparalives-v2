import type { Story } from "./story-schema.ts";
import {
  partitionJourneys, type JourneyRecord,
} from "./local-library.ts";

type JourneyStorage = Pick<Storage, "getItem" | "setItem">;

function decode(raw: string | null): unknown[] {
  if (raw === null) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value : [value];
  } catch {
    // Keep the original bytes even when they are not valid JSON.
    return [{ unreadableCache: raw }];
  }
}

export function combineRecovery(...groups: unknown[][]): unknown[] {
  const byValue = new Map<string, unknown>();
  for (const item of groups.flat()) byValue.set(JSON.stringify(item), item);
  return [...byValue.values()];
}

export function readJourneyCache(storage: JourneyStorage, key: string, stories: Story[]) {
  // Recheck quarantined records when a future catalog can understand them.
  const cached = decode(storage.getItem(key));
  const archived = decode(storage.getItem(key + ":recovery"));
  const current = partitionJourneys(cached, stories);
  const older = partitionJourneys(archived, stories);
  const records = [...current.records];
  const recovery = current.rejected.map(({ index }) => cached[index]);
  for (const { index } of older.rejected) recovery.push(archived[index]);
  for (const record of older.records) {
    const match = records.find((r) => r.id === record.id);
    if (!match) records.push(record);
    else if (match.storyId !== record.storyId || !isPrefix(record.choiceIds, match.choiceIds)) recovery.push(record);
  }
  return { records: records.slice(0, 100), recovery: combineRecovery(recovery, records.slice(100)) };
}

export function writeJourneyCache(storage: JourneyStorage, key: string, records: JourneyRecord[], recovery: unknown[]) {
  // Preserve the old bytes if archiving fails (quota or blocked storage).
  if (recovery.length) {
    const archive = combineRecovery(decode(storage.getItem(key + ":recovery")), recovery);
    storage.setItem(key + ":recovery", JSON.stringify(archive));
  }
  storage.setItem(key, JSON.stringify(records));
}

function isPrefix(a: string[], b: string[]) {
  return a.length <= b.length && a.every((choice, index) => choice === b[index]);
}

function sameJourney(a: JourneyRecord, b: JourneyRecord) {
  return a.storyId === b.storyId && a.choiceIds.length === b.choiceIds.length &&
    isPrefix(a.choiceIds, b.choiceIds);
}

export function mergeGuestJourneys(account: JourneyRecord[], guests: JourneyRecord[], newId: () => string) {
  // Process oldest first so appending more than one guest record keeps the display order.
  let records = account;
  for (const guest of [...guests].reverse()) {
    if (records.some((r) => sameJourney(r, guest))) continue;
    const prior = records.find((r) => r.id === guest.id);
    if (prior?.storyId === guest.storyId && isPrefix(guest.choiceIds, prior.choiceIds)) continue;
    const candidate = prior && (prior.storyId !== guest.storyId || !isPrefix(prior.choiceIds, guest.choiceIds))
      ? { ...guest, id: newId() } : guest;
    records = [candidate, ...records.filter((r) => r.id !== candidate.id)];
  }
  return records;
}
