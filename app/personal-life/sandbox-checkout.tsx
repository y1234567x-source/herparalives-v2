"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SANDBOX_GATEWAY } from "@/lib/alipay-sandbox";

type Order = { orderId: string; status: "pending" | "paid"; amountFen: number; checkoutUrl?: string; environment: "sandbox" };
type CheckoutRequest = { requestId: string; orderId?: string };
const endpoint = "/api/payments/alipay-sandbox";
const requestPrefix = "herpara-sandbox-request:";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const yuan = (fen: number) => (fen / 100).toFixed(2);

function readRequest(key?: string): CheckoutRequest | undefined {
  if (!key) return;
  try {
    const stored = sessionStorage.getItem(key);
    if (!stored) return;
    if (uuid.test(stored)) return { requestId: stored };
    const value = JSON.parse(stored);
    if (typeof value?.requestId === "string" && uuid.test(value.requestId)) return value;
  } catch {}
}

function rememberRequest(key: string | undefined, request: CheckoutRequest) {
  if (!key) return;
  try { sessionStorage.setItem(key, JSON.stringify(request)); } catch {}
}

function forgetPaidRequest(orderId: string) {
  try {
    // A payment return can land outside the draft that originally placed it.
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(requestPrefix) && readRequest(key)?.orderId === orderId) sessionStorage.removeItem(key);
    }
  } catch {}
}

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
  const requestKey = draftId ? requestPrefix + draftId : undefined;
  const pendingRequest = useRef<CheckoutRequest>(undefined);
  const inFlight = useRef(false);
  const orderId = order?.orderId ?? returnedOrder;
  const paid = order?.status === "paid";
  const settledOrder = useRef<string>(undefined);

  const check = useCallback(async (quiet = false) => {
    if (!orderId || !uuid.test(orderId) || inFlight.current || settledOrder.current === orderId) return;
    inFlight.current = true;
    if (!quiet) { setBusy(true); setError(""); }
    try {
      const latest = await orderRequest("?orderId=" + encodeURIComponent(orderId));
      if (latest.orderId !== orderId) throw new Error("沙箱订单返回异常。");
      setOrder((previous) => ({ ...latest, checkoutUrl: previous?.checkoutUrl }));
      if (latest.status === "paid") {
        forgetPaidRequest(orderId);
        if (pendingRequest.current?.orderId === orderId) pendingRequest.current = undefined;
        await refreshCredits();
        settledOrder.current = orderId;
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
    if (inFlight.current || !priceFen || (orderId && !creditsRefreshed)) return;
    inFlight.current = true;
    setBusy(true); setError("");
    try {
      const request = pendingRequest.current ?? readRequest(requestKey) ?? { requestId: crypto.randomUUID() };
      pendingRequest.current = request;
      rememberRequest(requestKey, request);
      const next = await orderRequest("", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: request.requestId }) });
      pendingRequest.current = { requestId: request.requestId, orderId: next.orderId };
      if (readRequest(requestKey)?.requestId === request.requestId) rememberRequest(requestKey, pendingRequest.current);
      setCreditsRefreshed(false);
      setOrder(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "暂时无法创建沙箱订单。");
    } finally { inFlight.current = false; setBusy(false); }
  }

  if (!priceFen && !returnedOrder) return null;
  return <div className="sandbox-checkout-note">
    <span className="sandbox-checkout-badge">支付宝沙箱 · 不扣款</span>
    {(!orderId || creditsRefreshed) && priceFen && <button type="button" className="secondary" disabled={busy} onClick={() => void create()}>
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
