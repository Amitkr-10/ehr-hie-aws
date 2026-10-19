
import { fetchAuthSession } from "aws-amplify/auth";

const baseUrl = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

export async function api(path, options = {}) {
  if (!baseUrl) {
    throw new Error(
      "API is not configured. Set VITE_API_BASE_URL in frontend/.env.local."
    );
  }

  const session = await fetchAuthSession();
  const token = session.tokens?.idToken?.toString();

  if (!token) {
    throw new Error("You are not signed in. Please sign in again.");
  }

  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });

  const text = await response.text();
  let body = {};

  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { error: text || "Unexpected response" };
  }

  if (!response.ok) {
    throw new Error(body.error || `Request failed (${response.status})`);
  }

  return body;
}

export function apiConfigured() {
  return Boolean(baseUrl);
}
