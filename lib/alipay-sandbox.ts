export const SANDBOX_GATEWAY = "https://openapi-sandbox.dl.alipaydev.com/gateway.do";

export function amountFen(value: string): number | undefined {
  if (!/^\d{1,6}(?:\.\d{1,2})?$/u.test(value)) return undefined;
  const [yuan, decimals = ""] = value.split(".");
  const cents = Number(yuan) * 100 + Number(decimals.padEnd(2, "0"));
  return cents > 0 ? cents : undefined;
}

export function paymentFields(raw: string): Record<string, string> | undefined {
  const fields: Record<string, string> = Object.create(null);
  for (const [key, value] of new URLSearchParams(raw)) {
    if (!/^[a-z][a-z_0-9]{0,63}$/u.test(key) || Object.hasOwn(fields, key)) return undefined;
    fields[key] = value;
  }
  return fields;
}

export function paidNotice(fields: Record<string, string>, expected: { appId: string; sellerId: string }) {
  if (fields.app_id !== expected.appId || fields.seller_id !== expected.sellerId ||
      !["TRADE_SUCCESS", "TRADE_FINISHED"].includes(fields.trade_status) ||
      !/^HPL[0-9a-f]{32}$/u.test(fields.out_trade_no) || !/^\d{10,64}$/u.test(fields.trade_no))
    return undefined;
  const amount = amountFen(fields.total_amount ?? "");
  if (amount === undefined) return undefined;
  return { merchantNumber: fields.out_trade_no, tradeNumber: fields.trade_no, amountFen: amount };
}
