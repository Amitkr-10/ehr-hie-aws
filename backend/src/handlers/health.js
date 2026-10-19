import { response } from "../lib/http.js";
export async function handler() {
  return response(200, { status: "ok", service: "ehr-hie-api" });
}
