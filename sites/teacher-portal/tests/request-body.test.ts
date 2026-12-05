import { test } from "node:test";
import assert from "node:assert/strict";
import { readBoundedText } from "../lib/request-body";

test("accepts UTF-8 text at the exact byte limit", async () => {
  const request = new Request("https://example.test", { method:"POST", body:"éa" });
  assert.equal(await readBoundedText(request,3),"éa");
});
test("rejects oversized chunked bodies and invalid UTF-8", async () => {
  const body = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array([65,66])); controller.enqueue(new Uint8Array([67,68])); controller.close(); } });
  const chunked = new Request("https://example.test", { method:"POST", body, duplex:"half" } as RequestInit & {duplex:"half"});
  await assert.rejects(readBoundedText(chunked,3),/body too large/);
  const invalid = new Request("https://example.test", { method:"POST", body:new Uint8Array([0xff]) });
  await assert.rejects(readBoundedText(invalid,10),TypeError);
});
