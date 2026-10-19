import test from "node:test";
import assert from "node:assert/strict";
import { getIdentity, requireRole } from "../src/lib/auth.js";

test("getIdentity returns patient role from Cognito claims", () => {
  const id = getIdentity({ requestContext: { authorizer: { jwt: { claims: { sub: "p1", "cognito:groups": ["patient"] } } } } });
  assert.equal(id.sub, "p1");
  assert.equal(id.role, "patient");
});

test("getIdentity rejects missing identity", () => {
  assert.throws(() => getIdentity({}), { statusCode: 401 });
});

test("getIdentity rejects users without recognized group", () => {
  assert.throws(() => getIdentity({ requestContext: { authorizer: { jwt: { claims: { sub: "u1", "cognito:groups": ["admin"] } } } } }), { statusCode: 403 });
});

test("requireRole rejects mismatched role", () => {
  assert.throws(() => requireRole({ role: "patient" }, "doctor"), { statusCode: 403 });
});
