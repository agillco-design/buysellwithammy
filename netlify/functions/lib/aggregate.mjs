function torontoDay(iso) {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "unknown";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dt);
}

function bump(map, key) {
  map.set(key, (map.get(key) || 0) + 1);
}

function top(map, limit) {
  return [...map.entries()]
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count || String(a.id).localeCompare(String(b.id)))
    .slice(0, limit);
}

export function aggregate(events) {
  const days = new Map();
  const entryViews = { open: 0, vip: 0 };
  const entryVisitors = { open: new Set(), vip: new Set() };
  const listingViews = new Map();
  const favAdd = new Map();
  const favRemove = new Map();
  const ctas = new Map();
  const categories = new Map();
  const allVisitors = new Set();
  let videoPlays = 0;
  let videoWithSound = 0;
  let formSubmits = 0;
  let filterChanges = 0;
  let offmarketViews = 0;
  let offmarketLeads = 0;
  let offmarketSellers = 0;
  let homeValueRequests = 0;
  const recentFilters = [];

  const sorted = events
    .filter((event) => event && typeof event.type === "string" && typeof event.ts === "string")
    .slice()
    .sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));

  for (const event of sorted) {
    const day = torontoDay(event.ts);
    if (!days.has(day)) {
      days.set(day, { date: day, pageViews: 0, visitors: new Set(), open: 0, vip: 0 });
    }
    const bucket = days.get(day);
    const visitor = typeof event.visitor === "string" ? event.visitor : "";
    if (event.type === "page_view") {
      bucket.pageViews += 1;
      const entry = event.entry === "vip" ? "vip" : "open";
      entryViews[entry] += 1;
      bucket[entry] += 1;
      if (visitor) {
        allVisitors.add(visitor);
        bucket.visitors.add(visitor);
        entryVisitors[entry].add(visitor);
      }
    } else if (event.type === "listing_view" && event.listingId) {
      bump(listingViews, event.listingId);
    } else if (event.type === "favourite_add" && event.listingId) {
      bump(favAdd, event.listingId);
    } else if (event.type === "favourite_remove" && event.listingId) {
      bump(favRemove, event.listingId);
    } else if (event.type === "cta_click" && event.cta) {
      bump(ctas, event.cta);
    } else if (event.type === "category_click" && event.category) {
      bump(categories, event.category);
    } else if (event.type === "video_play") {
      videoPlays += 1;
      if (event.sound) videoWithSound += 1;
    } else if (event.type === "form_submit") {
      formSubmits += 1;
    } else if (event.type === "offmarket_view") {
      offmarketViews += 1;
    } else if (event.type === "offmarket_lead_submit") {
      offmarketLeads += 1;
    } else if (event.type === "home_value_submit") {
      homeValueRequests += 1;
    } else if (event.type === "offmarket_seller_submit") {
      offmarketSellers += 1;
    } else if (event.type === "filter_change") {
      filterChanges += 1;
      recentFilters.push({
        ts: event.ts,
        entry: event.entry === "vip" ? "vip" : "open",
        filters: event.filters || {},
      });
    }
  }

  const favNet = new Map();
  for (const [id, count] of favAdd) favNet.set(id, count - (favRemove.get(id) || 0));
  for (const [id, count] of favRemove) if (!favNet.has(id)) favNet.set(id, -count);

  const dayRows = [...days.values()]
    .map((day) => ({
      date: day.date,
      visitors: day.visitors.size,
      pageViews: day.pageViews,
      open: day.open,
      vip: day.vip,
    }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      visitors: allVisitors.size,
      pageViews: dayRows.reduce((sum, day) => sum + day.pageViews, 0),
      openViews: entryViews.open,
      vipViews: entryViews.vip,
      openVisitors: entryVisitors.open.size,
      vipVisitors: entryVisitors.vip.size,
      videoPlays,
      videoWithSound,
      formSubmits,
      filterChanges,
      offmarketViews,
      offmarketLeads,
      offmarketSellers,
      homeValueRequests,
    },
    days: dayRows,
    topListings: top(listingViews, 12),
    topFavourites: top(favNet, 12).filter((row) => row.count > 0),
    ctas: top(ctas, 20),
    categories: top(categories, 12),
    recentFilters: recentFilters.slice(-8).reverse(),
  };
}
