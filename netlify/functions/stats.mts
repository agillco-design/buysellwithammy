import { getStore } from "@netlify/blobs";
import { aggregate } from "./lib/aggregate.mjs";

declare const Netlify: { env: { get(name: string): string | undefined } };

function keysMatch(left: string, right: string) {
  const encoder = new TextEncoder();
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  const len = Math.max(a.length, b.length);
  let diff = a.length === b.length ? 0 : 1;
  for (let i = 0; i < len; i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}

async function loadEvents() {
  const store = getStore({ name: "posh-events", consistency: "strong" });
  const listed = await store.list();
  const blobs = listed.blobs || [];
  const keys = blobs.map((blob) => blob.key).slice(0, 10000);
  const events = [];
  for (let i = 0; i < keys.length; i += 25) {
    const slice = keys.slice(i, i + 25);
    const rows = await Promise.all(slice.map(async (key) => {
      try {
        return await store.get(key, { type: "json" });
      } catch {
        return null;
      }
    }));
    for (const row of rows) if (row) events.push(row);
  }
  return { events, truncated: blobs.length > keys.length };
}

export default async (req: Request) => {
  const headers = { "cache-control": "no-store" };
  const expected = Netlify.env.get("STATS_KEY");
  if (!expected) {
    return Response.json({ error: "STATS_KEY is not set for Functions." }, { status: 503, headers });
  }
  const url = new URL(req.url);
  const provided = req.headers.get("x-stats-key") || url.searchParams.get("key") || "";
  if (!keysMatch(provided, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  }
  try {
    const { events, truncated } = await loadEvents();
    const summary = aggregate(events);
    return Response.json({ ...summary, truncated, stored: events.length }, { headers });
  } catch (err) {
    console.error("stats failed", err);
    return Response.json({ error: "Could not read analytics." }, { status: 500, headers });
  }
};
