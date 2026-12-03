import { forwardSandboxNotice } from "./relay.mjs";

Deno.serve((request) => forwardSandboxNotice(request, {
  origin: Deno.env.get("HPL_SANDBOX_VERCEL_ORIGIN"),
  token: Deno.env.get("HPL_SANDBOX_VERCEL_BYPASS"),
}));
