export var PROPERTY_TYPES = [
  "Detached",
  "Semi-Detached",
  "Townhouse",
  "Condo",
  "Land",
  "Farm",
  "Commercial",
];

export var PAGE_SIZE = 24;

export var PRICE_STEPS = [
  100000, 200000, 300000, 400000, 500000, 600000, 700000, 800000, 900000,
  1000000, 1250000, 1500000, 2000000, 2500000, 3000000,
];

export var OPEN_PRICE = 3000000;

export var REGION_ORDER = ["Toronto", "Peel", "York", "Durham", "Halton"];

export var SOLD_PRIVATE_KEYS = ["price", "listPrice", "soldPrice", "soldDate", "priceNote"];

export function hasCoords(listing) {
  return Number.isFinite(listing.lat) && Number.isFinite(listing.lng);
}

export function sortKey(listing, unlocked) {
  if (!listing) return null;
  if (listing.status === "sold") {
    if (!unlocked) return null;
    var sold = Number(listing.soldPrice);
    return Number.isFinite(sold) ? sold : null;
  }
  if (listing.price == null || listing.price === "") return null;
  var price = Number(listing.price);
  return Number.isFinite(price) ? price : null;
}

export var BED_OPTIONS = [1, 2, 3, 4, 5];
export var BATH_OPTIONS = [1, 2, 3, 4];
export var SQFT_STEPS = [500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000];
export var FRONTAGE_STEPS = [20, 25, 30, 40, 50, 60, 80, 100];
export var BASEMENT_OPTIONS = ["finished", "unfinished", "none"];
export var AGE_OPTIONS = ["new", "6-15", "16-30", "31-50", "51-99", "100"];
// bucket -> [lowest age, highest age or null for open ended]. A listing matches when its whole krib age range sits inside the bucket.
export var AGE_RANGES = { "new": [0, 5], "6-15": [6, 15], "16-30": [16, 30], "31-50": [31, 50], "51-99": [51, 99], "100": [100, null] };
export var OWNERSHIP_OPTIONS = ["freehold", "maintenance"];
export var FEE_STEPS = [300, 400, 500, 600, 800, 1000];
// Townhouse chosen but not every type (all types on = no type narrowing)
export function townhouseChosen(f) {
  var t = (f && f.types) || [];
  return t.length < PROPERTY_TYPES.length && t.indexOf("Townhouse") !== -1;
}
export function condoOrTownhouseChosen(f) {
  var t = (f && f.types) || [];
  return t.length < PROPERTY_TYPES.length && (t.indexOf("Townhouse") !== -1 || t.indexOf("Condo") !== -1);
}
export function ownActive(f) { return !!(f && f.own && townhouseChosen(f)); }
export function feeActive(f) { return !!(f && f.feemax && condoOrTownhouseChosen(f)); }
export var MORE_KEYS = ["beds", "dens", "baths", "sqmin", "sqmax", "front", "bsmt", "comm"];

// Basement text from krib/MLS is a comma list such as "Finished, Sep Entrance" or "Full, Unfinished".
// finished: any token Finished, Fin W/O, Part Fin (partly finished), Apartment, Finished Walk-Out/Walk-Up
// unfinished: Unfinished (and no finished token)
// none: None, N, Crawl Space, Slab, No Basement (and no finished/unfinished token)
// anything else (Full, Y, Sep Entrance, W/O, Other, blank) is unknown: kept at Any, hidden when the filter is set.
export function basementClass(text) {
  var t = String(text || "").toLowerCase().trim();
  if (!t) return null;
  var tokens = t.split(/\s*[,;]\s*/).map(function (x) { return x.trim(); });
  var finished = tokens.some(function (x) { return /^(fin\b|finished|part fin|partially finished|apartment|apt\b)/.test(x) || /\bfinished\b/.test(x) && !/unfinished/.test(x); });
  if (finished) return "finished";
  if (tokens.some(function (x) { return /unfin/.test(x); })) return "unfinished";
  if (tokens.some(function (x) { return /^(none|n|crawl space|crawl|slab|no basement|not applicable|n\/a)$/.test(x); })) return "none";
  return null;
}

export function parseSqft(text) {
  var t = String(text || "").replace(/,/g, "");
  if (!t) return null;
  var m = t.match(/(\d+)\s*[–-]\s*(\d+)/);
  if (m) return (Number(m[1]) + Number(m[2])) / 2;
  m = t.match(/under\s*(\d+)/i);
  if (m) return Number(m[1]) / 2;
  m = t.match(/(\d+)\s*\+/);
  if (m) return Number(m[1]) * 1.1;
  m = t.match(/(\d+)/);
  return m ? Number(m[1]) : null;
}

export function parseFrontage(text) {
  var t = String(text || "");
  var m = t.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  var n = Number(m[1]);
  if (/\bm(et(er|re)s?)?\b/i.test(t) && !/\bft\b|feet/i.test(t)) n = n * 3.28084;
  return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : null;
}

export function bedCounts(value) {
  if (value == null || value === "") return null;
  var m = String(value).match(/^(\d+)(?:\s*\+\s*(\d+))?$/);
  if (!m) return null;
  var above = Number(m[1]);
  return { above: above, total: above + (m[2] ? Number(m[2]) : 0) };
}

function oneOf(value, list) {
  var n = Number(value);
  return list.indexOf(n) !== -1 ? n : null;
}

export function parseMore(params) {
  var bsmt = params.get("bsmt");
  var comm = (params.get("comm") || "").trim().slice(0, 80);
  return {
    beds: oneOf(params.get("beds"), BED_OPTIONS),
    dens: params.get("dens") === "1",
    baths: oneOf(params.get("baths"), BATH_OPTIONS),
    sqmin: oneOf(params.get("sqmin"), SQFT_STEPS),
    sqmax: oneOf(params.get("sqmax"), SQFT_STEPS),
    front: oneOf(params.get("front"), FRONTAGE_STEPS),
    bsmt: BASEMENT_OPTIONS.indexOf(bsmt) !== -1 ? bsmt : null,
    age: AGE_OPTIONS.indexOf(params.get("age")) !== -1 ? params.get("age") : null,
    comm: comm,
    own: OWNERSHIP_OPTIONS.indexOf(params.get("own")) !== -1 ? params.get("own") : null,
    feemax: oneOf(params.get("feemax"), FEE_STEPS),
  };
}

export function ageAllowed(category) { return category !== "lease"; }

export function moreActive(filters) {
  return !!(filters && (filters.beds || filters.baths || filters.sqmin || filters.sqmax || filters.front || filters.bsmt || filters.age || filters.comm || ownActive(filters) || feeActive(filters)));
}

function normText(s) {
  return String(s || "").toLowerCase().replace(/[\u2019'\x60]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

// "ok", "fail" (known and outside the filter) or "unknown" (field missing while the filter is set)
export function moreMatch(listing, f) {
  if (!moreActive(f)) return "ok";
  var unknown = false;
  if (f.beds) {
    var b = bedCounts(listing.beds);
    if (!b) unknown = true;
    else if ((f.dens ? b.total : b.above) < f.beds) return "fail";
  }
  if (f.baths) {
    if (listing.baths == null) unknown = true;
    else if (listing.baths < f.baths) return "fail";
  }
  if (f.sqmin || f.sqmax) {
    var sq = listing.sqftValue;
    if (sq == null) unknown = true;
    else if ((f.sqmin && sq < f.sqmin) || (f.sqmax && sq > f.sqmax)) return "fail";
  }
  if (f.front) {
    if (listing.frontage == null) unknown = true;
    else if (listing.frontage < f.front) return "fail";
  }
  if (f.bsmt) {
    if (!listing.basementClass) unknown = true;
    else if (listing.basementClass !== f.bsmt) return "fail";
  }
  if (f.age && ageAllowed(listing.category)) {
    var range = AGE_RANGES[f.age];
    if (listing.ageMin == null) unknown = true;
    else {
      var inside = listing.ageMin >= range[0] && (range[1] == null || (listing.ageMax != null && listing.ageMax <= range[1]));
      if (!inside) return "fail";
    }
  }
  if (ownActive(f) && listing.type === "Townhouse") {
    if (!listing.ownership) unknown = true;
    else if (listing.ownership !== f.own) return "fail";
  }
  if (feeActive(f) && listing.category !== "lease") {
    if (listing.feeMonthly == null) unknown = true;
    else if (listing.feeMonthly > f.feemax) return "fail";
  }
  if (f.comm) {
    if (!listing.neighbourhood) unknown = true;
    else if (normText(listing.neighbourhood).indexOf(normText(f.comm)) === -1) return "fail";
  }
  return unknown ? "unknown" : "ok";
}

export var lastFilterStats = { unknownHidden: 0 };

export function parseBound(value, role, spec) {
  var openToken = (spec && spec.openToken) || "3m+";
  var openValue = (spec && spec.openValue) || OPEN_PRICE;
  if (value == null || value === "" || value === "any") return { kind: "any" };
  if (value === openToken) return { kind: "open", value: openValue, token: openToken };
  var n = Number(value);
  if (!Number.isFinite(n) || n < 0) return { kind: "any" };
  return { kind: role === "min" ? "at" : "cap", value: n };
}

function readList(params, key) {
  var all = params.getAll(key).filter(Boolean);
  if (all.length === 1 && all[0].indexOf(",") !== -1) {
    return all[0].split(",").map(function (part) { return part.trim(); }).filter(Boolean);
  }
  return all;
}

export function parseFilters(params, known) {
  var regions = (known && known.regions) || [];
  var cities = (known && known.cities) || [];
  var region = params.get("region") || "all";
  if (region !== "all" && regions.indexOf(region) === -1) region = "all";
  var typeVals = readList(params, "type");
  var types;
  if (!typeVals.length) types = PROPERTY_TYPES.slice();
  else if (typeVals.length === 1 && typeVals[0] === "none") types = [];
  else types = typeVals.filter(function (type) { return PROPERTY_TYPES.indexOf(type) !== -1; });
  return {
    region: region,
    cities: readList(params, "city").filter(function (city) { return cities.indexOf(city) !== -1; }),
    types: types,
    min: parseBound(params.get("min"), "min", known && known.priceSpec),
    max: parseBound(params.get("max"), "max", known && known.priceSpec),
    sort: params.get("sort") === "desc" ? "desc" : "asc",
    year: params.get("year") || "all",
    ...parseMore(params),
  };
}

export function filtersToParams(filters) {
  var params = new URLSearchParams();
  if (filters.region && filters.region !== "all") params.set("region", filters.region);
  (filters.cities || []).forEach(function (city) { params.append("city", city); });
  if (!filters.types || filters.types.length === 0) params.append("type", "none");
  else if (filters.types.length < PROPERTY_TYPES.length) {
    filters.types.forEach(function (type) { params.append("type", type); });
  }
  if (filters.min && filters.min.kind === "open") params.set("min", filters.min.token || "3m+");
  else if (filters.min && filters.min.kind === "at") params.set("min", String(filters.min.value));
  if (filters.max && filters.max.kind === "open") params.set("max", filters.max.token || "3m+");
  else if (filters.max && filters.max.kind === "cap") params.set("max", String(filters.max.value));
  if (filters.sort === "desc") params.set("sort", "desc");
  if (filters.year && filters.year !== "all") params.set("year", filters.year);
  if (filters.beds) params.set("beds", String(filters.beds));
  if (filters.beds && filters.dens) params.set("dens", "1");
  if (filters.baths) params.set("baths", String(filters.baths));
  if (filters.sqmin) params.set("sqmin", String(filters.sqmin));
  if (filters.sqmax) params.set("sqmax", String(filters.sqmax));
  if (filters.front) params.set("front", String(filters.front));
  if (filters.bsmt) params.set("bsmt", filters.bsmt);
  if (filters.age) params.set("age", filters.age);
  if (filters.comm) params.set("comm", filters.comm);
  if (filters.own) params.set("own", filters.own);
  if (filters.feemax) params.set("feemax", String(filters.feemax));
  return params;
}

export function priceFilterActive(filters) {
  return (filters.min && filters.min.kind !== "any") || (filters.max && filters.max.kind !== "any");
}

function priceAllowed(listing, filters, unlocked) {
  if (!priceFilterActive(filters)) return true;
  if (listing.status === "sold" && !unlocked) return true;
  var key = sortKey(listing, unlocked);
  if (key == null) return false;
  if (filters.min.kind === "open" && key < Number(filters.min.value || OPEN_PRICE)) return false;
  if (filters.min.kind === "at" && key < filters.min.value) return false;
  if (filters.max.kind === "cap" && key > filters.max.value) return false;
  return true;
}

export function matches(listing, filters, opts) {
  var unlocked = !!(opts && opts.unlocked);
  if (filters.region !== "all" && listing.region !== filters.region) return false;
  if (filters.cities && filters.cities.length && filters.cities.indexOf(listing.city) === -1) return false;
  var type = listing.propertyType || listing.type || "";
  var allTypes = filters.types && filters.types.length === PROPERTY_TYPES.length;
  if (!allTypes && (!filters.types || filters.types.indexOf(type) === -1)) return false;
  return priceAllowed(listing, filters, unlocked);
}

export function filterListings(listings, filters, opts) {
  var unlocked = !!(opts && opts.unlocked);
  var status = opts && opts.status;
  var ids = opts && opts.ids;
  var out = [];
  var unknownHidden = 0;
  for (var i = 0; i < listings.length; i++) {
    var listing = listings[i];
    if (status && listing.status !== status) continue;
    if (ids && !ids.has(listing.id)) continue;
    if (!matches(listing, filters, { unlocked: unlocked })) continue;
    var more = moreMatch(listing, filters);
    if (more === "unknown") { unknownHidden++; continue; }
    if (more === "fail") continue;
    out.push(listing);
  }
  lastFilterStats.unknownHidden = unknownHidden;
  out.sort(function (a, b) {
    var ak = sortKey(a, unlocked);
    var bk = sortKey(b, unlocked);
    if (ak == null && bk == null) return String(a.address).localeCompare(String(b.address));
    if (ak == null) return 1;
    if (bk == null) return -1;
    if (ak !== bk) return filters.sort === "desc" ? bk - ak : ak - bk;
    return String(a.address).localeCompare(String(b.address));
  });
  return out;
}

export function pageWindow(items, shown) {
  var count = shown == null ? PAGE_SIZE : shown;
  if (count < PAGE_SIZE) count = PAGE_SIZE;
  return items.slice(0, count);
}

export function orderedRegions(listings) {
  var present = {};
  listings.forEach(function (listing) {
    if (listing.region) present[listing.region] = true;
  });
  var ordered = REGION_ORDER.filter(function (region) { return present[region]; });
  Object.keys(present).sort().forEach(function (region) {
    if (ordered.indexOf(region) === -1) ordered.push(region);
  });
  return ordered;
}

export function orderedCities(listings) {
  var present = {};
  listings.forEach(function (listing) {
    if (listing.city) present[listing.city] = true;
  });
  return Object.keys(present).sort(function (a, b) { return a.localeCompare(b); });
}

function numOrNull(value) {
  if (value == null || value === "") return null;
  var n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function bedsVal(value) {
  if (typeof value === "string" && /^\d+\+\d+$/.test(value.trim())) return value.trim();
  return numOrNull(value);
}

export function citySlug(city) {
  return String(city || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function normalize(raw, full) {
  var status = raw && raw.status === "sold" ? "sold" : "active";
  var listing = {
    id: String((raw && raw.id) || ""),
    address: (raw && raw.address) || "",
    city: (raw && raw.city) || "",
    region: (raw && raw.region) || "",
    neighbourhood: (raw && raw.neighbourhood) || "",
    lat: numOrNull(raw && raw.lat),
    lng: numOrNull(raw && raw.lng),
    beds: bedsVal(raw && raw.beds),
    baths: numOrNull(raw && raw.baths),
    type: (raw && raw.type) || "",
    propertyType: (raw && (raw.propertyType || raw.type)) || "",
    propertySubtype: (raw && raw.propertySubtype) || "",
    lot: (raw && raw.lot) || "",
    basement: (raw && raw.basement) || "",
    parking: (raw && raw.parking) || "",
    dom: numOrNull(raw && raw.dom),
    status: status,
    remarks: (raw && raw.remarks) || "",
    url: (raw && raw.url) || "",
    photos: raw && Array.isArray(raw.photos) ? raw.photos.filter(Boolean) : [],
    photoUrls: raw && Array.isArray(raw.photoUrls) ? raw.photoUrls.filter(Boolean) : [],
    kribPowerOfSaleOnPage: raw ? raw.kribPowerOfSaleOnPage : null,
    sample: !!(raw && raw.sample),
    category: (raw && raw.category) || "",
    citySlug: citySlug(raw && raw.city),
    priceUnit: raw && raw.priceUnit === "month" ? "month" : "sale",
    sqft: (raw && raw.sqft) || "",
    sqftValue: parseSqft(raw && raw.sqft),
    frontage: parseFrontage(raw && raw.lot),
    basementClass: basementClass(raw && raw.basement),
    age: (raw && raw.age) || "",
    ageMin: numOrNull(raw && raw.ageMin),
    ageMax: numOrNull(raw && raw.ageMax),
    feeMonthly: numOrNull(raw && raw.feeMonthly),
    ownership: raw && (raw.ownership === "freehold" || raw.ownership === "maintenance") ? raw.ownership : "",
    kribType: (raw && raw.kribType) || "",
    price: null,
    listPrice: null,
    soldPrice: null,
    soldDate: "",
    priceNote: "",
  };
  if ((full || status !== "sold") && raw) {
    listing.price = numOrNull(raw.price);
    listing.listPrice = numOrNull(raw.listPrice);
    listing.soldPrice = numOrNull(raw.soldPrice);
    listing.soldDate = raw.soldDate || "";
    listing.priceNote = raw.priceNote || "";
  }
  return listing;
}
