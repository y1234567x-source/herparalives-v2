"use client";

import { useState } from "react";
import JourneyChart from "./journey-chart";
import { DIMENSION_INFO } from "@/lib/dimensions";
import type { PersonalStory, Reflection, ReflectionFacts, ReflectionNote } from "@/lib/personal-reflection";

export const portraits = {
  tarot: "/images/personal/tarot.webp",
  silhouette: "/images/personal/silhouette.webp",
  vortex: "/images/personal/vortex.webp",
  moon: "/images/personal/moon.webp",
  dawn: "/images/personal/dawn.webp",
};
const uncertaintyLabels = {
  constraints: "真实约束",
  assumptions: "待验证的假设",
  agency: "她能改变的条件",
  external: "暂时无法掌控",
  explore: "可以在尝试中理解",
} as const;
const emptyNote: ReflectionNote = { agreement: null, note: "", selectedPrompt: null };

function Citations({ ids, facts }: { ids: string[]; facts: ReflectionFacts }) {
  return (
    <details className="pl-evidence">
      <summary>查看选择依据（{ids.length}）</summary>
      <ul>{ids.map((id) => {
        const item = facts.evidence.find((evidence) => evidence.id === id);
        return item && <li key={id}><strong>{item.chapter} · {item.kind === "choice" ? "选择" : item.kind === "echo" ? "剧情回响" : "后果"}</strong><p>{item.text}</p></li>;
      })}</ul>
    </details>
  );
}

export function PersonalPortrait({ bundle }: { bundle: PersonalStory }) {
  return <div className="pl-portrait"><img src={portraits[bundle.portrait]} alt={bundle.story.card.name + "的虚构人物牌面"} width={624} height={936} decoding="async" /></div>;
}

type Props = {
  bundle: PersonalStory;
  facts: ReflectionFacts;
  report?: Reflection;
  status: string;
  initialNote?: ReflectionNote | null;
  onGenerate: (includeNote: boolean) => Promise<void>;
  onSave: (note: ReflectionNote) => Promise<void>;
  onReplay: () => void;
  sample?: boolean;
};

export default function PersonalReflection({ bundle, facts, report, status, initialNote, onGenerate, onSave, onReplay, sample = false }: Props) {
  const [note, setNote] = useState(initialNote ?? emptyNote);
  const [consent, setConsent] = useState(false);
  const [includeNote, setIncludeNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const ending = facts.ending;
  if (!ending) return null;
  const { story } = bundle;
  const alternative = report && facts.steps.find((step) => step.option.id === report.alternativePaths.choiceId);
  const unchosen = alternative?.alternatives.find((option) => option.id === report?.alternativePaths.unchosenId);
  async function save() {
    setBusy(true);
    setNotice("");
    try { await onSave(note); setNotice("已保存到我的平行人生。"); }
    catch (error) { setNotice(error instanceof Error ? error.message : "暂时无法保存。"); }
    finally { setBusy(false); }
  }
  async function generate() {
    setBusy(true);
    setNotice("");
    try {
      if (includeNote) await onSave(note);
      await onGenerate(includeNote);
    } catch (error) { setNotice(error instanceof Error ? error.message : "深度回望暂未生成。"); }
    finally { setBusy(false); }
  }

  return (
    <article className="reader pl-scroll pl-reflection">
      <header className="pl-reflection-intro" id="life-insight">
        <div>
          <p className="eyebrow">综合回望</p>
          <h1>{report?.reflectionTitle ?? "你为她写下的人生"}</h1>
          <p className="pl-reflection-byline">{story.card.name} · {story.card.tagline}</p>
          <details className="pl-context"><summary>回看最初的探索主题</summary>
            <dl className="pl-brief">
              <dt>最初的问题</dt><dd>{bundle.originalQuestion}</dd>
              <dt>探索主题</dt><dd>{bundle.explorationTheme}</dd>
            </dl>
          </details>
        </div>
        <PersonalPortrait bundle={bundle} />
      </header>
      <nav className="pl-reflection-nav" aria-label="回望章节">
        <a href="#life-narrative">走过的路</a>
        <a href="#life-trajectory">五维轨迹</a>
        {report && <a href="#life-choices">岔路之后</a>}
        <a href="#life-notes">写给自己</a>
      </nav>
      <div className="pl-reflection-body">
      <section className="pl-section pl-narrative" id="life-narrative">
        <h2>这段人生怎样一路走来</h2>
        <p className="pl-reflection-opening">{report?.narrativeSummary ?? story.situation.wants}</p>
        {report && <ol className="pl-timeline">{report.turningPoints.map(({ choiceId, meaning }) => {
          const step = facts.steps.find(({ option }) => option.id === choiceId)!;
          return <li key={choiceId}><strong>{step.chapter} · {step.option.text}</strong><p>{meaning}</p>
            {step.option.outcome && <p className="pl-muted">{step.option.outcome}</p>}</li>;
        })}</ol>}
        <details className="pl-context"><summary>看看她获得了什么，又放下了什么</summary>
        <div className="pl-triptych">
          <div><h3>获得</h3><ul>{[...new Set(facts.steps.map(({ option }) => option.gain).filter(Boolean))].map((gain) => <li key={gain}>{gain}</li>)}</ul></div>
          <div><h3>代价</h3><ul>{(ending.losses.length ? ending.losses : facts.steps.map(({ option }) => option.cost)).filter(Boolean).map((loss, i) => <li key={i}>{loss}</li>)}</ul></div>
          <div><h3>仍在变化</h3><ul>{ending.unresolved.map((question, i) => <li key={i}>{question}</li>)}</ul></div>
        </div>
        </details>
      </section>
      <section className="pl-section" id="life-trajectory" aria-label="五维轨迹">
        <JourneyChart points={facts.points} />
        {report && <p className="pl-trend"><strong>{report.trendInterpretation.dimensions.map((dim) => DIMENSION_INFO[dim].label).join(" × ")}</strong><br />{report.trendInterpretation.text}</p>}
      </section>

      {!report && sample && (
        <section className="pl-section pl-generation" aria-label="深度回望">
          <h2>这条路上的深度回望</h2>
          <p>这是官方示例，没有按你的原话另写一份深度回望。上面的获得、代价和五维，都来自周晚实际走过的选择。你写下的问题留在这一页的开头，用来回到你自己的处境。</p>
        </section>
      )}
      {!report && !sample && (
        <section className="pl-section pl-generation" aria-label="深度回望">
          <h2>继续回望这段人生</h2>
          {status === "generating" ? <p role="status">正在生成深度回望。你可以先读基础回望，稍后回来查看。</p> : <>
            <p>{status === "failed" ? "深度回望暂未生成。你可以重试，也可以直接保存自己的觉察。" : "综合回望包含在本次体验中。你可以先读结局与选择，再决定是否生成深度回望。"}</p>
            <label><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> 同意将已确认的脱敏主题、虚构故事和本局路径发送至当前 AI 服务，生成综合回望。</label>
            <label><input type="checkbox" checked={includeNote} onChange={(e) => setIncludeNote(e.target.checked)} /> 同时提供我主动填写的觉察（选填）。</label>
            <button type="button" className="primary" onClick={generate} disabled={!consent || busy}>{status === "failed" ? "重试深度回望" : "生成深度回望"}</button>
          </>}
        </section>
      )}

      {report && <>
        <section className="pl-section" id="life-choices">
          <h2>选择背后，你可能在保护什么？</h2>
          {report.insights.map((insight) => <div className="pl-insight" key={insight.title}>
            <h3>{insight.title}</h3><p>{insight.analysis}</p><p className="pl-muted">另一种理解：{insight.otherReading}</p>
            <Citations ids={insight.evidence} facts={facts} />
          </div>)}
          {report.valueTensions.map((item) => <div className="pl-tension" key={item.firstValue + item.secondValue}>
            <div><strong>{item.firstValue}</strong><span aria-hidden="true">↔</span><strong>{item.secondValue}</strong></div>
            <p>{item.tension}</p><Citations ids={item.evidence} facts={facts} />
          </div>)}
        </section>
        <details className="pl-section pl-context">
          <summary>哪些问题可以继续留着？</summary><p>{report.unresolved.context}</p>
          <dl className="pl-constraints">{(Object.entries(uncertaintyLabels) as [keyof typeof uncertaintyLabels, string][]).map(([key, name]) =>
            <div key={key}><dt>{name}</dt><dd>{report.unresolved[key].join("；")}</dd></div>
          )}</dl>
        </details>
        {alternative && unchosen && <section className="pl-section">
          <h2>那条没有被选择的路</h2><p>{alternative.chapter} · {alternative.prompt}</p>
          <div className="pl-fork">
            {[{ option: alternative.option, chosen: true, value: report.alternativePaths.chosenValue },
              { option: unchosen, chosen: false, value: report.alternativePaths.unchosenValue }].map(({ option, chosen, value }) =>
              <div key={option.id}>
                <p className="eyebrow">{chosen ? "本局实际选择" : "故事中的既有备选 · 未发生"}</p>
                <h3>{option.text}</h3><p>{value}</p>
                {chosen && option.outcome && <p><strong>实际后果</strong>　{option.outcome}</p>}
                <dl className="pl-brief">{option.gain && <><dt>可能的获得</dt><dd>{option.gain}</dd></>}<dt>要承担的代价</dt><dd>{option.cost}</dd>{option.unknown && <><dt>未知</dt><dd>{option.unknown}</dd></>}</dl>
              </div>)}
          </div>
          <div className="pl-hypothesis"><h3>第三种可能 · Coach 假设</h3><p>{report.alternativePaths.hypothetical}</p>
            <p className="pl-muted">要成立，可能需要：{report.alternativePaths.prerequisite}</p></div>
        </section>}
        <section className="pl-section">
          <h2>从她的人生，回到你的人生</h2>
          <p className="pl-muted">{bundle.originalQuestion}</p><p>{report.realLifeBridge}</p>
          <fieldset className="pl-prompts">
            <legend>选一个想继续探索的问题</legend>
            {report.reflectionPrompts.map((prompt, index) => (
              <div key={prompt.question}>
                <label><input type="radio" name="reflection-prompt" checked={note.selectedPrompt === index}
                  onChange={() => setNote({ ...note, selectedPrompt: index })} /><span>{prompt.question}</span></label>
                <Citations ids={prompt.evidence} facts={facts} />
              </div>
            ))}
          </fieldset>
        </section>
      </>}

      <section className="pl-section pl-closing" id="life-notes">
        <h2>为这次相遇留下一句话</h2>
        {report && <blockquote>{report.closingMessage}</blockquote>}
        <p>故事中的选择提供探索线索，不定义你的现实人格。你可以认同、质疑或重新理解这份回望。</p>
        {report && <fieldset className="pl-agreement">
          <legend>这份回望与你的感受有多贴近？</legend>
          {([["agree", "认同"], ["partly", "部分认同"], ["disagree", "不认同"]] as const).map(([value, label]) =>
            <label key={value}><input type="radio" name="reflection-agreement" checked={note.agreement === value}
              onChange={() => setNote({ ...note, agreement: value })} /><span>{label}</span></label>
          )}
        </fieldset>}
        <label className="pl-writing">我的觉察（私人）<textarea value={note.note} maxLength={2000} rows={4}
          onChange={(e) => setNote({ ...note, note: e.target.value })} /></label>
        <div className="pl-actions">
          <button type="button" className="primary" onClick={save} disabled={busy}>保存回望与觉察</button>
          <button type="button" className="secondary" onClick={onReplay}>重新体验其他路径</button>
        </div>
        {notice && <p role="status">{notice}</p>}
        <details className="pl-history">
          <summary>查看全部选择（{facts.steps.length}）</summary>
          {facts.points.filter((point) => point.id !== "start").map((point) => <details key={point.id}>
            <summary>{point.label}</summary>
            <ol>{facts.steps.filter(({ chapterId }) => chapterId === point.id).map(({ option, echoes }) =>
              <li key={option.id}><strong>{option.text}</strong>
                {option.outcome && <p>{option.outcome}</p>}
                {echoes.map((echo, i) => <p className="pl-muted" key={i}>剧情回响 · {echo.text}</p>)}
              </li>
            )}</ol>
          </details>)}
        </details>
      </section>
      </div>
    </article>
  );
}
