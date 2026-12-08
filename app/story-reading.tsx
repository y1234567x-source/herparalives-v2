import type { ReactNode } from "react";
import { DIMENSION_INFO } from "@/lib/dimensions";
import type { Fork, Story, StoryOption } from "@/lib/story-schema";

export function ReadingPassage({ fork, flags, font, continuation }: {
  fork: Fork;
  flags: ReadonlySet<string>;
  font: number;
  continuation?: string;
}) {
  return <>
    {fork.echoes.filter(({ ifFlag }) => flags.has(ifFlag)).map(({ ifFlag, text }) =>
      <p className="echo" key={ifFlag}>↳ {text}</p>,
    )}
    <div className="prose" style={{ fontSize: font }}>
      {fork.scenes.flatMap((scene, sceneIndex) =>
        scene.split(/\n\s*\n/).map((paragraph, paragraphIndex) =>
          <p key={`${sceneIndex}-${paragraphIndex}`}>{paragraph}</p>,
        ),
      )}
      {continuation?.trim()
        ? continuation.split(/\n\s*\n/).map((paragraph, index) => <p key={`continuation-${index}`}>{paragraph}</p>)
        : null}
    </div>
  </>;
}

export function ReadingChoices({ fork, onChoose, disabled }: {
  fork: Fork;
  onChoose: (option: StoryOption) => void;
  disabled?: boolean;
}) {
  return <>
    <p className="choice-prompt">{fork.prompt}</p>
    <div className="options">
      {fork.options.map((option, index) => (
        <button key={option.id} onClick={() => onChoose(option)} disabled={disabled}>
          <span>{String(index + 1).padStart(2, "0")}</span>
          <span className="opt-body"><strong>{option.text}</strong></span>
          <b aria-hidden="true">↗</b>
        </button>
      ))}
    </div>
    <p className="muted small">每个选择都有获得，也有代价。</p>
  </>;
}

export function StoryReader({ story, chapterIndex, forkIndex, pathStep, completedChapters, font, onFontChange, tools, children }: {
  story: Story;
  chapterIndex: number;
  forkIndex: number;
  /** 本章实际走到的第几个选择。分叉故事的数组下标会跳号，显示用这个。 */
  pathStep?: number;
  completedChapters: number;
  font: number;
  onFontChange: (size: number) => void;
  tools?: ReactNode;
  children: ReactNode;
}) {
  const step = pathStep ?? forkIndex + 1;
  return (
    <section className="reader">
      <div className="reader-meta">
        <span>第 {chapterIndex + 1} 章 / 共 {story.chapters.length} 章 · 岔路 {step}</span>
        <div>
          {tools}
          <button type="button" aria-label="减小字号" onClick={() => onFontChange(Math.max(16, font - 2))}>A−</button>
          <button type="button" aria-label="增大字号" onClick={() => onFontChange(Math.min(26, font + 2))}>A＋</button>
        </div>
      </div>
      <div className="progress" aria-hidden="true">
        <i style={{ width: `${(completedChapters / story.chapters.length) * 100}%` }} />
      </div>
      <h1>{story.chapters[chapterIndex].title}</h1>
      {children}
    </section>
  );
}

export function ChoiceFeedback({ option, onContinue, disabled, reflection }: {
  option: StoryOption;
  onContinue: () => void;
  disabled?: boolean;
  reflection?: { text: string; turn: string } | null;
}) {
  return (
    <div className="coach choice-feedback" aria-live="polite">
      <p className="eyebrow">选择之后 · {DIMENSION_INFO[option.dimension].label}
        {option.direction === "up" ? " ↑" : " ↓"}
      </p>
      <h3>{option.text}</h3>
      <div className="delta-chips">
        {Object.entries(option.deltas).filter(([, value]) => value).map(([dimension, value]) =>
          <span key={dimension} className={(value ?? 0) > 0 ? "up" : "down"}>
            {DIMENSION_INFO[dimension as keyof typeof DIMENSION_INFO].label}{(value ?? 0) > 0 ? " +" : " "}{value}
          </span>)}
      </div>
      <p>{option.reason}</p>
      {option.outcome && option.outcome !== option.reason && (
        <div className="choice-outcome">
          {option.outcome.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        </div>
      )}
      <div className="feedback-grid">
        <div><small>获得</small><p>{option.gain ?? "—"}</p></div>
        <div><small>代价</small><p>{option.cost}</p></div>
        <div><small>仍然未知</small><p>{option.unknown ?? "—"}</p></div>
      </div>
      {reflection && (
        <div className="reflection-block">
          <span>✧ 隔一段时间，回头看这几次</span>
          <p>{reflection.text}</p>
          <small>{reflection.turn}</small>
        </div>
      )}
      <button className="primary" disabled={disabled} onClick={onContinue}>继续这段人生 →</button>
    </div>
  );
}
