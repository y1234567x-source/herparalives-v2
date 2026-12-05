// Only a fixed project and one path can receive the server-only header.
const upstream = "https://herparalives-a1-a4-sandbox-scarletts-projects-7ee3a5af.vercel.app";
const notifyPath = "/api/payments/alipay-sandbox/notify";
const maxBytes = 16_384;
const form = /^application\/x-www-form-urlencoded(?:\s*;|$)/i;
const reply = (status, body = "failure") => new Response(body, {
  status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
});

async function boundedBody(stream) {
  if (!stream) return;
  const reader = stream.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.length;
      if (size > maxBytes) { void reader.cancel().catch(() => {}); return; }
      chunks.push(next.value);
    }
    const output = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
    return output;
  } finally { reader.releaseLock(); }
}

export async function forwardSandboxNotice(request, { origin, token }, send = fetch) {
  if (request.method !== "POST") return reply(405);
  const contentType = request.headers.get("content-type") ?? "";
  if (!form.test(contentType)) return reply(415);
  if (Number(request.headers.get("content-length")) > maxBytes) return reply(413);
  try {
    const body = await boundedBody(request.body);
    if (!body) return reply(413);
    const fields = new URLSearchParams(new TextDecoder("utf-8", { fatal: true }).decode(body));
    // A cheap shape check, not signature validation or a settlement decision.
    if (fields.getAll("sign").length !== 1 || !fields.get("sign") || fields.get("sign_type") !== "RSA2") return reply(400);
    if (origin !== upstream || !token?.trim()) return reply(503);
    const response = await send(upstream + notifyPath, {
      method: "POST", body, redirect: "manual", signal: AbortSignal.timeout(12_000),
      headers: { "Content-Type": contentType, "x-vercel-protection-bypass": token },
    });
    if (response.status === 400) return reply(400);
    const length = Number(response.headers.get("content-length"));
    if (response.status === 200 && (!length || length <= 32) && (await response.text()).trim() === "success") return reply(200, "success");
    return reply(503);
  } catch { return reply(503); }
}
