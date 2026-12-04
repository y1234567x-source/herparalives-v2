"use client";

import { useEffect, useState } from "react";
import { drawOptions, INSPIRATION_CARDS, ROUNDS } from "@/lib/personal-ritual";
import type { GenerationSummary } from "@/server/personal-generation-store";
import { launchRequest } from "./launch-request";

type Card = typeof INSPIRATION_CARDS[number];
export function jobLabel(job: GenerationSummary, sample = false) {
  if (sample) {
    if (job.status === "draft") return "示例草稿";
    if (job.status === "failed") return "示例没有打开";
    if (job.status === "ready") return "示例故事已准备好";
    return "正在打开示例故事";
  }
  if (job.status === "draft") return "脱敏草稿";
  if (job.status === "failed") return "生成已暂停";
  if (job.status === "ready") return "故事已准备好";
  if (!job.stage) return "构思全局故事蓝图";
  const chapter = Math.ceil(job.stage / 2);
  return job.stage % 2 ? `准备第 ${chapter} 章` : `审校第 ${chapter} 章`;
}
export default function Departure({ initial, onExit, onStart, motionPaused, request = launchRequest, sample = false }: {
  initial: GenerationSummary;
  onExit: () => void;
  onStart: (id: string) => Promise<void>;
  motionPaused: boolean;
  request?: typeof launchRequest;
  sample?: boolean;
}) {
  const [job, setJob] = useState(initial);
  const [round, setRound] = useState(0);
  const [cards, setCards] = useState(() => drawOptions(0, []));
  const [history, setHistory] = useState<Card[]>([]);
  const [openId, setOpenId] = useState<string>();
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const completedChapters = job.status === "ready" ? 5 : Math.floor(Math.max(0, job.stage - 1) / 2);
  const active = job.status === "queued" || job.status === "running";

  useEffect(() => {
    if (!active || paused) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      try {
        const updated = await request<{ job?: GenerationSummary; busy?: boolean }>(
          { action: "advance", id: initial.id }, undefined, controller.signal);
        if (controller.signal.aborted) return;
        if (updated.job) {
          setJob(updated.job);
          if (!["queued", "running"].includes(updated.job.status)) return;
        } else if (updated.busy) {
          const current = await request<{ job: GenerationSummary }>(undefined, initial.id, controller.signal);
          setJob(current.job);
          if (!["queued", "running"].includes(current.job.status)) return;
        }
        timer = setTimeout(tick, updated.busy ? 4500 : 400);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "任务暂时无法连接。");
        setPaused(true);
      }
    }
    timer = setTimeout(tick, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [initial.id, active, paused, request]);

  async function action(run: () => Promise<void>) {
    setBusy(true); setError("");
    try { await run(); }
    catch (cause) { setPaused(false); setError(cause instanceof Error ? cause.message : "暂时无法继续。"); }
    finally { setBusy(false); }
  }
  function nextRound(next: number) {
    setRound(next);
    setCards(next < ROUNDS.length ? drawOptions(next, history.map(({ id }) => id)) : []);
    setOpenId(undefined);
  }
  const opened = cards.find((card) => card.id === openId);
  const unopened = cards.filter((card) => !history.some((item) => item.id === card.id));
  function enterStory() {
    if (!job.story_id) return;
    const go = () => action(() => onStart(job.story_id!));
    if (motionPaused || matchMedia("(prefers-reduced-motion: reduce)").matches) { void go(); return; }
    setLeaving(true);
    window.setTimeout(() => { void go(); }, 680);
  }
  return <section className={"reader pl-departure" + (leaving ? " is-leaving" : "")}>
    <div className="pl-ritual-intro">
      <h1>去见另一个她</h1>

    </div>
    <fieldset disabled={busy} className="pl-ritual-stage">
      {round < ROUNDS.length && <p className="pl-round-title">{ROUNDS[round]}</p>}
      {cards.length > 0 && <div className="pl-card-hand">{cards.map((card) =>
        <div key={card.id} className={"pl-flip" + (openId === card.id ? " is-open" : "")}>
          <button type="button" className="pl-flip-face pl-flip-back" aria-label={`翻开${card.name}`}
            onClick={() => { setOpenId(card.id); setHistory((previous) => previous.some((item) => item.id === card.id) ? previous : [...previous, card]); }}>
            <span className="pl-back-pattern" aria-hidden="true" />
            <span className="pl-back-seal" aria-hidden="true">✧</span>
            <span className="pl-back-caption" aria-hidden="true">翻开一张牌</span>
          </button>
          <div className="pl-flip-face pl-flip-front" aria-hidden={openId !== card.id} inert={openId === card.id ? undefined : true}>
            <p aria-hidden="true" className="pl-card-symbol">{card.symbol}</p>
            <h3>{card.name}</h3>
            <span className="pl-card-meaning">{card.meaning}</span>
            <p className="pl-card-message">{card.reading}</p>
            <blockquote>{card.prompt}</blockquote>
            <button type="button" className="secondary" onClick={() => {
              if (unopened.length) { setOpenId(undefined); return; }
              nextRound(Math.min(round + 1, ROUNDS.length));
            }}>
              {unopened.length ? "翻开其余的牌" : round < ROUNDS.length - 1 ? "下一轮" : "收起"}
            </button>
          </div>
        </div>)}</div>}
      <div className="pl-actions">
        {round < ROUNDS.length ? <>
          {!opened && <button type="button" className="pl-link" onClick={() => nextRound(round + 1)}>跳过这一轮</button>}
          <button type="button" className="pl-link" onClick={() => nextRound(ROUNDS.length)}>结束抽卡</button>
        </> : history.length < INSPIRATION_CARDS.length &&
          <button type="button" className="secondary" onClick={() => { setOpenId(undefined); setCards(drawOptions(round, history.map(({ id }) => id))); }}>自由抽牌</button>}
      </div>
      {job.status === "ready" && job.story_id && <button type="button" className="primary pl-ritual-enter" onClick={enterStory}>{sample ? "打开示例故事" : "打开专属故事"}</button>}
      <div className="pl-ritual-footer">
      <div className="pl-generation-status">
        <p role="status">{jobLabel(job, sample)}<small>{sample ? "示例故事，不调用模型" : `${completedChapters} / 5 章已审校`}</small></p>
        <progress max={5} value={completedChapters} aria-label="故事审校进度" />
      </div>
      {active && <p className="pl-wait-note">{sample ? "可以先抽牌。示例故事马上就能读。" : "留在这里，故事会继续准备。"}</p>}
      {error && <p role="alert" className="pl-error">{error}</p>}
      {paused && active && <button className="secondary" onClick={() => { setError(""); setPaused(false); }}>恢复连接</button>}
      {job.status === "failed" && <button className="primary" disabled={busy} onClick={() => action(async () => {
        const updated = await request<{ job: GenerationSummary }>({ action: "retry", id: job.id });
        setJob(updated.job); setPaused(false);
      })}>从上一个已保存阶段重试</button>}
      {history.length > 0 && <details className="pl-ritual-options"><summary>回看已抽到的牌</summary>
        <ul>{history.map((card) => <li key={card.id}>{card.name} · {card.prompt}</li>)}</ul>
      </details>}
      <div className="pl-actions">
        <button className="pl-link" onClick={onExit}>返回我的人生</button>
        {job.status !== "ready" && <button className="pl-link" onClick={() => {
          if (!window.confirm(sample ? "离开这次示例？已写的设定会从这台设备删除。" : "取消这次生成并删除这份私人设定？已预留的开启次数会释放。")) return;
          setPaused(true);
          void action(async () => { await request({ action: "cancel", id: job.id }); onExit(); });
        }}>{sample ? "离开示例" : "取消生成"}</button>}
      </div>
      </div>
    </fieldset>
  </section>;
}
