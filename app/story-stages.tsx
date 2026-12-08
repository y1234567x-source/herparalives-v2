"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { DIMENSIONS, DIMENSION_INFO, type Dimension } from "@/lib/dimensions";
import { journeyState } from "@/lib/journey";
import type { Story, StoryOption } from "@/lib/story-schema";

export function StoryChapterIntro({ chapterIndex, title, journeyKey, paused }: {
  chapterIndex?: number; title?: string; journeyKey?: string; paused: boolean;
}) {
  const previousChapter = useRef<string>(undefined);
  const [intro, setIntro] = useState<{ chapterIndex: number; title: string }>();
  // Set the chapter curtain before paint so the reader text never flashes first.
  useLayoutEffect(() => {
    if (chapterIndex === undefined || !title || paused || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setIntro(undefined);
      return;
    }
    const key = `${journeyKey}:${chapterIndex}`;
    if (previousChapter.current === key) return;
    previousChapter.current = key;
    setIntro({ chapterIndex, title });
    const timer = window.setTimeout(() => setIntro(undefined), 1800);
    return () => window.clearTimeout(timer);
  }, [chapterIndex, journeyKey, paused, title]);
  if (!intro || paused || chapterIndex === undefined) return null;
  return <div className="chapter-intro" key={`${journeyKey}:${intro.chapterIndex}`} aria-hidden="true">
    <div className="chapter-intro-inner">
      <span>CHAPTER {String(intro.chapterIndex + 1).padStart(2, "0")}</span>
      <strong>{intro.title}</strong>
    </div>
  </div>;
}

export function StoryOpening({ story, onStart, disabled, children, attribution = true, footnote }: {
  story: Story;
  onStart: () => void;
  disabled?: boolean;
  children?: ReactNode;
  attribution?: boolean;
  footnote?: ReactNode;
}) {
  return (
    <section className="reader">
      <p className="eyebrow">BEFORE THE STORY BEGINS</p>
      <h1>先认识一下，{story.card.name}。</h1>
      {attribution && <p className="notice">
        {story.status === "placeholder"
          ? "原创虚构开发样篇 · AI 辅助起草 · 尚未内容审校"
          : story.inspiredBy
            ? "灵感来自 " + story.inspiredBy.person + " · " + story.inspiredBy.note
            : "原创虚构人物"}
        {story.aiAssisted && story.status !== "placeholder" ? " · AI 辅助创作" : ""}
      </p>}
      <p className="prose">{story.situation.who}</p>
      <h3>她想要什么</h3>
      <p className="prose">{story.situation.wants}</p>
      <div className="situation-grid">
        <div>
          <h3>手里的资源</h3>
          {story.situation.resources.map((item) => <p key={item}>＋ {item}</p>)}
        </div>
        <div>
          <h3>现实的限制</h3>
          {story.situation.constraints.map((item) => <p key={item}>· {item}</p>)}
        </div>
      </div>
      {children}
      <button className="primary" disabled={disabled} onClick={onStart}>故事从这里开始 →</button>
      {footnote}
    </section>
  );
}

function Radar({ choices, name }: { choices: StoryOption[]; name: string }) {
  const state = journeyState(choices);
  const point = (index: number, radius: number) => {
    const angle = (index * Math.PI * 2) / DIMENSIONS.length;
    return `${110 + Math.sin(angle) * radius},${110 - Math.cos(angle) * radius}`;
  };
  return (
    <svg viewBox="0 0 220 220" className="radar" role="img" aria-label={name + "的五维处境示意，无数字评分"}>
      {[35, 60, 85].map((radius) => (
        <polygon key={radius} points={DIMENSIONS.map((_, index) => point(index, radius)).join(" ")}
          fill="none" stroke="#ddd8df" />
      ))}
      <polygon points={DIMENSIONS.map((dim, index) => point(index, Math.max(0, Math.min(85, 35 + state[dim] * 5)))).join(" ")}
        fill="#9d8eb642" stroke="#88749f" strokeWidth="2" />
      {DIMENSIONS.map((dim, index) => {
        const [x, y] = point(index, 100).split(",");
        return <text key={dim} x={x} y={y} textAnchor="middle" dominantBaseline="middle" fill={DIMENSION_INFO[dim].color}
          fontSize="12">{DIMENSION_INFO[dim].label}</text>;
      })}
    </svg>
  );
}

export function StoryChapterReview({ chapter, chapterIndex, name, choices, coach, fragment, paused = false, finished, onContinue, disabled, children }: {
  chapter: Story["chapters"][number];
  chapterIndex: number;
  coach?: string;
  fragment?: Dimension;
  paused?: boolean;
  name: string;
  choices: StoryOption[];
  finished: boolean;
  onContinue: () => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const recapRef = useRef<HTMLElement>(null);
  const fragmentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const card = fragmentRef.current;
    const reducedMotion = paused || matchMedia("(prefers-reduced-motion: reduce)").matches;
    const observer = !reducedMotion && card && typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        card.classList.add("is-inview");
        observer?.disconnect();
      }, { threshold: 0.35 })
      : null;
    if (observer && card) observer.observe(card);
    else card?.classList.add("is-inview");
    const timer = window.setTimeout(() => {
      const target = card ?? recapRef.current?.querySelector(".radar");
      target?.scrollIntoView({ block: "center", behavior: reducedMotion ? "instant" : "smooth" });
    }, 120);
    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [chapterIndex, fragment, paused]);
  return (
    <section className="reader chapter-recap" ref={recapRef}>
      <p className="eyebrow">A MOMENT TO LOOK BACK</p>
      <div className="recap-head">
        <span className="chapter-number">{String(chapterIndex + 1).padStart(2, "0")}</span>
        <h1>{chapter.title}</h1>
        <p className="recap-label">章末回望</p>
      </div>
      <Radar choices={choices} name={name} />
      <p className="muted center small">五维描述{name}的处境，不是你的分数。</p>
      <div className="coach"><span>✧ 一点回望</span><p>{coach ?? chapter.coachDefault}</p></div>
      {fragment && <div className="fragment-pop" ref={fragmentRef}>
        <span className="fragment-star" aria-hidden="true">✦</span>
        <div><small>获得一枚碎片</small><strong>{DIMENSION_INFO[fragment].label}</strong></div>
      </div>}
      {children}
      <button className="primary" disabled={disabled} onClick={onContinue}>
        {finished ? "走向结局与回望" : "翻开下一章"} →
      </button>
    </section>
  );
}

export function StoryEnding({ story, ending, steps, beforeActions, children }: {
  story: Story;
  ending: Story["endings"][number];
  steps: { option: StoryOption; chapter: number }[];
  beforeActions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="reader">
      <p className="eyebrow">AN ENDING, AND A BEGINNING</p>
      <h1>{ending.title}</h1>
      <p className="prose">{ending.text}</p>
      <Radar choices={steps.map(({ option }) => option)} name={story.card.name} />
      {ending.analysis && (
        <div className="ending-analysis">
          {ending.analysis.protected.length > 0 && (
            <section>
              <small>这一路，她反复在保护</small>
              <ul>{ending.analysis.protected.map((item) => <li key={item}>{item}</li>)}</ul>
            </section>
          )}
          {ending.analysis.givenUp.length > 0 && (
            <section>
              <small>以及反复被放下的</small>
              <ul>{ending.analysis.givenUp.map((item) => <li key={item}>{item}</li>)}</ul>
            </section>
          )}
        </div>
      )}
      {ending.losses.length > 0 && (
        <div className="ending-losses">
          <h3>{ending.title}，代价是</h3>
          <ul>{ending.losses.map((item) => <li key={item}>{item}</li>)}</ul>
          {ending.unresolved.length > 0 && (
            <>
              <small>还没解决的</small>
              <ul>{ending.unresolved.map((item) => <li key={item}>{item}</li>)}</ul>
            </>
          )}
        </div>
      )}
      {ending.analysis && ending.analysis.turningPoints.length > 0 && (
        <div className="ending-turns">
          <h3>回头看，转折发生在这些地方</h3>
          <ol>
            {ending.analysis.turningPoints.map((turn) => {
              const picked = steps.find(({ option }) => option.id === turn.choiceId)?.option;
              return (
                <li key={turn.choiceId}>
                  <strong>{picked?.text ?? "那一次选择"}</strong>
                  <p>{turn.note}</p>
                </li>
              );
            })}
          </ol>
        </div>
      )}
      <h3>这一路，你替她做过的选择</h3>
      <ol className="choice-history">
        {steps.map(({ option, chapter }) => <li key={option.id}>
          <small>第 {chapter} 章 · {DIMENSION_INFO[option.dimension].label}</small>{option.text}
        </li>)}
      </ol>
      <div className="coach"><span>✧ 留给自己的问题</span><p>{story.closingQuestion}</p></div>
      {beforeActions}
      <div className="actions">{children}</div>
    </section>
  );
}
