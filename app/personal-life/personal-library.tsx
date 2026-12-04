"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import StoryBook from "./story-book";
import { ChoiceFeedback, ReadingPassage, StoryReader } from "../story-reading";
import { StoryChapterIntro, StoryChapterReview, StoryEnding, StoryOpening } from "../story-stages";
import VortexScene from "../vortex-scene";
import { useEffect, useState } from "react";
import {
  buildReflectionFacts, personalJourneyFragments, REFLECTION_VERSION, validateReflection, type PersonalStory, type ReflectionNote,
} from "@/lib/personal-reflection";
import type { PrivateJourney } from "@/server/personal-reflection-store";
import LaunchPanel from "./launch-panel";
import { adaptPersonalPremise, type CreationNotes } from "@/lib/personal-coach";
import type { AuthStatus } from "@/lib/auth-contract";
import { findFork } from "@/lib/journey";
import { guestCreationCall, guestLibraryCall } from "@/lib/personal-guest";
import LoginOverlay from "../login-overlay";
import PersonalReflection from "./reflection";
import { launchRequest } from "./launch-request";

let guestActive = false;

type StoryEntry = { id: string; name: string; title: string };
type JourneyEntry = Pick<PrivateJourney, "id" | "story_id" | "completed" | "reflection_status">;
type Resume = {
  journeyId: string; storyId: string; name: string; title: string; chapterTitle: string;
  chapterIndex: number; forkIndex: number; chapterCount: number; completed: boolean; started: boolean; line: string;
};
type Listing = { stories: StoryEntry[]; journeys: JourneyEntry[]; resume?: Resume };
type Loaded = { journey: PrivateJourney; bundle: PersonalStory };

async function request<T>(body?: unknown, id?: string): Promise<T> {
  if (guestActive) return guestLibraryCall<T>(body, id);
  const result = await fetch("/api/personal-life" + (id ? "?id=" + encodeURIComponent(id) : ""), {
    cache: "no-store",
    ...(body !== undefined && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await result.json();
  if (!result.ok) throw new Error(data.message ?? "私人故事暂时打不开。");
  return data as T;
}

function statusOf(journey: PrivateJourney) {
  if (journey.reflection_status === "generating" && journey.reflection_started_at &&
      Date.now() - Date.parse(journey.reflection_started_at) > 180000) return "failed";
  return journey.reflection_status;
}

export default function PersonalLibrary({ demo = false, forceGuest = false }: { demo?: boolean; forceGuest?: boolean }) {
  const router = useRouter();
  const [auth, setAuth] = useState<AuthStatus>();
  const [preferGuest, setPreferGuest] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [listing, setListing] = useState<Listing>();
  const [loaded, setLoaded] = useState<Loaded>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [shelf, setShelf] = useState(false);
  const [intentDraft, setIntentDraft] = useState("");
  const [editingIntent, setEditingIntent] = useState(false);
  const [font, setFont] = useState(18);
  const [paginated, setPaginated] = useState(false);
  const [motion, setMotion] = useState(true);
  const [showReflection, setShowReflection] = useState(false);
  const [requestedId, setRequestedId] = useState<string>();
  const activeId = loaded?.journey.id;
  const running = loaded && statusOf(loaded.journey) === "generating";
  const ready = forceGuest || auth !== undefined;
  const signedIn = !forceGuest && Boolean(auth?.userId);
  const local = forceGuest || preferGuest || (ready && !signedIn && !auth?.configured);
  const choosing = ready && !local && !signedIn;
  guestActive = local;
  const root = forceGuest ? "/personal-life/demo" : "/personal-life";

  useEffect(() => {
    if (forceGuest) return;
    let cancelled = false;
    fetch("/api/auth/status", { cache: "no-store" })
      .then((response) => response.json())
      .then((status: AuthStatus) => { if (!cancelled) setAuth(status); })
      .catch(() => { if (!cancelled) setAuth({ configured: false }); });
    return () => { cancelled = true; };
  }, [forceGuest]);

  useEffect(() => {
    if (!ready || signedIn || local) return;
    const params = new URLSearchParams(location.search);
    if (params.get("journey") || params.get("shelf") === "stories") setPreferGuest(true);
  }, [ready, signedIn, local]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setRequestedId(params.get("journey") ?? undefined);
    setShelf(params.get("shelf") === "stories");
    const saved = Number(localStorage.getItem("herpara-personal-font"));
    if (saved >= 16 && saved <= 26) setFont(saved);
    setPaginated(localStorage.getItem("herpara-personal-reader") === "pages");
    setMotion(!matchMedia("(prefers-reduced-motion: reduce)").matches &&
      localStorage.getItem("herpara-personal-motion") !== "off");
  }, []);

  useEffect(() => {
    if (!ready || (!signedIn && !local)) return;
    let cancelled = false;
    request<Listing>().then((data) => { if (!cancelled) setListing(data); })
      .catch((cause: Error) => { if (!cancelled) setError(cause.message); });
    return () => { cancelled = true; };
  }, [ready, signedIn, local]);

  useEffect(() => {
    if (!requestedId || !ready || (!signedIn && !local)) return;
    let cancelled = false;
    request<Loaded>(undefined, requestedId).then((data) => {
      if (cancelled) return;
      setLoaded(present(data));
      setIntentDraft(present(data).bundle.intention);
      const hash = location.hash;
      setShowReflection(/^#(?:reflection|life-(?:insight|narrative|trajectory|choices|notes))$/.test(hash));
    }).catch((cause: Error) => { if (!cancelled) setError(cause.message); });
    return () => { cancelled = true; };
  }, [requestedId, ready, signedIn, local]);

  useEffect(() => {
    if (!activeId || !running) return;
    let cancelled = false;
    let inFlight = false;
    const timer = window.setInterval(async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const latest = await request<Loaded>(undefined, activeId);
        if (!cancelled) setLoaded(present(latest));
      } catch {
        // Preserve the already-rendered basic reflection while offline.
      } finally { inFlight = false; }
    }, 3500);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [activeId, running]);

  function present(data: Loaded) {
    if (!demo) return data;
    const raw = sessionStorage.getItem("herpara-demo-notes");
    if (!raw) return data;
    try { return { ...data, bundle: adaptPersonalPremise(data.bundle, JSON.parse(raw) as CreationNotes) }; }
    catch { return data; }
  }
  async function begin(storyId: string, awareness?: string) {
    const created = await request<{ id: string }>({ action: "start", storyId, awareness });
    await open(created.id);
  }
  const start = (storyId: string) => perform(() => begin(storyId));

  async function open(id: string, reflection = false) {
    const next = present(await request<Loaded>(undefined, id));
    setLoaded(next);
    setIntentDraft(next.bundle.intention);
    setEditingIntent(false);
    setShelf(false);
    setShowReflection(reflection);
    history.replaceState(null, "", root + "?journey=" + id + (reflection ? "#reflection" : ""));
    window.scrollTo(0, 0);
  }

  function openShelf() {
    setShelf(true);
    history.replaceState(null, "", root + "?shelf=stories");
    window.scrollTo(0, 0);
  }
  function closeShelf() {
    setShelf(false);
    history.replaceState(null, "", root);
  }

  function enterReflection() {
    if (!loaded) return;
    setShowReflection(true);
    history.replaceState(null, "", root + "?journey=" + loaded.journey.id + "#reflection");
    window.scrollTo(0, 0);
  }

  function backToEnding() {
    if (!loaded) return;
    setShowReflection(false);
    history.replaceState(null, "", root + "?journey=" + loaded.journey.id);
    window.scrollTo(0, 0);
  }

  async function showList() {
    setLoaded(undefined);
    setRequestedId(undefined);
    setShowReflection(false);
    setShelf(false);
    history.replaceState(null, "", root);
    await perform(async () => setListing(await request<Listing>()));
  }

  async function perform(action: () => Promise<void>) {
    if (pending) return;
    setPending(true);
    setError("");
    try { await action(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法继续。"); }
    finally { setPending(false); }
  }

  const facts = loaded && buildReflectionFacts(loaded.bundle, loaded.journey.choice_ids);
  const story = loaded?.bundle.story;
  const report = facts && loaded?.journey.reflection_version === REFLECTION_VERSION &&
    loaded.journey.reflection_status === "ready" ? validateReflection(loaded.journey.reflection, facts) : undefined;
  const lastStep = facts?.steps.at(-1);
  const activeChapter = facts?.next && story?.chapters[facts.next.chapterIndex];
  const feedbackDue = loaded && lastStep && loaded.journey.last_feedback < loaded.journey.revision;
  async function saveReading(action: Record<string, unknown>) {
    if (!loaded) return;
    const { journey } = await request<{ journey: PrivateJourney }>({ journeyId: loaded.journey.id,
      revision: loaded.journey.revision, ...action });
    setLoaded({ ...loaded, journey });
    if (action.action !== "choose") window.scrollTo(0, 0);
    return journey;
  }
  const reviewDue = Boolean(loaded && lastStep && facts &&
    loaded.journey.last_reviewed < loaded.journey.revision &&
    facts.points.at(-1)?.id === lastStep.chapterId && activeChapter?.id !== lastStep.chapterId);
  const reviewed = story?.chapters.find(({ id }) => id === lastStep?.chapterId);
  const earned = reviewDue && loaded ? personalJourneyFragments(loaded.bundle, loaded.journey.choice_ids).at(-1) : undefined;
  const feedbackFork = feedbackDue && story ? findFork(story, lastStep.nodeId) : undefined;
  const readerPosition = feedbackFork || facts?.next;
  const visibleSteps = feedbackFork ? facts?.steps.slice(0, -1) : facts?.steps;
  const flags = new Set(visibleSteps?.flatMap(({ option }) => option.sets));
  const screen = !loaded ? "personal" : feedbackFork ? "read"
    : reviewDue ? "chapter" : facts?.ending ? "ending" : loaded.journey.started ? "read" : "situation";
  const reflecting = showReflection && screen === "ending";
  const chapterCount = (facts?.points.length ?? 1) - 1 - (feedbackFork && reviewDue ? 1 : 0);

  function changeFont(size: number) {
    setFont(size);
    localStorage.setItem("herpara-personal-font", String(size));
  }

  function changeReadingMode() {
    setPaginated(!paginated);
    localStorage.setItem("herpara-personal-reader", paginated ? "continuous" : "pages");
  }

  return (
    <main className={`museum immersive screen-${screen}${loaded ? " personal-story-flow" : " personal-museum"}${motion ? "" : " motion-paused"}`}>
      <VortexScene active={false} paused={!motion} />
      <header className="game-hud">
        {loaded || shelf ? <button className="game-back" onClick={() => {
          if (reflecting) backToEnding();
          else if (shelf && !loaded) closeShelf();
          else void showList();
        }}>
          ← {reflecting ? "结局" : shelf && !loaded ? "返回" : "我的平行人生"}
        </button> :
          <Link className="game-back" href="/#home">← 主界面</Link>}
        <span className="game-location">{reflecting ? "综合回望" : shelf && !loaded ? "我的全部故事" : story?.card.tagline ?? "我的平行人生"}</span>
        <div className="hud-tools">
          <button className="motion-toggle" aria-label={motion ? "暂停动效" : "开启动效"} aria-pressed={!motion}
            onClick={() => { setMotion(!motion); localStorage.setItem("herpara-personal-motion", motion ? "off" : "on"); }}>
            {motion ? "Ⅱ" : "▷"}<span>动效</span>
          </button>
          <Link href="/#collection" className="my-entry" aria-label="我的">
            <span className="my-avatar" aria-hidden="true">✧</span>
            <span>我的</span>
          </Link>
        </div>
      </header>
      {error && (loaded || requestedId || error !== "请先登录账号。") && (
        <div className="pl-shell personal-story-error">
          <p className="pl-error" role="alert">{error} {loaded && <button className="pl-link"
            onClick={() => perform(() => open(loaded.journey.id))}>重新加载存档</button>}</p>
        </div>
      )}
      {!loaded && <div className={"pl-shell" + (motion ? " pl-motion" : "")}>
      {!shelf && <LaunchPanel demo={demo || local} onStart={begin} motionPaused={!motion}
        access={ready ? (local ? "guest" : choosing ? "choose" : "cloud") : "loading"}
        request={local ? guestCreationCall : launchRequest}
        onLogin={() => setLoginOpen(true)}
        onUseSample={() => { if (signedIn) router.push("/personal-life/demo"); else setPreferGuest(true); }}
        notice={local
          ? (forceGuest
            ? "这是示例旅程，留在这台设备，不写入账号，也不调用模型。开头会接上你写下的处境，后文是已经写好的《陈映真》。沿每章同一个选项走完，可以看到写好的综合回望。"
            : auth?.configured
              ? "这是留在本机的示例旅程，不调用模型，也不会写入账号。开头接上你写下的处境，后文是《陈映真》。登录后可以创建并保存自己的故事。"
              : "短信登录暂未开放。你可以先在这台设备上走完示例旅程：开头接上你写下的处境，后文是已经写好的《陈映真》。登录与生成开放后，才会按你的处境写成新故事并保存。五种碎片各一枚可以兑换一次，入口尚未接通。")
          : choosing
            ? "短信登录已开放。登录后，故事会按你的处境生成，并保存到账号。也可以先走示例：开头接上你写下的处境，后文是《陈映真》。付费和碎片兑换入口尚未接通。"
            : undefined}
        archive={listing && <ResumeCard listing={listing} pending={pending}
          onOpen={(id, reflection) => perform(() => open(id, reflection))} onShelf={openShelf} />}
        reloadLibrary={async () => { try { setListing(await request<Listing>()); } catch { /* The entry handles unavailability. */ } }} />}
      {shelf && listing && <StoryShelf listing={listing} pending={pending}
        onOpen={(id, reflection) => perform(() => open(id, reflection))}
        onReplay={(id) => start(id)}
        onDelete={(id) => {
          if (!window.confirm("删除这段私人故事、所有体验进度及回望？")) return;
          void perform(async () => {
            await request({ action: "delete_story", storyId: id });
            setListing(await request<Listing>());
          });
        }} />}
      </div>}
      {loaded && story && facts && (
        <>
          {screen === "situation" && <StoryOpening story={story} attribution={false} disabled={pending}
            footnote={<p className="pl-quiet-note">{local
              ? "开头那一句是你写下的处境。手里的资源、现实的限制和后文都是官方示例《陈映真》里已有的设定，不是按你的职业新生成的。"
              : "这是一段虚构的人生，供你体会，不作建议。"}</p>}
            onStart={() => perform(async () => { await saveReading({ action: "enter", consent: false }); })}>
            <div className="personal-intent">
              {editingIntent ? <>
                <label>这次想带进故事的问题
                  <textarea rows={2} maxLength={240} value={intentDraft} onChange={(event) => setIntentDraft(event.target.value)} />
                </label>
                <button type="button" className="secondary" disabled={pending || !intentDraft.trim()} onClick={() => perform(async () => {
                  const text = intentDraft.trim();
                  if (demo) {
                    setLoaded((current) => current && { ...current, bundle: { ...current.bundle, intention: text,
                      story: { ...current.bundle.story, situation: { ...current.bundle.story.situation, wants: text } } } });
                  } else {
                    const saved = await request<{ bundle: PersonalStory }>({ action: "intention", storyId: loaded.journey.story_id, intention: text });
                    setLoaded((current) => current && { ...current, bundle: saved.bundle });
                  }
                  setEditingIntent(false);
                })}>保存问题</button>
              </> : <>
                <p className="prose">{loaded.bundle.intention}</p>
                <button type="button" className="pl-link" onClick={() => { setIntentDraft(loaded.bundle.intention); setEditingIntent(true); }}>修改这个问题</button>
              </>}
            </div>
          </StoryOpening>}
          {screen === "read" && readerPosition && (
            <StoryReader story={story} chapterIndex={readerPosition.chapterIndex} forkIndex={readerPosition.forkIndex}
              pathStep={(facts.steps.filter((step) => step.chapterId === story.chapters[readerPosition.chapterIndex].id).length) + (feedbackFork ? 0 : 1)}
              completedChapters={chapterCount} font={font} onFontChange={changeFont}
              tools={!feedbackFork && readerPosition.fork.scenes.length > 1 && (
                <button type="button" className="reader-mode" onClick={changeReadingMode}>{paginated ? "连续阅读" : "逐页阅读"}</button>
              )}>
              {local && <p className="pl-sample-banner">后文是官方示例《陈映真》，不是按你写下的处境新生成的。</p>}
              {feedbackFork && lastStep ? <>
                <ReadingPassage fork={feedbackFork.fork} flags={flags} font={font} continuation={lastStep.option.outcome} />
                <ChoiceFeedback option={lastStep.option} disabled={pending}
                  onContinue={() => perform(async () => { await saveReading({ action: "feedback" }); })} />
              </> : <StoryBook key={loaded.journey.id + ":" + readerPosition.fork.id}
                fork={readerPosition.fork} flags={flags} font={font} initialPage={loaded.journey.scene_index}
                paginated={paginated} disabled={pending}
                onPage={(index) => {
                  if (loaded.journey.scene_index >= index) return;
                  void perform(async () => {
                    const { journey } = await request<{ journey: PrivateJourney }>({
                      action: "scene", index, journeyId: loaded.journey.id, revision: loaded.journey.revision,
                    });
                    setLoaded({ ...loaded, journey });
                  });
                }}
                onChoose={(option) => perform(async () => {
                  const journey = await saveReading({ action: "choose", choiceId: option.id });
                  if (!journey?.completed || !journey.reflection_consent) return;
                  try {
                    await request({ action: "generate", consent: true, journeyId: journey.id });
                    const updated = await request<Loaded>(undefined, journey.id);
                    setLoaded((current) => current?.journey.id === updated.journey.id &&
                      current.journey.last_feedback === updated.journey.last_feedback ? updated : current);
                  } catch { /* The basic reflection stays available and offers a retry. */ }
                })} />}
            </StoryReader>
          )}
          {screen === "chapter" && lastStep && reviewed && (
            <StoryChapterReview chapter={reviewed} chapterIndex={story.chapters.indexOf(reviewed)}
              name={story.card.name} choices={facts.steps.map(({ option }) => option)}
              fragment={local ? undefined : earned} coach={earned ? reviewed.coach[earned] : undefined} paused={!motion}
              finished={Boolean(facts.ending)} disabled={pending} onContinue={() => perform(async () => {
                await saveReading({ action: "review" });
              })}>
              {earned && <p className="muted small">{local ? "这一章的碎片没有记入「我的」。兑换入口尚未接通。" : "碎片已记入「我的」。"}</p>}
            </StoryChapterReview>
          )}
          {screen === "ending" && facts.ending && (reflecting ? (
            <div className={"pl-shell" + (motion ? " pl-motion" : "")} style={{ "--pl-reading-size": font + "px" } as React.CSSProperties}>
              <PersonalReflection key={loaded.journey.id} bundle={loaded.bundle} facts={facts} sample={local}
                report={report} status={statusOf(loaded.journey)} initialNote={loaded.journey.reflection_note}
                onReplay={() => start(loaded.journey.story_id)}
                onGenerate={async (includeNote) => {
                  await request({ action: "generate", consent: true, includeNote, journeyId: loaded.journey.id });
                  setLoaded(await request<Loaded>(undefined, loaded.journey.id));
                }}
                onSave={async (note: ReflectionNote) => {
                  const result = await request<{ journey: PrivateJourney }>({
                    action: "note", journeyId: loaded.journey.id, note,
                  });
                  setLoaded((existing) => existing && { ...existing, journey: result.journey });
                }} />
            </div>
          ) : (
            <StoryEnding story={story} ending={facts.ending} steps={facts.steps.map(({ chapterId, option }) => ({
              option, chapter: story.chapters.findIndex(({ id }) => id === chapterId) + 1,
            }))}>
              <button type="button" className="primary" onClick={enterReflection}>阅读综合回望 →</button>
              <button type="button" className="secondary" disabled={pending} onClick={() => start(loaded.journey.story_id)}>
                再走一次岔路
              </button>
            </StoryEnding>
          ))}
        </>
      )}
      <StoryChapterIntro chapterIndex={screen === "read" ? readerPosition?.chapterIndex : undefined}
        title={readerPosition ? story?.chapters[readerPosition.chapterIndex].title : undefined} journeyKey={activeId} paused={!motion} />
      <p className="game-endnote">人物与未来均为虚构 · 不替你选择人生</p>
      {loginOpen && <LoginOverlay reason="account" auth={auth ?? { configured: false }}
        onClose={() => setLoginOpen(false)}
        onGuest={() => { setLoginOpen(false); if (!signedIn) setPreferGuest(true); }}
        onSuccess={(user) => {
          setAuth({ configured: true, ...user });
          setPreferGuest(false);
          setLoginOpen(false);
          if (forceGuest) router.push("/personal-life");
        }} />}
    </main>
  );
}

function remembered(listing: Listing): Resume | undefined {
  if (listing.resume) return listing.resume;
  const journey = listing.journeys.find((item) => !item.completed) ?? listing.journeys[0];
  const story = listing.stories.find((item) => item.id === journey?.story_id) ?? listing.stories[0];
  if (!journey || !story) return;
  return {
    journeyId: journey.id, storyId: story.id, name: story.name, title: story.title, chapterTitle: "",
    chapterIndex: 0, forkIndex: 0, chapterCount: 0, completed: journey.completed, started: false,
    line: journey.completed ? "已经读完" : "可以接着读",
  };
}

function ResumeCard({ listing, pending, onOpen, onShelf }: {
  listing: Listing; pending: boolean; onOpen: (id: string, reflection: boolean) => void; onShelf: () => void;
}) {
  const card = remembered(listing);
  if (!card) return listing.stories.length
    ? <button type="button" className="pl-link" onClick={onShelf}>查看我的全部故事</button>
    : null;
  const progress = !card.started ? "还没开始读"
    : card.completed ? "已经读完"
    : card.chapterCount > 0 ? `第 ${card.chapterIndex + 1} 章 · 岔路 ${card.forkIndex + 1}` : "可以接着读";
  return <article className="pl-resume">
    <p className="eyebrow">上次读到</p>
    <h2>{card.title}</h2>
    <p className="pl-resume-place">{card.name} · {progress}</p>
    <div className="pl-resume-actions">
      <button type="button" className="primary" disabled={pending} onClick={() => onOpen(card.journeyId, card.completed)}>
        {card.completed ? "回去看看" : "继续你的故事"}
      </button>
      <button type="button" className="pl-link" onClick={onShelf}>查看全部</button>
    </div>
  </article>;
}

function StoryShelf({ listing, pending, onOpen, onReplay, onDelete }: {
  listing: Listing; pending: boolean;
  onOpen: (id: string, reflection: boolean) => void;
  onReplay: (storyId: string) => void;
  onDelete: (storyId: string) => void;
}) {
  return <section className="pl-shelf reader">
    <p className="eyebrow">HER STORIES</p>
    <h1>我的全部故事</h1>
    {listing.stories.map((entry) => {
      const journeys = listing.journeys.filter(({ story_id }) => story_id === entry.id);
      return <article key={entry.id}>
        <h2>{entry.title}</h2>
        <p className="pl-resume-place">{entry.name}</p>
        <div className="pl-actions">
          <button type="button" className="secondary" disabled={pending} onClick={() => onReplay(entry.id)}>
            {journeys.length ? "再走一次" : "开始阅读"}
          </button>
          <button type="button" className="pl-link" disabled={pending} onClick={() => onDelete(entry.id)}>删除故事</button>
        </div>
        {journeys.map((journey, index) => <button type="button" className="pl-link" key={journey.id} disabled={pending}
          onClick={() => onOpen(journey.id, journey.completed)}>
          {journey.completed ? (journey.reflection_status === "generating" ? "已走到尽头 · 回望还在写" : "回到结局") : "继续这段"} · 第 {journeys.length - index} 次
        </button>)}
      </article>;
    })}
  </section>;
}
