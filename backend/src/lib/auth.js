export function getIdentity(event) {
  const claims = event?.requestContext?.authorizer?.jwt?.claims;
  if (!claims?.sub) {
    const error = new Error("Authentication required");
    error.statusCode = 401;
    throw error;
  }
  const groupsRaw = claims["cognito:groups"];
  const groups = Array.isArray(groupsRaw) ? groupsRaw : (typeof groupsRaw === "string" ? groupsRaw.split(",").map(s => s.trim()) : []);
  const role = groups.includes("patient") ? "patient" : groups.includes("doctor") ? "doctor" : null;
  if (!role) {
    const error = new Error("User must belong to the patient or doctor group");
    error.statusCode = 403;
    throw error;
  }
  return { sub: claims.sub, username: claims.username || claims.email || claims.sub, role };
}

export function requireRole(identity, ...roles) {
  if (!roles.includes(identity.role)) {
    const error = new Error("Forbidden");
    error.statusCode = 403;
    throw error;
  }
}
