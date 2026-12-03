"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Creation } from "@/lib/personal-creation";
import type { GenerationSummary } from "@/server/personal-generation-store";
import CreationWizard from "./creation-wizard";
import Departure, { jobLabel } from "./departure";
import FragmentRedemption from "./fragment-redemption";
import SandboxCheckout from "./sandbox-checkout";
import { launchRequest } from "./launch-request";

type Overview = { eligible: boolean; remaining: number; jobs: GenerationSummary[]; modelAvailable: boolean; sandboxPriceFen?: number; fragmentPilot?: boolean };
export default function LaunchPanel({ onStart, reloadLibrary, demo = false, archive, motionPaused }: {
  onStart: (id: string) => Promise<void>;
  demo?: boolean;
  archive?: ReactNode;
  motionPaused: boolean;
  reloadLibrary: () => Promise<void>;
}) {
  const pendingRedemption = useRef<string | undefined>(undefined);
  const [data, setData] = useState<Overview>();
  const [draft, setDraft] = useState<{ id: string; creation?: Creation }>();
  const [job, setJob] = useState<GenerationSummary>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [returnedOrder, setReturnedOrder] = useState<string>();
  const acceptRemaining = useCallback((remaining: number) => {
    setData((current) => current && { ...current, remaining });
  }, []);
  const refreshCredits = useCallback(async () => {
    setData(await launchRequest<Overview>());
  }, []);

  async function refresh() {
    setError(""); setLoading(true);
    try { setData(await launchRequest<Overview>()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法读取资格。"); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    void refresh();
    if (!demo) {
      const value = new URLSearchParams(location.search).get("sandboxOrder");
      if (value && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) setReturnedOrder(value);
    }
  }, [demo]);
  function close() { setDraft(undefined); setJob(undefined); void refresh(); void reloadLibrary(); }
  if (job) return <Departure initial={job} onExit={close} onStart={onStart} motionPaused={motionPaused} />;
  if (draft && data) return <CreationWizard key={draft.id} id={draft.id} draft={draft.creation} remaining={data.remaining}
    modelAvailable={data.modelAvailable} fragmentPilot={!demo && data.fragmentPilot} pendingRedemption={pendingRedemption} acceptRemaining={acceptRemaining} sandboxPriceFen={data.sandboxPriceFen} refreshCredits={refreshCredits} demo={demo} onExit={close} onJob={(next) => { setDraft(undefined); setJob(next); }} />;

  const active = data?.jobs.find(({ status }) => status === "queued" || status === "running");
  const checkout = data && !demo && (returnedOrder || data.sandboxPriceFen) ? <SandboxCheckout
    key={returnedOrder ?? "sandbox-entry"} returnedOrder={returnedOrder} priceFen={data.sandboxPriceFen}
    draftId="sandbox-only-entry" refreshCredits={refreshCredits} /> : null;
  return <section className="reader pl-entry">
    <div className="pl-entry-hero">
      <div className="pl-entry-copy">
        <h1>写下一件还没想清楚的事。</h1>
        <div className="prose pl-entry-verse">
          <p>它会变成一段可以选择的故事。<br />你来选。走到结尾，再回头看。</p>
        </div>
        {loading && <p role="status">正在为你打开这段旅程…</p>}
        {error === "请先登录账号。" ? <Link className="primary" href="/#collection">登录后创建故事</Link>
          : error && <p className="pl-error" role="alert">{error} <button className="pl-link" onClick={refresh}>重试</button></p>}
        {active ? <button className="primary" onClick={() => setJob(active)}>继续准备这段人生</button>
          : data && <button className="primary" onClick={() => setDraft({ id: crypto.randomUUID() })}>创建我的故事</button>}
        {data && !data.modelAvailable && <p className="pl-muted" role="status">故事这会儿还不能写成。</p>}
        {!demo && data && (data.fragmentPilot || checkout) ? <FragmentRedemption fragmentEnabled={Boolean(data.fragmentPilot)} pending={pendingRedemption} remaining={data.remaining}
          acceptRemaining={acceptRemaining} refreshCredits={refreshCredits}>{checkout}</FragmentRedemption> :
          <p className="pl-unlock-note">付费和碎片兑换暂未开放。</p>}
      </div>
    </div>
    {archive}
    {data?.jobs.filter(({ status, id }) => status !== "ready" && status !== "cancelled" && id !== active?.id).map((item) => <div className="pl-job-row" key={item.id}>
      <strong>{jobLabel(item)}</strong>
      <button className="pl-link" onClick={async () => {
        try {
          if (item.status !== "draft") { setJob(item); return; }
          const entry = await launchRequest<{ creation: Creation }>(undefined, item.id);
          setDraft({ id: item.id, creation: entry.creation });
        } catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法读取草稿。"); }
      }}>{item.status === "draft" ? "继续创建" : "查看生成状态"}</button>
      {item.status === "draft" && <button className="pl-link" onClick={async () => {
        if (!window.confirm("删除这份私人草稿？")) return;
        try { await launchRequest({ action: "cancel", id: item.id }); await refresh(); }
        catch (cause) { setError(cause instanceof Error ? cause.message : "暂时无法删除草稿。"); }
      }}>删除草稿</button>}
    </div>)}
  </section>;
}
