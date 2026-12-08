"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { Creation } from "@/lib/personal-creation";
import type { GenerationSummary } from "@/server/personal-generation-store";
import CreationWizard from "./creation-wizard";
import Departure, { jobLabel } from "./departure";
import { launchRequest } from "./launch-request";

type Overview = { eligible: boolean; remaining: number; jobs: GenerationSummary[]; modelAvailable: boolean };
type Access = "loading" | "choose" | "guest" | "cloud";
export default function LaunchPanel({ onStart, reloadLibrary, demo = false, archive, motionPaused, access = "cloud", request = launchRequest, onLogin, onUseSample, notice }: {
  onStart: (id: string) => Promise<void>;
  demo?: boolean;
  archive?: ReactNode;
  motionPaused: boolean;
  reloadLibrary: () => Promise<void>;
  access?: Access;
  request?: typeof launchRequest;
  onLogin?: () => void;
  onUseSample?: () => void;
  notice?: string;
}) {
  const [data, setData] = useState<Overview>();
  const [draft, setDraft] = useState<{ id: string; creation?: Creation }>();
  const [job, setJob] = useState<GenerationSummary>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(access === "cloud" || access === "guest");

  async function refresh() {
    setError(""); setLoading(true);
    try { setData(await request<Overview>()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法读取资格。"); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    if (access !== "cloud" && access !== "guest") return;
    void refresh();
  }, [access]);
  const sample = access === "guest" || demo;
  function close() { setDraft(undefined); setJob(undefined); void refresh(); void reloadLibrary(); }
  if (job) return <Departure initial={job} onExit={close} onStart={onStart} motionPaused={motionPaused} request={request} sample={sample} />;
  if (draft && data) return <CreationWizard key={draft.id} id={draft.id} draft={draft.creation} remaining={data.remaining}
    modelAvailable={data.modelAvailable} demo={demo} request={request} onExit={close} onJob={(next) => { setDraft(undefined); setJob(next); }} />;

  const active = data?.jobs.find(({ status }) => status === "queued" || status === "running");
  return <section className="reader pl-entry">
    <div className="pl-entry-hero">
      <div className="pl-entry-copy">
        <h1>写下一件还没想清楚的事。</h1>
        <div className="prose pl-entry-verse">
          <p>它会变成一段可以选择的故事。<br />你来选。走到结尾，再回头看。</p>
        </div>
        {(access === "loading" || loading) && <p role="status">正在为你打开这段旅程…</p>}
        {access === "choose" && <>
          <button type="button" className="primary" onClick={onLogin}>登录后创建故事</button>
          <button type="button" className="secondary" onClick={onUseSample}>先体验示例故事</button>
        </>}
        {error === "请先登录账号。" ? <>
          <button type="button" className="primary" onClick={onLogin}>登录后创建故事</button>
          <button type="button" className="secondary" onClick={onUseSample}>先体验示例故事</button>
          <p className="pl-muted">登录窗口会说明短信是否已经开放。游客可以先走完示例旅程。</p>
        </> : error && <p className="pl-error" role="alert">{error} <button className="pl-link" onClick={refresh}>重试</button></p>}
        {active ? <button className="primary" onClick={() => setJob(active)}>继续准备这段人生</button>
          : data && access !== "choose" && <button className="primary" onClick={() => setDraft({ id: crypto.randomUUID() })}>{sample ? "写下这件事" : "创建我的故事"}</button>}
        {data && !data.modelAvailable && !sample && <p className="pl-muted" role="status">故事这会儿还不能写成。可以先走示例旅程。</p>}
        {data && !data.modelAvailable && !sample && <button type="button" className="secondary" onClick={onUseSample}>先体验示例故事</button>}
        {access !== "loading" && <p className="pl-unlock-note">{notice ?? "付费开启，或用五种人生碎片各一枚兑换一次。登录后故事保存在账号；五种碎片各一枚可兑换一次，兑换入口尚未接通。"}</p>}
        {access === "guest" && onLogin && <button type="button" className="pl-link" onClick={onLogin}>查看登录说明</button>}
      </div>
    </div>
    {archive}
    {data?.jobs.filter(({ status, id }) => status !== "ready" && status !== "cancelled" && id !== active?.id).map((item) => <div className="pl-job-row" key={item.id}>
      <strong>{jobLabel(item, sample)}</strong>
      <button className="pl-link" onClick={async () => {
        try {
          if (item.status !== "draft") { setJob(item); return; }
          const entry = await request<{ creation: Creation }>(undefined, item.id);
          setDraft({ id: item.id, creation: entry.creation });
        } catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法读取草稿。"); }
      }}>{item.status === "draft" ? "继续创建" : "查看生成状态"}</button>
      {item.status === "draft" && <button className="pl-link" onClick={async () => {
        if (!window.confirm("删除这份私人草稿？")) return;
        try { await request({ action: "cancel", id: item.id }); await refresh(); }
        catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法删除草稿。"); }
      }}>删除草稿</button>}
    </div>)}
  </section>;
}
