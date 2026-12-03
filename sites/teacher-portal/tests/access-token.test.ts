import { test } from "node:test";
import assert from "node:assert/strict";
import { bearerToken, verifyBearer } from "../lib/access-token";

test("bearer token must be well formed and bounded", () => {
  for (const value of [null, "", "Basic abc", "Bearer ", "Bearer abc def", `Bearer ${"x".repeat(8200)}`]) assert.equal(bearerToken(value), null);
  assert.equal(bearerToken("Bearer a.b-c_~"), "a.b-c_~");
});

test("authorization depends on verification, not token contents", async () => {
  let calls = 0;
  const verifier = async (token: string) => { calls++; return token === "valid" ? "authenticated" as const : "unauthenticated" as const; };
  assert.equal(await verifyBearer(null, verifier), "unauthenticated");
  assert.equal(calls, 0);
  assert.equal(await verifyBearer("Bearer forged", verifier), "unauthenticated");
  assert.equal(await verifyBearer("Bearer valid", verifier), "authenticated");
  assert.equal(await verifyBearer("Bearer valid", async () => { throw new Error("offline"); }), "unavailable");
});
