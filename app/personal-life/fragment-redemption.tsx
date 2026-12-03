"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { DIMENSIONS, DIMENSION_INFO, type DimensionState } from "@/lib/dimensions";

type Wallet = { status: "balance" | "redeemed" | "duplicate" | "insufficient"; available: DimensionState; remaining: number };
const endpoint = "/api/entitlements";

async function getWallet(requestId?: string): Promise<Wallet> {
  const response = await fetch(endpoint, {
    cache: "no-store", signal: AbortSignal.timeout(20000),
    ...(requestId ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId }) } : {}),
  });
  if (response.status === 401) throw new Error("登录已过期，请重新登录。");
  if (response.status === 404) throw new Error("碎片兑换测试暂未开放。");
  const data = await response.json();
  if ((!response.ok && !(response.status === 409 && data?.status === "insufficient")) ||
      !["balance", "redeemed", "duplicate", "insufficient"].includes(data?.status) ||
      !Number.isSafeInteger(data.remaining) || data.remaining < 0 ||
      !DIMENSIONS.every((key) => Number.isSafeInteger(data.available?.[key]) && data.available[key] >= 0))
    throw new Error(data?.message || "暂时无法读取碎片余额，请重试。");
  return data;
}

export default function FragmentRedemption({ pending, remaining, acceptRemaining, refreshCredits, children, fragmentEnabled = true }: {
  pending: RefObject<string | undefined>; remaining: number; acceptRemaining: (value: number) => void;
  refreshCredits: () => Promise<void>; children?: ReactNode; fragmentEnabled?: boolean;
}) {
  const [wallet, setWallet] = useState<Wallet>();
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try { setWallet(await getWallet()); }
    catch (cause) { setError(cause instanceof Error && cause.name === "Error" ? cause.message : "碎片余额读取超时，请重试。"); }
    finally { setBusy(false); inFlight.current = false; }
  }, []);
  useEffect(() => { if (fragmentEnabled) void load(); }, [fragmentEnabled, load]);

  const missing = wallet ? DIMENSIONS.filter((key) => wallet.available[key] === 0) : [];
  async function redeem() {
    if (inFlight.current || (!pending.current && (!wallet || missing.length))) return;
    inFlight.current = true;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      pending.current ??= crypto.randomUUID();
      const result = await getWallet(pending.current);
      setWallet(result);
      pending.current = undefined;
      acceptRemaining(result.remaining);
      if (result.status === "redeemed" || result.status === "duplicate") {
        setNotice(result.status === "redeemed" ? "兑换成功，获得一次开启次数。" : "这次兑换已确认，不会重复扣碎片。");
        try { await refreshCredits(); }
        catch { setError("兑换已到账；开启次数显示未刷新，返回入口后再试。"); }
      } else if (result.status === "insufficient") setNotice("碎片还没集齐，这次没有扣减。");
    } catch {
      setError("这次兑换还未确认。请重试同一笔兑换，不会重复扣减。");
    } finally { inFlight.current = false; setBusy(false); }
  }

  return <section className="fragment-pilot" aria-label={fragmentEnabled ? "人生碎片兑换测试" : "故事开启次数"}>
    <header className="fragment-pilot-header">
      <div><h2>故事开启次数</h2>{fragmentEnabled && <span className="fragment-pilot-caption">集齐五种碎片，可兑换一次。</span>}</div>
      <p className="fragment-pilot-count" aria-live="polite" aria-label={`可用开启次数：${remaining}`}><strong>{remaining}</strong> 次</p>
    </header>
    {fragmentEnabled && wallet && <>
      <ul className="fragment-pilot-balances" aria-label="可兑换碎片余额">
        {DIMENSIONS.map((key) => <li key={key} className={wallet.available[key] > 0 ? "has-fragment" : undefined}>
          {DIMENSION_INFO[key].label} <strong>{wallet.available[key]} 枚</strong>
        </li>)}
      </ul>
    </>}
    {fragmentEnabled && (pending.current || (wallet && missing.length === 0)) && <button type="button" className="secondary" disabled={busy || (!pending.current && missing.length > 0)} onClick={() => void redeem()}>
      {busy ? "正在确认…" : pending.current ? "重试确认这次兑换" : "用碎片兑换一次"}
    </button>}
    {fragmentEnabled && !wallet && !pending.current && (busy ? <p role="status">正在读取碎片余额…</p> :
      <button type="button" className="pl-link" onClick={() => void load()}>重试读取余额</button>)}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="pl-error" role="alert">{error}</p>}
    {children && <div className="fragment-pilot-footer">{children}</div>}
  </section>;
}
