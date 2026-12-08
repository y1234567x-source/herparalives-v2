"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DIMENSION_INFO } from "@/lib/dimensions";
import { sampleStory } from "@/content/stories/sample";
import { storyCatalog } from "@/content/stories/catalog";
import GameMenu from "./game-menu";
import StoryHall from "./story-hall";
import { ChoiceFeedback, ReadingChoices, ReadingPassage, StoryReader } from "./story-reading";
import { StoryChapterIntro, StoryChapterReview, StoryEnding, StoryOpening } from "./story-stages";
import VortexScene from "./vortex-scene";
import MySpace from "./my-space";
import LoginOverlay from "./login-overlay";
import type { AuthStatus } from "@/lib/auth-contract";
import type { JourneyRecord } from "@/lib/local-library";
import { restoreJourney } from "@/lib/local-library";
import { useJourneyLibrary } from "@/lib/use-journey-library";
import type { Story, StoryOption } from "@/lib/story-schema";
import {
  chapterNumberAt,
  chooseEnding,
  earnedFragments,
  maxPathLength,
  traverse,
} from "@/lib/journey";
import { resolveGameScreen, screenForRestoredPath, type GameScreen } from "@/lib/game-navigation";
import ShareControls from "./share-controls";
import StorySurvey from "./story-survey";

type View = GameScreen;
export default function Experience({ demo = false }: { demo?: boolean }) {
  const router = useRouter();
  const [view, setView] = useState<View>("home");
  const [choices, setChoices] = useState<StoryOption[]>([]);
  const [feedback, setFeedback] = useState<StoryOption | null>(null);
  const [font, setFont] = useState(18);
  const [story, setStory] = useState<Story>(sampleStory);
  const [saved, setSaved] = useState("");
  const [auth, setAuth] = useState<AuthStatus>({ configured: false });
  const {
    library,
    status: syncStatus,
    persist,
    sync,
    guestCount,
    importGuest,
    ready: libraryReady,
  } = useJourneyLibrary(auth.userId);
  const [login, setLogin] = useState<"draw" | "account" | null>(null);
  const [motionPaused, setMotionPaused] = useState(false);
  const pendingDraw = useRef<(() => void) | null>(null);
  const guestDrawAllowed = useRef(false);
  const runId = useRef<string | null>(null);
  const authVersion = useRef(0);
  const [authReady, setAuthReady] = useState(false);
  const [booted, setBooted] = useState(false);
  const ownerRef = useRef<string | null>(null);
  useEffect(() => {
    setLogin(null);
    pendingDraw.current = null;
  }, [view]);
  useEffect(() => {
    let controller: AbortController;
    const refreshAuth = () => {
      controller?.abort();
      controller = new AbortController();
      const version = authVersion.current;
      fetch("/api/auth/status", { signal: controller.signal })
        .then((r) => {
          if (!r.ok) throw new Error("Auth temporarily unavailable");
          return r.json();
        })
        .then((status: AuthStatus) => {
          if (version === authVersion.current) setAuth(status);
        })
        .catch(() => {})
        .finally(() => {
          if (version === authVersion.current) setAuthReady(true);
        });
    };
    refreshAuth();
    window.addEventListener("focus", refreshAuth);
    return () => {
      controller?.abort();
      window.removeEventListener("focus", refreshAuth);
    };
  }, []);
  useEffect(() => {
    if (!authReady) return;
    const owner = auth.userId ?? "";
    if (ownerRef.current === null) {
      ownerRef.current = owner;
      return;
    }
    if (ownerRef.current === owner) return;
    ownerRef.current = owner;
    setChoices([]);
    setFeedback(null);
    runId.current = null;
    setStory(sampleStory);
    if (["read", "chapter", "ending", "situation"].includes(view)) {
      window.history.replaceState(null, "", "#collection");
      setView("collection");
    }
  }, [auth.userId, authReady]);
  const totalChoices = maxPathLength(story);
  // 按故事图逐屏推进：选项可以用 next 跳支线或汇合，不能只看选择次数算位置。
  const path = traverse(story, choices);
  // 阅读页永远显示"当前所在"的章；章末页才显示刚走完的那一章。
  const readerChapterIndex =
    path.current?.chapterIndex ?? Math.max(0, story.chapters.length - 1);
  const readerChapter = story.chapters[readerChapterIndex];
  const forkIndex =
    path.current?.forkIndex ?? Math.max(0, readerChapter.forks.length - 1);
  const visibleForkIndex = path.current
    ? Math.min(readerChapter.forks.length - 1, path.chapterCounts[readerChapterIndex] ?? 0)
    : forkIndex;
  const fork = path.current?.fork ?? readerChapter.forks[forkIndex];
  const chapter = path.chapterJustCompleted
    ? story.chapters[path.completedChapterIndex ?? 0]
    : readerChapter;
  const fragments = earnedFragments(story, choices);
  const lastFragment = fragments.at(-1);
  const recapIndex = path.completedChapterIndex ?? readerChapterIndex;
  const flags = new Set(choices.flatMap((c) => c.sets));
  const ending = chooseEnding(story, choices);
  // 累积回望：每 2 次选择出现一次，把最近两次连起来说。
  const reflection = (() => {
    if (!feedback) return null;
    const recent = [...choices, feedback].slice(-2);
    if (recent.length < 2) return null;
    const [a, b] = recent;
    const same = a.dimension === b.dimension;
    const aName = DIMENSION_INFO[a.dimension].label;
    const bName = DIMENSION_INFO[b.dimension].label;
    const text = same
      ? `这两次你都在往「${aName}」上走。一次可以算偶然，连着两次，它开始像一种选择倾向。`
      : `前一次你顾的是「${aName}」，这一次转向了「${bName}」。同一个处境里，你把力气换了地方。`;
    const turn = `代价上，你先付了「${a.cost.slice(0, 18)}…」，又付了「${b.cost.slice(0, 18)}…」。`;
    return { text, turn };
  })();
  const choiceCount = useRef(choices.length);
  choiceCount.current = choices.length;
  const totalCount = useRef(totalChoices);
  totalCount.current = totalChoices;
  const boundariesRef = useRef(path.boundaries);
  boundariesRef.current = path.boundaries;
  const finishedRef = useRef(path.finished);
  finishedRef.current = path.finished;
  useEffect(() => {
    const syncScreen = () => {
      if (!booted) return;
      const screen = window.location.hash.slice(1);
      if (screen === "personal") {
        router.replace("/personal-life");
        return;
      }
      setView(
        resolveGameScreen(
          screen,
          choiceCount.current,
          totalCount.current,
          boundariesRef.current,
          finishedRef.current,
        ),
      );
      window.scrollTo(0, 0);
    };
    syncScreen();
    window.addEventListener("popstate", syncScreen);
    window.addEventListener("hashchange", syncScreen);
    return () => {
      window.removeEventListener("popstate", syncScreen);
      window.removeEventListener("hashchange", syncScreen);
    };
  }, [router, booted]);
  useEffect(() => {
    if (!authReady || !libraryReady || booted) return;
    const screen = window.location.hash.slice(1);
    const playing = ["situation", "read", "chapter", "ending"].includes(screen);
    const record = library.find((item) => item.choiceIds.length > 0);
    if (playing && record) resumeRecord(record);
    setBooted(true);
  }, [authReady, libraryReady, booted, library]);
  const go = (v: View) => {
    if (window.location.hash !== "#" + v)
      window.history.pushState(null, "", "#" + v);
    setView(v);
    window.scrollTo(0, 0);
  };
  const persistJourney = (updated: StoryOption[]) => {
    if (!runId.current) runId.current = crypto.randomUUID();
    const record: JourneyRecord = {
      id: runId.current,
      storyId: story.id,
      choiceIds: updated.map((o) => o.id),
      updatedAt: new Date().toISOString(),
    };
    runId.current = persist(record);
  };
  const resumeRecord = (record: JourneyRecord) => {
    const restored = restoreJourney(
      record,
      storyCatalog.map((e) => e.story),
    );
    if (!restored) return;
    setStory(restored.story);
    setChoices(restored.choices);
    setFeedback(null);
    runId.current = record.id;
    const restoredPath = traverse(restored.story, restored.choices);
    go(screenForRestoredPath(restored.choices.length, restoredPath.finished, restoredPath.chapterJustCompleted));
  };
  const requestDraw = (action: () => void) => {
    if (auth.userLabel || guestDrawAllowed.current) {
      action();
      return;
    }
    pendingDraw.current = action;
    setLogin("draw");
  };
  const closeLogin = () => {
    setLogin(null);
    pendingDraw.current = null;
  };
  const continueGuest = () => {
    guestDrawAllowed.current = true;
    setLogin(null);
    const action = pendingDraw.current;
    pendingDraw.current = null;
    action?.();
  };
  const signedIn = (user: { userId: string; userLabel: string }) => {
    authVersion.current++;
    setAuth({ ...auth, ...user });
    setLogin(null);
    const action = pendingDraw.current;
    pendingDraw.current = null;
    action?.();
  };
  const logout = async () => {
    authVersion.current++;
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (response.ok) setAuth({ configured: auth.configured });
      else setSaved("暂时无法退出登录，请稍后再试。");
    } catch {
      setSaved("暂时无法退出登录，请稍后再试。");
    }
  };
  const start = (selected: Story = story) => {
    runId.current = crypto.randomUUID();
    setStory(selected);
    setChoices([]);
    setFeedback(null);
    setSaved("");
    go("situation");
  };
  const next = () => {
    if (!feedback) return;
    const updated = [...choices, feedback];
    persistJourney(updated);
    setChoices(updated);
    setFeedback(null);
    const after = traverse(story, updated);
    go(
      after.chapterJustCompleted
        ? "chapter"
        : after.finished
          ? "ending"
          : "read",
    );
  };
  return (
    <>
    <main
      className={
        "museum immersive screen-" +
        view +
        (motionPaused ? " motion-paused" : "")
      }
    >
      <VortexScene active={view === "home"} paused={motionPaused} />
      <header className={"game-hud" + (view === "home" ? " home-hud" : "")}>
        {view === "home" ? (
          <button className="game-wordmark" onClick={() => go("home")}>
            H
            <span>
              HERPARALIVES<small>她的平行人生</small>
            </span>
          </button>
        ) : (
          <>
            <button
              className="game-back"
              onClick={() =>
                go(
                  view === "hall" ||
                    view === "collection"
                    ? "home"
                    : "hall",
                )
              }
            >
              ←{" "}
              {view === "hall" || view === "collection"
                ? "主界面"
                : "故事馆"}
            </button>
            <span className="game-location">
              {view === "hall"
                ? "她们的平行人生 / 故事馆"
                : view === "collection"
                  ? "我的 · 人生收藏"
                  : story.card.tagline}
            </span>
          </>
        )}
        <div className="hud-tools">
          <button
            className="motion-toggle"
            aria-label={motionPaused ? "开启动效" : "暂停动效"}
            aria-pressed={motionPaused}
            onClick={() => setMotionPaused(!motionPaused)}
          >
            {motionPaused ? "▷" : "Ⅱ"}
            <span>动效</span>
          </button>
          <button
            className="my-entry"
            onClick={() => go("collection")}
            aria-label="我的"
          >
            <span className="my-avatar" aria-hidden="true">
              ✧
            </span>
            <span>我的</span>
            {auth.userLabel && <i className="signed-in-dot" />}
          </button>
        </div>
      </header>
      {view === "home" && (
        <GameMenu
          onEnter={() => go("hall")}
          onPersonal={() => router.push("/personal-life")}
          share={<ShareControls />}
          onContinue={
            choices.length
              ? () => go(screenForRestoredPath(choices.length, path.finished, path.chapterJustCompleted))
              : library[0]
                ? () => resumeRecord(library[0])
                : undefined
          }
        />
      )}
      {view === "hall" && (
        <StoryHall onStart={start} onRequestDraw={requestDraw} share={<ShareControls />} />
      )}
      {view === "situation" && <StoryOpening story={story} onStart={() => go("read")} />}
      {view === "read" && (
        <StoryReader story={story} chapterIndex={readerChapterIndex} forkIndex={visibleForkIndex}
          pathStep={(path.chapterCounts[readerChapterIndex] ?? 0) + 1}
          completedChapters={path.boundaries.length} font={font} onFontChange={setFont}>
          <ReadingPassage fork={fork} flags={flags} font={font} />
          {feedback ? <ChoiceFeedback option={feedback} onContinue={next} reflection={reflection} />
            : <ReadingChoices fork={fork} onChoose={setFeedback} />}
        </StoryReader>
      )}
      {view === "chapter" && (
        <StoryChapterReview chapter={chapter} chapterIndex={recapIndex} name={story.card.name}
          choices={choices} coach={lastFragment ? chapter.coach[lastFragment] : undefined} fragment={lastFragment} paused={motionPaused}
          finished={path.finished} onContinue={() => go(path.finished ? "ending" : "read")}>
          <p className="muted small">
            碎片取本章最常出现的维度；各维度次数相同时，以最后一次为准。
          </p>
        </StoryChapterReview>
      )}
      {view === "ending" && (
        <StoryEnding story={story} ending={ending}
          steps={choices.map((option, index) => ({ option, chapter: chapterNumberAt(index, path.boundaries) }))}
          beforeActions={
            <>
              {path.finished && runId.current && (
                <StorySurvey
                  key={story.id + ":" + runId.current}
                  storyId={story.id}
                  storyVersion={story.version}
                  experienceId={runId.current}
                />
              )}
              <ShareControls />
            </>
          }>
          <button className="primary" onClick={() => go("coach")}>听 Life Coach 的最后一次回望 →</button>
          <button className="primary" onClick={() => go("collection")}>看看收集的碎片 →</button>
          <button className="secondary" onClick={() => go("chapter")}>再看章末回望</button>
          <button className="secondary" onClick={() => start()}>再走一次岔路</button>
        </StoryEnding>
      )}
      {view === "coach" && (
        <section className="reader coach-page">
          <p className="eyebrow">LIFE COACH · 最后一次回望</p>
          <h1>你替她做完的每一个选择，都指向同一个问题</h1>
          <p className="coach-lead">
            这不是对你人生的判断。只是一面镜子，把你自己做过的事重新摆给你看。
          </p>
          {ending.analysis?.mirror ? (
            <>
              <div className="coach mirror-block">
                <span>✧ 我看到的模式</span>
                <p>{ending.analysis.mirror.pattern}</p>
              </div>
              <div className="coach mirror-block">
                <span>✧ 这里有一处矛盾</span>
                <p>{ending.analysis.mirror.tension}</p>
              </div>
              <div className="coach mirror-block">
                <span>✧ 你大概没有说出口的</span>
                <p>{ending.analysis.mirror.unspoken}</p>
              </div>
              <div className="coach coach-hero">
                <span>✧ 留给自己的问题</span>
                <p className="coach-question">{ending.analysis.mirror.question}</p>
              </div>
            </>
          ) : (
            <>
              <div className="coach coach-hero">
                <span>✧ 留给自己的问题</span>
                <p className="coach-question">{story.closingQuestion}</p>
              </div>
              {ending.analysis?.protected.length ? (
                <div className="coach mirror-block">
                  <span>✧ 你反复回到的那件事</span>
                  <p>{ending.analysis.protected.join("、")}。</p>
                  <small>而每一次选择，都有代价落在那之外的地方。</small>
                </div>
              ) : null}
              {ending.analysis?.givenUp.length ? (
                <div className="coach mirror-block">
                  <span>✧ 你反复放下的</span>
                  <p>{ending.analysis.givenUp.join("、")}。</p>
                  <small>这些不一定写在你说过的话里，但都写在你做过的选择里。</small>
                </div>
              ) : null}
            </>
          )}
          <div className="coach-actions">
            <button className="primary" onClick={() => go("collection")}>
              看看收集的碎片 →
            </button>
            <button className="secondary" onClick={() => start()}>
              再走一次岔路
            </button>
          </div>
        </section>
      )}
      {view === "collection" && (
        <MySpace
          records={library}
          userLabel={auth.userLabel}
          userId={auth.userId}
          demo={demo}
          syncStatus={syncStatus}
          onSync={
            auth.userId
              ? () => {
                  void sync();
                }
              : undefined
          }
          guestCount={guestCount}
          onImportGuest={importGuest}
          onLogin={() => setLogin("account")}
          onLogout={logout}
          onResume={resumeRecord}
          onExplore={() => go("hall")}
        />
      )}
      {view !== "home" && (
        <p className="game-endnote">人物与未来均为虚构 · 不替你选择人生</p>
      )}
      {(saved || syncStatus.startsWith("本机存储不可用")) && (
        <p className="storage-status" role="status">
          {saved || syncStatus}
        </p>
      )}
      {login && (
        <LoginOverlay
          reason={login}
          auth={auth}
          onClose={closeLogin}
          onGuest={continueGuest}
          onSuccess={signedIn}
        />
      )}
    </main>
    <StoryChapterIntro chapterIndex={view === "read" ? readerChapterIndex : undefined}
      title={readerChapter.title} journeyKey={runId.current ?? story.id} paused={motionPaused} />
    </>
  );
}
