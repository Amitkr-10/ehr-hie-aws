export function isConsentActive(consent, now = Date.now()) {
  return Boolean(
    consent &&
      consent.status === "APPROVED" &&
      typeof consent.expiresAt === "number" &&
      consent.expiresAt > now &&
      Array.isArray(consent.scopes) &&
      consent.scopes.length > 0
  );
}

export function canDoctorAccessRecord({
  consent,
  doctorSub,
  patientSub,
  recordId,
  now = Date.now(),
}) {
  return Boolean(
    isConsentActive(consent, now) &&
      consent.doctorSub === doctorSub &&
      consent.patientSub === patientSub &&
      Array.isArray(consent.recordIds) &&
      (
        consent.recordIds.includes("*") ||
        consent.recordIds.includes(recordId)
      ) &&
      consent.scopes.includes("read")
  );
}