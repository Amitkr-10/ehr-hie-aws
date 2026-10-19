export function response(statusCode, body) {
  return {
    statusCode,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "access-control-allow-origin":
        process.env.ALLOWED_ORIGIN || "http://127.0.0.1:5173",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,PATCH,OPTIONS",
    },
    body: body === undefined ? "" : JSON.stringify(body),
  };
}

export function parseBody(event) {
  try {
    const value = event.body ? JSON.parse(event.body) : {};

    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value)
    ) {
      throw new Error("Body must be a JSON object");
    }

    return value;
  } catch {
    const error = new Error("Request body must be valid JSON");
    error.statusCode = 400;
    throw error;
  }
}

export function fail(error) {
  const status = error.statusCode || 500;

  return response(status, {
    error:
      status === 500
        ? "Internal server error"
        : error.message,
  });
}

export function requireString(value, field, max = 500) {
  if (typeof value !== "string") {
    const error = new Error(
      `${field} is required and must be at most ${max} characters`,
    );
    error.statusCode = 400;
    throw error;
  }

  const trimmed = value.trim();

  if (trimmed.length === 0 || trimmed.length > max) {
    const error = new Error(
      `${field} is required and must be at most ${max} characters`,
    );
    error.statusCode = 400;
    throw error;
  }

  return trimmed;
}