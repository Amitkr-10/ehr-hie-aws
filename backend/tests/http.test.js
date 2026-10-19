import test from "node:test";
import assert from "node:assert/strict";
import { parseBody, requireString, response } from "../src/lib/http.js";

test("parseBody parses object JSON", () => assert.deepEqual(parseBody({ body: '{"ok":true}' }), { ok: true }));
test("parseBody rejects invalid JSON", () => assert.throws(() => parseBody({ body: "nope" }), { statusCode: 400 }));
test("requireString validates values", () => {
  assert.equal(requireString(" title ", "title"), "title");
  assert.throws(() => requireString("", "title"), { statusCode: 400 });
});
test("response emits JSON response", () => {
  const r = response(200, { ok: true });
  assert.equal(r.statusCode, 200);
  assert.deepEqual(JSON.parse(r.body), { ok: true });
});
