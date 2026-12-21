import { PROPERTY_TYPES, priceFilterActive } from "./filter-model.js";
import { assetUrl, esc, favKey, listingHref, money } from "./render-model.js";

var AMENITY_LABELS = {
  school: "School",
  park: "Park",
  communityCentre: "Community centre",
  grocery: "Grocery",
  goStation: "GO station",
};

export function completionYear(value) {
  var match = String(value || "").match(/\d{4}/);
  return match ? match[0] : "";
}

function num(value) {
  if (value == null || value === "") return null;
  var n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function normalizeProject(raw) {
  var city = (raw && raw.city) || "";
  var slug = city.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return {
    id: String((raw && raw.id) || ""),
    name: (raw && raw.name) || "",
    builder: (raw && raw.builder) || "",
    city: city,
    region: (raw && raw.region) || "",
    neighbourhood: (raw && raw.neighbourhood) || "",
    lat: num(raw && raw.lat),
    lng: num(raw && raw.lng),
    propertyTypes: raw && Array.isArray(raw.propertyTypes) ? raw.propertyTypes : [],
    propertyType: raw && raw.propertyTypes && raw.propertyTypes[0] || "",
    status: (raw && raw.status) || "",
    priceFrom: num(raw && raw.priceFrom),
    priceTo: num(raw && raw.priceTo),
    price: num(raw && raw.priceFrom),
    lotSizes: (raw && raw.lotSizes) || "",
    sqftFrom: num(raw && raw.sqftFrom),
    sqftTo: num(raw && raw.sqftTo),
    estimatedCompletion: (raw && raw.estimatedCompletion) || "",
    depositStructure: (raw && raw.depositStructure) || "",
    incentives: (raw && raw.incentives) || "",
    fees: (raw && raw.fees) || "",
    photoUrls: raw && Array.isArray(raw.photoUrls) ? raw.photoUrls.filter(Boolean) : [],
    photos: [],
    description: (raw && raw.description) || "",
    sourceUrl: (raw && raw.sourceUrl) || "",
    lastChecked: (raw && raw.lastChecked) || "",
    amenities: (raw && raw.amenities) || {},
    sample: !!(raw && raw.sample),
    category: "pre-construction",
    citySlug: slug,
    address: (raw && raw.name) || "",
    priceUnit: "sale",
    beds: null,
    baths: null,
  };
}

export function shown(value) {
  if (value == null || value === "") return "Not listed";
  return String(value);
}

export function priceRange(project) {
  if (project.priceFrom == null && project.priceTo == null) return "Not listed";
  if (project.priceFrom != null && project.priceTo != null && project.priceFrom !== project.priceTo) {
    return money(project.priceFrom) + " – " + money(project.priceTo);
  }
  var one = project.priceFrom != null ? project.priceFrom : project.priceTo;
  return "From " + money(one);
}

export function filterProjects(projects, filters) {
  var rows = projects.filter(function (project) {
    if (filters.cities && filters.cities.length && filters.cities.indexOf(project.city) === -1) return false;
    if (filters.region && filters.region !== "all" && project.region !== filters.region) return false;
    var allTypes = !filters.types || filters.types.length === PROPERTY_TYPES.length;
    if (!allTypes) {
      var hit = (project.propertyTypes || []).some(function (type) { return filters.types.indexOf(type) !== -1; });
      if (!hit) return false;
    }
    if (filters.year && filters.year !== "all") {
      if (completionYear(project.estimatedCompletion) !== String(filters.year)) return false;
    }
    if (priceFilterActive(filters)) {
      var low = project.priceFrom == null ? project.priceTo : project.priceFrom;
      var high = project.priceTo == null ? project.priceFrom : project.priceTo;
      if (low == null || !Number.isFinite(Number(low))) return false;
      if (high == null || !Number.isFinite(Number(high))) high = low;
      if (filters.min && filters.min.kind === "at" && Number(high) < filters.min.value) return false;
      if (filters.min && filters.min.kind === "open" && Number(high) < Number(filters.min.value)) return false;
      if (filters.max && filters.max.kind === "cap" && Number(low) > filters.max.value) return false;
    }
    return true;
  });
  rows.sort(function (a, b) {
    var ak = a.priceFrom == null ? null : Number(a.priceFrom);
    var bk = b.priceFrom == null ? null : Number(b.priceFrom);
    if (ak == null && bk == null) return a.name.localeCompare(b.name);
    if (ak == null) return 1;
    if (bk == null) return -1;
    if (ak !== bk) return filters.sort === "desc" ? bk - ak : ak - bk;
    return a.name.localeCompare(b.name);
  });
  return rows;
}

export function projectCardHtml(project, ctx) {
  var key = favKey(project);
  var on = ctx.favs && ctx.favs.has(key);
  var photo = project.photoUrls && project.photoUrls[0] ? assetUrl(project.photoUrls[0]) : "";
  var lazy = ctx && ctx.index > 1;
  var types = (project.propertyTypes || []).join(", ");
  var year = completionYear(project.estimatedCompletion);
  return (
    '<div class="card-wrap">' +
      '<button type="button" class="heart on-photo" data-fav="' + esc(key) + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + esc((on ? "Remove " : "Save ") + project.name) + '">' +
        '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 21s-6.7-4.4-9.3-8.2C.6 9.6 1.8 6 5.2 5.3c1.8-.4 3.5.2 4.6 1.7 1.1-1.5 2.8-2.1 4.6-1.7 3.4.7 4.6 4.3 2.5 7.5C18.7 16.6 12 21 12 21z"/></svg>' +
      "</button>" +
      '<a class="card" href="' + listingHref(project) + '" data-id="' + esc(project.id) + '">' +
        (photo ? '<img class="card-photo" src="' + esc(photo) + '" alt="" width="640" height="400"' + (lazy ? ' loading="lazy"' : "") + ' decoding="async">' : "") +
        '<p class="card-kicker">' + (project.sample ? '<span class="badge badge-sample">Sample</span> ' : "") + '<span class="badge">' + esc(project.region || "GTA") + "</span> " + esc(project.city) + "</p>" +
        (priceRange(project) === "Not listed" ? '<p class="card-price price-request">Not listed</p>' : '<p class="card-price">' + esc(priceRange(project)) + "</p>") +
        '<p class="card-address">' + esc(project.name) + "</p>" +
        '<p class="card-type">' + esc(project.builder || "Builder not listed") + "</p>" +
        '<p class="card-meta">' + esc(types || "Not listed") + (year ? " · " + esc(year) : " · Completion not listed") + "</p>" +
      "</a>" +
    "</div>"
  );
}

export function amenityRows(project) {
  return Object.keys(AMENITY_LABELS).map(function (key) {
    var item = project.amenities ? project.amenities[key] : null;
    return {
      key: key,
      label: AMENITY_LABELS[key],
      item: item && item.name ? item : null,
    };
  });
}
