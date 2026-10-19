import test from "node:test";
import assert from "node:assert/strict";
import { isConsentActive, canDoctorAccessRecord } from "../src/lib/consent.js";

const base = {
  status: "APPROVED", doctorSub: "d1", patientSub: "p1",
  expiresAt: 5000, scopes: ["read"], recordIds: ["r1"]
};

test("approved, unexpired consent is active", () => assert.equal(isConsentActive(base, 1000), true));
test("pending, revoked, or expired consent is inactive", () => {
  assert.equal(isConsentActive({ ...base, status: "PENDING" }, 1000), false);
  assert.equal(isConsentActive({ ...base, status: "REVOKED" }, 1000), false);
  assert.equal(isConsentActive(base, 6000), false);
});
test("doctor can read only matching patient/doctor/record", () => {
  assert.equal(canDoctorAccessRecord({ consent: base, doctorSub: "d1", patientSub: "p1", recordId: "r1", now: 1000 }), true);
  assert.equal(canDoctorAccessRecord({ consent: base, doctorSub: "d2", patientSub: "p1", recordId: "r1", now: 1000 }), false);
  assert.equal(canDoctorAccessRecord({ consent: base, doctorSub: "d1", patientSub: "p1", recordId: "r2", now: 1000 }), false);
});
test("wildcard record scope works", () => {
  assert.equal(canDoctorAccessRecord({ consent: { ...base, recordIds: ["*"] }, doctorSub: "d1", patientSub: "p1", recordId: "r9", now: 1000 }), true);
});
