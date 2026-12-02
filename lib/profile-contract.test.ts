import assert from "node:assert/strict";
import test from "node:test";
import { profileUpdateSchema } from "./profile-contract.ts";

test("profile nickname is optional and can be trimmed or cleared", () => {
  assert.deepEqual(profileUpdateSchema.parse({ nickname: "  栖光  " }), { nickname: "栖光" });
  assert.deepEqual(profileUpdateSchema.parse({ nickname: "" }), { nickname: null });
  assert.deepEqual(profileUpdateSchema.parse({ nickname: null }), { nickname: null });
  assert.equal(profileUpdateSchema.safeParse({ nickname: "🌱".repeat(24) }).success, true);
});

test("profile update rejects identity, unexpected fields and invalid nicknames", () => {
  for (const input of [
    {}, { nickname: 6 }, { nickname: "🌱".repeat(25) }, { nickname: "a\nb" },
    { nickname: "a\u202eb" }, { nickname: "ok", user_id: "other" }, { nickname: "ok", phone: "+86000000000" },
  ]) assert.equal(profileUpdateSchema.safeParse(input).success, false);
});
