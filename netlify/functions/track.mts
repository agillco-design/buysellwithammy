import { getStore } from "@netlify/blobs";
import { eventKey, sanitizeEvent } from "./lib/events.mjs";

export default async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const length = Number(req.headers.get("content-length") || 0);
  if (length > 8000) return new Response("Too large", { status: 413 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const event = sanitizeEvent(body);
  if (!event) return new Response("Bad event", { status: 400 });
  try {
    const store = getStore({ name: "posh-events", consistency: "strong" });
    await store.setJSON(eventKey(event), event);
  } catch (err) {
    console.error("track failed", err);
    return Response.json({ ok: false }, { status: 500, headers: { "cache-control": "no-store" } });
  }
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
};
