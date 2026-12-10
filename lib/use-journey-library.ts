"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  LIBRARY_KEY,
  parseLibrary,
  type JourneyRecord,
} from "./local-library";
import { sampleStory } from "../content/stories/sample";
import { storyCatalog } from "../content/stories/catalog";
import { combineRecovery, mergeGuestJourneys, readJourneyCache, writeJourneyCache } from "./journey-cache";
import { z } from "zod";

const stories = storyCatalog.map(({ story }) => story);
const keyFor = (owner?: string) => owner ? LIBRARY_KEY + ":" + owner : LIBRARY_KEY;
const syncMeta = z.object({
  rejected: z.array(z.object({ index: z.number().int().nonnegative() })).default([]),
  unavailableCloudCount: z.number().int().nonnegative().default(0),
});
const recoveryNotice = (count: number) =>
  count > 0 ? `；${count} 条旧记录保留在本机，待恢复` : "";

function readGuests() {
  const result = readJourneyCache(localStorage, keyFor(), stories);
  if (result.records.length || localStorage.getItem(keyFor()) !== null) return result;
  const raw = localStorage.getItem("herparalives-v2-sample");
  if (!raw) return result;
  try {
    const legacy = JSON.parse(raw);
    const record = {
      id: "legacy-record",
      storyId: legacy.storyId ?? sampleStory.id,
      choiceIds: legacy.choices,
      updatedAt: legacy.completedAt,
    };
    const testCache = { getItem: (key: string) => key === keyFor() ? JSON.stringify([record]) : null,
      setItem: () => {} };
    const migrated = readJourneyCache(testCache, keyFor(), stories);
    return { records: migrated.records, recovery: combineRecovery(result.recovery, migrated.recovery) };
  } catch {
    return { ...result, recovery: combineRecovery(result.recovery, [{ unreadableLegacyCache: raw }]) };
  }
}


export function useJourneyLibrary(userId?: string) {
  const [library, setLibrary] = useState<JourneyRecord[]>([]);
  const [status, setStatus] = useState("记录保存在这台设备");
  const [guestCount, setGuestCount] = useState(0);
  const [revision, setRevision] = useState(0);
  const [ready, setReady] = useState(false);
  const active = useRef<{
    owner?: string;
    records: JourneyRecord[];
    recovery: unknown[];
    version: number;
  }>({ records: [], recovery: [], version: 0 });
  const inFlight = useRef(false);
  const rerun = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const write = useCallback((incoming: JourneyRecord[]) => {
    const records = incoming.slice(0, 100);
    const recovery = combineRecovery(active.current.recovery, incoming.slice(100));
    active.current = { ...active.current, records, recovery, version: active.current.version + 1 };
    setLibrary(records);
    try {
      writeJourneyCache(localStorage, keyFor(active.current.owner), records, recovery);
      if (!active.current.owner) setStatus("记录保存在这台设备" + recoveryNotice(recovery.length));
    } catch {
      setStatus("本机存储不可用，请保持页面打开并联网同步。");
    }
    setRevision((v) => v + 1);
  }, []);

  useEffect(() => {
    setReady(false);
    let records: JourneyRecord[] = [];
    let recovery: unknown[] = [];
    let storageFailed = false;
    try {
      ({ records, recovery } = userId ? readJourneyCache(localStorage, keyFor(userId), stories) : readGuests());
    } catch {
      storageFailed = true;
    }
    try {
      setGuestCount(userId ? readGuests().records.length : 0);
    } catch {
      setGuestCount(0);
    }
    active.current = { owner: userId, records, recovery, version: active.current.version + 1 };
    setLibrary(records);
    setStatus(storageFailed ? "本机存储不可用，请保持页面打开并联网同步。"
      : (userId ? "正在同步云端记录…" : "记录保存在这台设备") + recoveryNotice(recovery.length));
    setRevision((v) => v + 1);
    setReady(true);
  }, [userId]);

  const sync = useCallback(async () => {
    if (!active.current.owner) return;
    if (inFlight.current) {
      rerun.current = true;
      return;
    }
    inFlight.current = true;
    const snapshot = active.current;
    setStatus("正在同步…");
    try {
      const response = await fetch("/api/journeys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          userId: snapshot.owner,
          recoveryVersion: 1,
          records: snapshot.records,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      if (!mounted.current || active.current.owner !== snapshot.owner) return;
      if (!response.ok) {
        setStatus(data.message ?? "同步未完成，记录仍保存在本机。");
        return;
      }
      if (active.current.version !== snapshot.version) {
        rerun.current = true;
        return;
      }
      if (!Array.isArray(data.records)) throw new Error("Invalid cloud response");
      const records = parseLibrary(JSON.stringify(data.records));
      if (records.length !== data.records.length) throw new Error("Invalid cloud records");
      const { rejected, unavailableCloudCount } = syncMeta.parse(data);
      if (rejected.some(({ index }) => index >= snapshot.records.length)) throw new Error("Invalid rejected indexes");
      const recovery = combineRecovery(snapshot.recovery, rejected.map(({ index }) => snapshot.records[index]));
      const cloudNotice = unavailableCloudCount ? `；${unavailableCloudCount} 条云端旧记录待恢复` : "";
      // Preserve rejected local records before putting the server's list in the active cache.
      let stored = true;
      try {
        writeJourneyCache(localStorage, keyFor(snapshot.owner), records, recovery);
      } catch {
        stored = false;
      }
      // Applying a server response must not schedule an endless write/sync cycle.
      active.current = { ...active.current, records, recovery };
      setLibrary(records);
      setStatus(stored
        ? "已同步到账号" + recoveryNotice(recovery.length) + cloudNotice
        : "有效记录已同步到账号；本机存储不可用，未覆盖原缓存" + cloudNotice);

    } catch {
      if (mounted.current && active.current.owner === snapshot.owner)
        setStatus("同步未完成，记录仍保存在本机。联网后可重试。");
    } finally {
      inFlight.current = false;
      if (rerun.current && mounted.current) {
        rerun.current = false;
        setRevision((v) => v + 1);
      }
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    const timer = setTimeout(() => {
      void sync();
    }, 400);
    return () => clearTimeout(timer);
  }, [revision, userId, sync]);
  useEffect(() => {
    if (!userId) return;
    const refresh = () => {
      if (document.visibilityState === "visible") void sync();
    };
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [userId, sync]);

  const persist = (record: JourneyRecord) => {
    const records = active.current.records;
    const prior = records.find((r) => r.id === record.id);
    if (
      prior &&
      (prior.storyId !== record.storyId ||
        !prior.choiceIds.every((id, i) => id === record.choiceIds[i]))
    ) {
      const matching = records
        .filter(
          (r) =>
            r.storyId === record.storyId &&
            r.choiceIds.every((id, i) => id === record.choiceIds[i]),
        )
        .sort((a, b) => b.choiceIds.length - a.choiceIds.length)[0];
      record = { ...record, id: matching?.id ?? crypto.randomUUID() };
    }
    write([record, ...records.filter((r) => r.id !== record.id)]);
    return record.id;
  };
  const importGuest = () => {
    if (!active.current.owner) return;
    try {
      const { records: guests, recovery } = readGuests();
      // Guest data never disappears from this device as a side effect of importing.
      write(mergeGuestJourneys(active.current.records, guests, () => crypto.randomUUID()));
      if (recovery.length) {
        setStatus("有效游客记录将同步；其他游客旧记录仍留在这台设备。");
      }
      setGuestCount(0);
    } catch {
      setStatus("暂时无法读取游客记录。");
    }
  };
  const ownerMatches = active.current.owner === userId;
  return {
    library: ownerMatches ? library : [],
    ready: ready && ownerMatches,
    status,
    persist,
    sync,
    guestCount,
    importGuest,
  };
}
