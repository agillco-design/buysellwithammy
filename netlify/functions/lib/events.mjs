export const EVENT_TYPES = new Set([
  "page_view",
  "listing_view",
  "favourite_add",
  "favourite_remove",
  "cta_click",
  "video_play",
  "form_submit",
  "filter_change",
  "category_click",
  "offmarket_view",
  "offmarket_lead_submit",
  "offmarket_seller_submit",
  "home_value_submit",
]);

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const SLUG_RE = /^[a-z0-9-]{1,40}$/;

function shortList(value, max) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => typeof item === "string")
    .map((item) => item.slice(0, 80))
    .slice(0, max);
}

export function sanitizeFilters(input) {
  if (!input || typeof input !== "object") return {};
  const filters = {};
  if (typeof input.region === "string" && input.region.length <= 40) filters.region = input.region;
  const cities = shortList(input.cities, 30);
  if (cities.length) filters.cities = cities;
  const types = shortList(input.types, 12);
  if (types.length) filters.types = types;
  if (typeof input.min === "string" && input.min.length <= 20) filters.min = input.min;
  if (typeof input.max === "string" && input.max.length <= 20) filters.max = input.max;
  if (input.sort === "asc" || input.sort === "desc") filters.sort = input.sort;
  if (typeof input.view === "string" && SLUG_RE.test(input.view)) filters.view = input.view;
  for (const key of ["beds", "baths", "sqmin", "sqmax", "front", "bsmt", "age", "own", "feemax"]) {
    if (typeof input[key] === "string" && /^[a-z0-9-]{1,12}$/.test(input[key])) filters[key] = input[key];
  }
  if (typeof input.comm === "string" && input.comm.length <= 80) filters.comm = input.comm;
  return filters;
}

export function sanitizeEvent(body) {
  if (!body || typeof body !== "object") return null;
  if (!EVENT_TYPES.has(body.type)) return null;
  const visitor = typeof body.visitor === "string" && /^[0-9a-f-]{8,64}$/i.test(body.visitor)
    ? body.visitor
    : "anonymous";
  const event = {
    type: body.type,
    visitor,
    ts: new Date().toISOString(),
    entry: body.entry === "vip" ? "vip" : "open",
  };
  if (typeof body.category === "string" && SLUG_RE.test(body.category)) event.category = body.category;
  if (typeof body.listingId === "string" && ID_RE.test(body.listingId)) event.listingId = body.listingId;
  if (typeof body.cta === "string" && SLUG_RE.test(body.cta)) event.cta = body.cta;
  if (typeof body.path === "string" && SLUG_RE.test(body.path)) event.path = body.path;
  if (body.sound === true) event.sound = true;
  if (body.type === "listing_view" || body.type === "favourite_add" || body.type === "favourite_remove") {
    if (!event.listingId) return null;
  }
  if (body.type === "cta_click" && !event.cta) return null;
  if (body.type === "category_click" && !event.category) return null;
  if (body.type === "filter_change") event.filters = sanitizeFilters(body.filters);
  return event;
}

export function eventKey(event) {
  const day = event.ts.slice(0, 10);
  return `${day}/${event.ts}_${crypto.randomUUID()}`;
}
