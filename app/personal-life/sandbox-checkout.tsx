"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SANDBOX_GATEWAY } from "@/lib/alipay-sandbox";

type Order = { orderId: string; status: "pending" | "paid"; amountFen: number; checkoutUrl?: string; environment: "sandbox" };
const endpoint = "/api/payments/alipay-sandbox";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const yuan = (fen: number) => (fen / 100).toFixed(2);

async function orderRequest(path: string, init?: RequestInit): Promise<Order> {
  const response = await fetch(endpoint + path, { cache: "no-store", ...init, signal: AbortSignal.timeout(10000) });
  if (response.status === 401) throw new Error("登录已过期，请重新登录后再查订单。");
  if (!response.ok) throw new Error("暂时无法读取支付宝沙箱订单，请重试。");
  const data: Order = await response.json();
  if (data.environment !== "sandbox" || !uuid.test(data.orderId) || !["pending", "paid"].includes(data.status) ||
      !Number.isSafeInteger(data.amountFen) || data.amountFen < 1 || data.amountFen > 100000) throw new Error("沙箱订单返回异常。");
  if (data.checkoutUrl) {
    const checkout = new URL(data.checkoutUrl);
    const gateway = new URL(SANDBOX_GATEWAY);
    if (checkout.origin !== gateway.origin || checkout.pathname !== gateway.pathname || checkout.username || checkout.password)
      throw new Error("没有找到正确的支付宝沙箱收银台。");
  }
  return data;
}

export default function SandboxCheckout({ priceFen, returnedOrder, draftId, refreshCredits }: {
  priceFen?: number;
  returnedOrder?: string;
  draftId?: string;
  refreshCredits: () => Promise<void>;
}) {
  const [order, setOrder] = useState<Order>();
  const [busy, setBusy] = useState(false);
  const [creditsRefreshed, setCreditsRefreshed] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef<string>(undefined);
  const inFlight = useRef(false);
  const orderId = order?.orderId ?? returnedOrder;
  const paid = order?.status === "paid";
  const settled = useRef(false);

  const check = useCallback(async (quiet = false) => {
    if (!orderId || !uuid.test(orderId) || inFlight.current || settled.current) return;
    inFlight.current = true;
    if (!quiet) { setBusy(true); setError(""); }
    try {
      const latest = await orderRequest("?orderId=" + encodeURIComponent(orderId));
      if (latest.orderId !== orderId) throw new Error("沙箱订单返回异常。");
      setOrder((previous) => ({ ...latest, checkoutUrl: previous?.checkoutUrl }));
      if (latest.status === "paid") {
        await refreshCredits();
        settled.current = true;
        setCreditsRefreshed(true);
      }
      setError("");
    } catch (cause) {
      if (!quiet || paid) setError(cause instanceof Error ? cause.message : "暂时无法确认支付结果。");
    } finally { inFlight.current = false; setBusy(false); }
  }, [orderId, paid, refreshCredits]);

  useEffect(() => {
    if (!orderId || creditsRefreshed) return;
    if (returnedOrder) void check();
    let attempts = 0;
    const timer = window.setInterval(() => {
      if (++attempts > 20) window.clearInterval(timer);
      else if (document.visibilityState === "visible") void check(true);
    }, 3000);
    const onFocus = () => void check(true);
    window.addEventListener("focus", onFocus);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", onFocus); };
  }, [check, creditsRefreshed, orderId, returnedOrder]);

  async function create() {
    if (inFlight.current || !priceFen) return;
    inFlight.current = true;
    setBusy(true); setError("");
    try {
      if (!requestId.current) {
        const key = draftId ? "herpara-sandbox-request:" + draftId : undefined;
        let prior: string | null = null;
        try { if (key) prior = sessionStorage.getItem(key); } catch {}
        requestId.current = prior && uuid.test(prior) ? prior : crypto.randomUUID();
        try { if (key) sessionStorage.setItem(key, requestId.current); } catch {}
      }
      setOrder(await orderRequest("", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: requestId.current }) }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "暂时无法创建沙箱订单。");
    } finally { inFlight.current = false; setBusy(false); }
  }

  if (!priceFen && !returnedOrder) return null;
  return <div className="sandbox-checkout-note">
    <span className="sandbox-checkout-badge">支付宝沙箱 · 不扣款</span>
    {!orderId && priceFen && <button type="button" className="secondary" disabled={busy} onClick={() => void create()}>
      {busy ? "正在创建订单…" : `创建沙箱订单 · ¥${yuan(priceFen)}`}
    </button>}
    {order?.checkoutUrl && !paid && <a className="secondary" href={order.checkoutUrl} target="_blank" rel="noopener noreferrer">
      打开支付宝沙箱 · ¥{yuan(order.amountFen)}（新标签页）
    </a>}
    {orderId && <p className={creditsRefreshed ? "sandbox-checkout-paid" : undefined} role="status">{creditsRefreshed ? "已到账 · +1 次"
      : paid ? "已付款，正在更新次数…" : "待付款确认"}</p>}
    {orderId && !creditsRefreshed && <button type="button" className="pl-link" disabled={busy} onClick={() => void check()}>
      查看到账结果
    </button>}
    {error && <p className="pl-error" role="alert">{error}</p>}
  </div>;
}
