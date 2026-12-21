import {
  PAGE_SIZE,
  PROPERTY_TYPES,
  filterListings,
  filtersToParams,
  hasCoords,
  normalize,
  orderedCities,
  orderedRegions,
  pageWindow,
  parseBound,
  parseFilters,
  priceFilterActive,
  sortKey,
  moreActive,
  lastFilterStats,
  townhouseChosen,
  condoOrTownhouseChosen,
  ownActive,
  feeActive,
} from "./filter-model.js";
import {
  assetUrl,
  bedBath,
  cardHtml,
  esc,
  favKey,
  infoHtml,
  priceBlockHtml,
  kribUrl,
  money,
  listingHref,
  placeLine,
  remarksHtml,
  tooltipText,
} from "./render-model.js";
import { CATEGORIES, categoryById, priceSpecFor, shardPlan } from "./catalog.js";
import { amenityRows, completionYear, filterProjects, normalizeProject, priceRange, projectCardHtml, shown } from "./projects.js";

var BOOKING_EMBED_URL = "https://calendar.google.com/calendar/appointments/schedules/AcZssZ1U8FdOA53kifB50tol6VDOBoE3RGeJSxSowUko2ZJHshEWleuPT15e4bPoJqd3f1dgqJfApV3J?gv=true";
var BOOKING_PAGE_URL = "https://calendar.app.google/AwrezjmUz5kogbnq8";
var HEART = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 21s-6.7-4.4-9.3-8.2C.6 9.6 1.8 6 5.2 5.3c1.8-.4 3.5.2 4.6 1.7 1.1-1.5 2.8-2.1 4.6-1.7 3.4.7 4.6 4.3 2.5 7.5C18.7 16.6 12 21 12 21z"/></svg>';

var state = {
  ready: false,
  listings: [],
  regions: [],
  cities: [],
  filters: defaultFilters(),
  shown: PAGE_SIZE,
  favs: new Set(),
  sharedIds: [],
  registered: false,
  soldFull: {},
  soldRows: {},
  indexes: {},
  shards: {},
  projects: [],
  projectsLoaded: false,
  pendingSlugs: [],
  loadToken: 0,
  category: "home",
  soldLoadError: false,
  entry: "open",
  visitor: "anonymous",
  routeName: "",
  backName: "listings",
  backHash: "#/listings",
  pageKey: "",
  map: null,
  cluster: null,
  detailMap: null,
  markerById: {},
  hotId: "",
};

var drawToken = 0;
var detailToken = 0;
var lb = null;
var videoFlags = { muted: false, sound: false };
var Lmap = null;

function defaultFilters() {
  return {
    region: "all",
    cities: [],
    types: PROPERTY_TYPES.slice(),
    min: { kind: "any" },
    max: { kind: "any" },
    sort: "asc",
    year: "all",
    beds: null, dens: false, baths: null, sqmin: null, sqmax: null, front: null, bsmt: null, age: null, comm: "", own: null, feemax: null,
  };
}

function isBrowse(name) {
  return name === "listings" || name === "sold" || name === "favourites";
}

function readVip() {
  try {
    var data = JSON.parse(localStorage.getItem("posh.vip") || "null");
    return !!(data && data.ok === true);
  } catch (err) {
    return false;
  }
}

function readFavs() {
  try {
    var data = JSON.parse(localStorage.getItem("posh.favourites") || "[]");
    return new Set(Array.isArray(data) ? data.filter(function (id) { return typeof id === "string"; }) : []);
  } catch (err) {
    return new Set();
  }
}

function writeFavs() {
  try { localStorage.setItem("posh.favourites", JSON.stringify(Array.from(state.favs))); } catch (err) {}
  updateFavBadge();
}

function visitorId() {
  try {
    var existing = localStorage.getItem("posh.visitor");
    if (existing && /^[0-9a-f-]{36}$/i.test(existing)) return existing;
    var id = crypto.randomUUID();
    localStorage.setItem("posh.visitor", id);
    return id;
  } catch (err) {
    return "anonymous";
  }
}

function track(partial) {
  try {
    var payload = Object.assign({ visitor: state.visitor, entry: state.entry, category: state.category || "home" }, partial);
    fetch("/.netlify/functions/track", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(function () {});
  } catch (err) {}
}

function allLoaded() {
  var rows = state.projects.slice();
  Object.keys(state.shards).forEach(function (category) {
    Object.keys(state.shards[category]).forEach(function (slug) {
      rows = rows.concat(state.shards[category][slug]);
    });
  });
  Object.keys(state.soldRows).forEach(function (category) {
    rows = rows.concat(state.soldRows[category] || []);
  });
  return rows;
}

function findListing(id) {
  var rows = allLoaded();
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].id === id || favKey(rows[i]) === id) return rows[i];
  }
  return null;
}

function pricesOn(category) {
  return !!(state.soldFull && state.soldFull[category]);
}

function cardCtx(index, listing) {
  var category = (listing && listing.category) || state.category;
  var unlocked = !listing || listing.status !== "sold" || pricesOn(category);
  return { unlocked: unlocked, favs: state.favs, index: index || 0 };
}

function cardFor(item, index) {
  var ctx = cardCtx(index, item);
  if (item.category === "pre-construction") return projectCardHtml(item, ctx);
  return cardHtml(item, ctx);
}

function updateFavBadge() {
  var count = state.favs.size;
  document.querySelectorAll("[data-fav-count]").forEach(function (el) { el.textContent = String(count); });
  var link = document.getElementById("fav-link");
  if (link) link.setAttribute("aria-label", "Favourites, " + count + " saved");
}

function showDataError(message) {
  var box = document.getElementById("data-error");
  if (!box) return;
  box.hidden = false;
  box.textContent = message || "The listing list couldn't be loaded. Refresh the page, or call 647-878-9898.";
}

async function loadJson(url) {
  var response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

async function ensureIndex(category) {
  if (state.indexes[category]) return state.indexes[category];
  var meta = categoryById(category);
  var data = await loadJson("/data/" + meta.folder + "/index.json");
  state.indexes[category] = data;
  return data;
}

async function loadShard(category, slug) {
  state.shards[category] = state.shards[category] || {};
  if (state.shards[category][slug]) return state.shards[category][slug];
  var meta = categoryById(category);
  try {
    var data = await loadJson("/data/" + meta.folder + "/" + slug + ".json");
    var rows = (Array.isArray(data) ? data : []).map(function (item) {
      return normalize(Object.assign({ category: category, priceUnit: meta.priceUnit }, item), false);
    });
    state.shards[category][slug] = rows;
    return rows;
  } catch (err) {
    state.shards[category][slug] = [];
    return [];
  }
}

async function ensureSold(category, full) {
  var meta = categoryById(category);
  if (!meta || !meta.sold) return;
  if (full) {
    if (!state.registered || state.soldFull[category]) return;
    try {
      var data = await loadJson("/data/" + meta.folder + "/sold.json");
      state.soldRows[category] = (Array.isArray(data) ? data : []).map(function (item) {
        return normalize(Object.assign({ category: category, priceUnit: meta.priceUnit }, item), true);
      });
      state.soldFull[category] = true;
      state.soldLoadError = false;
    } catch (err) {
      state.soldLoadError = true;
    }
    return;
  }
  if (state.soldRows[category]) return;
  try {
    var summary = await loadJson("/data/" + meta.folder + "/sold-summary.json");
    state.soldRows[category] = (Array.isArray(summary) ? summary : []).map(function (item) {
      return normalize(Object.assign({ category: category, priceUnit: meta.priceUnit }, item), false);
    });
  } catch (err) {
    state.soldRows[category] = [];
  }
}

async function ensureProjects() {
  if (state.projectsLoaded) return;
  try {
    var data = await loadJson("/data/precon/projects.json");
    state.projects = (Array.isArray(data) ? data : []).map(normalizeProject);
  } catch (err) {
    state.projects = [];
    showDataError("Pre-construction projects could not be loaded.");
  }
  state.projectsLoaded = true;
}

function loadRemaining(category, slugs, token) {
  var queue = slugs.slice();
  (async function () {
    for (var i = 0; i < queue.length; i++) {
      if (token !== state.loadToken) return;
      await loadShard(category, queue[i]);
      if (token !== state.loadToken) return;
      state.pendingSlugs = queue.slice(i + 1);
      if (state.ready && state.category === category && state.routeName === "listings") {
        renderCards();
        drawMarkers(currentFiltered());
        syncLoadButton();
      }
    }
    if (token === state.loadToken) state.pendingSlugs = [];
    syncLoadButton();
  })();
}

async function ensureViewData(route) {
  var token = ++state.loadToken;
  state.pendingSlugs = [];
  var category = route.category || "power-of-sale";
  var meta = categoryById(category);
  if (!meta) return;
  if (meta.projects || route.name === "favourites") await ensureProjects();
  if (meta.projects && route.name !== "favourites") {
    refreshLookups();
    return;
  }
  if (!meta.projects) {
    try { await ensureIndex(category); } catch (err) { showDataError(); return; }
    if (token !== state.loadToken) return;
    refreshLookups();
  }
  var needsSold = route.name === "sold" || route.name === "home" || route.name === "favourites" || route.name === "detail";
  if (needsSold && meta.sold) {
    await ensureSold(category, false);
    if (state.registered && route.name !== "home") await ensureSold(category, true);
  }
  if (route.name === "favourites") {
    var keys = favPool();
    for (var i = 0; i < keys.length; i++) {
      var parts = String(keys[i]).split("/");
      var favCategory = categoryById(parts[0]);
      if (!favCategory || favCategory.projects) continue;
      if (parts[1] && parts[1] !== "_") await loadShard(parts[0], parts[1]);
      if (favCategory.sold) {
        await ensureSold(parts[0], false);
        if (state.registered) await ensureSold(parts[0], true);
      }
    }
    return;
  }
  if (route.name === "detail" && route.city) await loadShard(category, route.city);
  if (route.name !== "listings" && route.name !== "home") return;
  var index = state.indexes[category];
  var plan = shardPlan(index, route.name === "home" ? { region: "all", cities: [] } : state.filters);
  var eager = plan.slugs.slice(0, plan.eager || 0);
  state.pendingSlugs = plan.slugs.slice(eager.length);
  if (eager[0]) await loadShard(category, eager[0]);
  if (eager.length > 1) loadRemaining(category, eager.slice(1), token);
}

function refreshLookups() {
  var category = state.category === "home" ? "power-of-sale" : state.category;
  var meta = categoryById(category);
  if (meta && meta.projects) {
    state.regions = orderedRegions(state.projects);
    state.cities = orderedCities(state.projects);
  } else if (state.indexes[category]) {
    var index = state.indexes[category];
    var present = {};
    (index.regions || []).forEach(function (row) { if (row.region) present[row.region] = true; });
    state.regions = orderedRegions(Object.keys(present).map(function (region) { return { region: region }; }));
    state.cities = (index.cities || []).map(function (city) { return city.city; }).sort(function (a, b) { return a.localeCompare(b); });
  }
  buildRegions();
  buildCities();
  buildYears();
  buildPriceSelects();
}

function moneyStep(amount) {
  return new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 }).format(amount);
}

function buildPriceSelects() {
  var spec = priceSpecFor(state.category === "home" ? "power-of-sale" : state.category);
  ["min-price", "max-price"].forEach(function (id) {
    var select = document.getElementById(id);
    if (!select) return;
    var current = select.value;
    var html = '<option value="any">Any</option>';
    spec.steps.forEach(function (step) { html += '<option value="' + step + '">' + moneyStep(step) + "</option>"; });
    html += '<option value="' + spec.openToken + '">' + (spec.openToken === "10k+" ? "$10,000+" : "$3M+") + "</option>";
    select.innerHTML = html;
    if (Array.prototype.some.call(select.options, function (option) { return option.value === current; })) select.value = current;
  });
}

function buildYears() {
  var wrap = document.getElementById("year-filter");
  var select = document.getElementById("completion-year");
  if (!wrap || !select) return;
  var precon = state.category === "pre-construction";
  wrap.hidden = !precon;
  var regionWrap = document.getElementById("region-fieldset");
  if (regionWrap) regionWrap.hidden = false;
  if (!precon) return;
  var years = {};
  state.projects.forEach(function (project) {
    var year = completionYear(project.estimatedCompletion);
    if (year) years[year] = true;
  });
  var html = '<option value="all">Any year</option>';
  Object.keys(years).sort().forEach(function (year) { html += '<option value="' + year + '">' + year + "</option>"; });
  select.innerHTML = html;
}

function buildRegions() {
  var html = '<button type="button" data-region="all" aria-pressed="true">All</button>';
  state.regions.forEach(function (region) {
    html += '<button type="button" data-region="' + esc(region) + '" aria-pressed="false">' + esc(region) + "</button>";
  });
  document.getElementById("region-filters").innerHTML = html;
}

function buildCities() {
  document.getElementById("city-options").innerHTML = state.cities.map(function (city) {
    return '<label class="check"><input type="checkbox" data-city value="' + esc(city) + '"> ' + esc(city) + "</label>";
  }).join("");
}

function boundValue(bound) {
  if (!bound || bound.kind === "any") return "any";
  if (bound.kind === "open") return bound.token || priceSpecFor(state.category).openToken;
  return String(bound.value);
}

function filterKnown() {
  var category = state.category === "home" ? "power-of-sale" : state.category;
  return { regions: state.regions, cities: state.cities, priceSpec: priceSpecFor(category) };
}

function ensureOption(select, value) {
  if (!select || value === "any" || value === "3m+") return;
  if (Array.prototype.some.call(select.options, function (option) { return option.value === value; })) return;
  var option = document.createElement("option");
  option.value = value;
  option.textContent = value;
  select.appendChild(option);
}

function applyFiltersToControls() {
  document.querySelectorAll("[data-region]").forEach(function (btn) {
    btn.setAttribute("aria-pressed", btn.dataset.region === state.filters.region ? "true" : "false");
  });
  var types = new Set(state.filters.types);
  document.querySelectorAll("[data-type]").forEach(function (btn) {
    btn.setAttribute("aria-pressed", types.has(btn.dataset.type) ? "true" : "false");
  });
  var selected = new Set(state.filters.cities);
  document.querySelectorAll("[data-city]").forEach(function (box) { box.checked = selected.has(box.value); });
  var all = document.getElementById("city-all");
  if (all) all.checked = selected.size === 0;
  var summary = document.getElementById("city-summary");
  if (summary) summary.textContent = selected.size === 0 ? "All cities" : selected.size === 1 ? Array.from(selected)[0] : selected.size + " cities";
  var min = document.getElementById("min-price");
  var max = document.getElementById("max-price");
  ensureOption(min, boundValue(state.filters.min));
  ensureOption(max, boundValue(state.filters.max));
  min.value = boundValue(state.filters.min);
  max.value = boundValue(state.filters.max);
  document.getElementById("sort").value = state.filters.sort;
  var year = document.getElementById("completion-year");
  if (year && state.filters.year && Array.prototype.some.call(year.options, function (option) { return option.value === state.filters.year; })) {
    year.value = state.filters.year;
  }
  setMoreControls();
  var dirty = moreActive(state.filters) || state.filters.region !== "all" || state.filters.cities.length > 0 || state.filters.types.length !== PROPERTY_TYPES.length || state.filters.min.kind !== "any" || state.filters.max.kind !== "any" || state.filters.sort !== "asc";
  document.getElementById("reset-filters").hidden = !dirty;
}

function readControls() {
  var regionBtn = document.querySelector('#region-filters [aria-pressed="true"]');
  var types = [];
  document.querySelectorAll("[data-type]").forEach(function (btn) {
    if (btn.getAttribute("aria-pressed") === "true") types.push(btn.dataset.type);
  });
  var cities = [];
  var all = document.getElementById("city-all");
  if (!all || !all.checked) {
    document.querySelectorAll("[data-city]:checked").forEach(function (box) { cities.push(box.value); });
  }
  state.filters = {
    region: regionBtn ? regionBtn.dataset.region : "all",
    cities: cities,
    types: types,
    min: parseBound(document.getElementById("min-price").value, "min"),
    max: parseBound(document.getElementById("max-price").value, "max"),
    sort: document.getElementById("sort").value === "desc" ? "desc" : "asc",
    year: document.getElementById("completion-year") ? document.getElementById("completion-year").value || "all" : "all",
  };
  Object.assign(state.filters, readMoreControls());
}

function readMoreControls() {
  var num = function (id) { var v = Number(document.getElementById(id).value); return v > 0 ? v : null; };
  var bsmt = document.getElementById("f-bsmt").value;
  return {
    beds: num("f-beds"),
    dens: document.getElementById("f-dens").checked,
    baths: num("f-baths"),
    sqmin: num("f-sqmin"),
    sqmax: num("f-sqmax"),
    front: num("f-front"),
    bsmt: bsmt || null,
    age: state.category === "lease" ? null : (document.getElementById("f-age").value || null),
    own: document.getElementById("f-own").value || null,
    feemax: Number(document.getElementById("f-feemax").value) || null,
    comm: (document.getElementById("f-comm").value || "").trim().slice(0, 80),
  };
}

function setMoreControls() {
  var f = state.filters;
  var set = function (id, v) { var el = document.getElementById(id); if (el) el.value = v == null ? "" : String(v); };
  set("f-beds", f.beds); set("f-baths", f.baths); set("f-sqmin", f.sqmin); set("f-sqmax", f.sqmax); set("f-front", f.front); set("f-bsmt", f.bsmt); set("f-age", state.category === "lease" ? null : f.age); set("f-own", f.own); set("f-feemax", f.feemax);
  var lease = state.category === "lease" && state.routeName !== "favourites";
  var ag = document.getElementById("age-group"); if (ag) ag.hidden = lease;
  var og = document.getElementById("own-group"); if (og) og.hidden = !townhouseChosen(f) || state.category === "pre-construction";
  var fg = document.getElementById("fee-group"); if (fg) fg.hidden = !condoOrTownhouseChosen(f) || state.category === "pre-construction" || state.category === "lease";
  var dens = document.getElementById("f-dens"); if (dens) dens.checked = !!f.dens;
  var comm = document.getElementById("f-comm"); if (comm && document.activeElement !== comm) comm.value = f.comm || "";
  var n = ["beds", "baths", "sqmin", "sqmax", "front", "bsmt", "age", "comm"].filter(function (k) { return !!f[k]; }).length + (ownActive(f) ? 1 : 0) + (feeActive(f) ? 1 : 0);
  var summary = document.getElementById("more-summary");
  if (summary) summary.textContent = n ? "More filters (" + n + ")" : "More filters";
  var panel = document.getElementById("more-filters");
  if (panel) panel.hidden = state.category === "pre-construction" && state.routeName !== "favourites";
}

function buildCommunities() {
  var list = document.getElementById("comm-options");
  if (!list) return;
  var rows = rowsForRoute();
  var cities = state.filters.cities || [];
  var seen = {};
  rows.forEach(function (row) {
    if (!row.neighbourhood) return;
    if (cities.length && cities.indexOf(row.city) === -1) return;
    seen[row.neighbourhood] = (seen[row.neighbourhood] || 0) + 1;
  });
  var names = Object.keys(seen).sort(function (a, b) { return a.localeCompare(b); });
  var html = names.map(function (name) { return '<option value="' + esc(name) + '">' + esc(name) + " (" + seen[name] + ")</option>"; }).join("");
  var sig = names.length + ":" + html.length;
  if (list.dataset.sig !== sig) { list.innerHTML = html; list.dataset.sig = sig; }
}

function filterPayload() {
  return {
    region: state.filters.region,
    cities: state.filters.cities.slice(),
    types: state.filters.types.slice(),
    min: boundValue(state.filters.min),
    max: boundValue(state.filters.max),
    sort: state.filters.sort,
    view: state.routeName || "listings",
    beds: state.filters.beds ? String(state.filters.beds) + (state.filters.dens ? "d" : "") : undefined,
    baths: state.filters.baths ? String(state.filters.baths) : undefined,
    sqmin: state.filters.sqmin ? String(state.filters.sqmin) : undefined,
    sqmax: state.filters.sqmax ? String(state.filters.sqmax) : undefined,
    front: state.filters.front ? String(state.filters.front) : undefined,
    bsmt: state.filters.bsmt || undefined,
    age: state.filters.age || undefined,
    own: state.filters.own || undefined,
    feemax: state.filters.feemax ? String(state.filters.feemax) : undefined,
    comm: state.filters.comm || undefined,
  };
}

function canonicalHash(name) {
  var params = filtersToParams(state.filters);
  var cat = state.category && state.category !== "home" ? state.category : "power-of-sale";
  if (name === "favourites") {
    state.sharedIds.forEach(function (id) { params.append("item", id); });
    var favQuery = params.toString();
    return "#/favourites" + (favQuery ? "?" + favQuery : "");
  }
  var path = name === "sold" ? "/c/" + cat + "/sold" : "/c/" + cat;
  var query = params.toString();
  return "#" + path + (query ? "?" + query : "");
}

function writeHash(name) {
  var hash = canonicalHash(name);
  if (location.hash !== hash) history.replaceState(null, "", hash);
  state.backHash = hash;
  state.backName = name;
  refreshNav();
}

function refreshNav() {
  var query = filtersToParams(state.filters).toString();
  var cat = state.category && state.category !== "home" && state.category !== "off-market" && state.category !== "commercial" ? state.category : "power-of-sale";
  var meta = categoryById(cat);
  var current = state.routeName === "detail" || state.routeName === "book" ? state.backName : state.routeName;
  document.querySelectorAll("[data-nav]").forEach(function (link) {
    var name = link.dataset.nav;
    var href = "#/book";
    if (name === "listings") href = "#/c/" + cat + (query ? "?" + query : "");
    else if (name === "sold") href = "#/c/" + (meta && meta.sold ? cat : "power-of-sale") + "/sold" + (query ? "?" + query : "");
    else if (name === "favourites") href = "#/favourites";
    link.setAttribute("href", href);
    link.hidden = name === "sold" && state.category !== "home" && meta && !meta.sold;
    if (link.dataset.nav === current) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  document.querySelectorAll("[data-cat]").forEach(function (link) {
    var on = link.dataset.cat === state.category;
    link.classList.toggle("btn-primary", on);
    link.classList.toggle("btn-secondary", !on);
    if (on) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
}

function onUserFilter() {
  readControls();
  state.shown = PAGE_SIZE;
  applyFiltersToControls();
  if (!isBrowse(state.routeName)) return;
  writeHash(state.routeName);
  track({ type: "filter_change", filters: filterPayload() });
  render({ track: false });
}

function resetFilters() {
  state.filters = defaultFilters();
  state.shown = PAGE_SIZE;
  applyFiltersToControls();
  if (!isBrowse(state.routeName)) return;
  writeHash(state.routeName);
  track({ type: "filter_change", filters: filterPayload() });
  render({ track: false });
}

function wireFilters() {
  var browse = document.getElementById("view-browse");
  browse.addEventListener("click", function (event) {
    var region = event.target.closest("[data-region]");
    if (region) {
      document.querySelectorAll("[data-region]").forEach(function (btn) {
        btn.setAttribute("aria-pressed", btn === region ? "true" : "false");
      });
      onUserFilter();
      return;
    }
    var type = event.target.closest("[data-type]");
    if (type) {
      var pressed = type.getAttribute("aria-pressed") === "true";
      type.setAttribute("aria-pressed", pressed ? "false" : "true");
      onUserFilter();
    }
  });
  document.getElementById("city-options").addEventListener("change", function () {
    document.getElementById("city-all").checked = !document.querySelector("[data-city]:checked");
    onUserFilter();
  });
  document.getElementById("city-all").addEventListener("change", function () {
    if (document.getElementById("city-all").checked) {
      document.querySelectorAll("[data-city]").forEach(function (box) { box.checked = false; });
    } else if (!document.querySelector("[data-city]:checked")) {
      document.getElementById("city-all").checked = true;
    }
    onUserFilter();
  });
  ["f-beds", "f-dens", "f-baths", "f-sqmin", "f-sqmax", "f-front", "f-bsmt", "f-age", "f-own", "f-feemax", "f-comm"].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener("change", onUserFilter);
  });
  var resetMore = document.getElementById("reset-more");
  if (resetMore) resetMore.addEventListener("click", function () {
    Object.assign(state.filters, { beds: null, dens: false, baths: null, sqmin: null, sqmax: null, front: null, bsmt: null, age: null, comm: "", own: null, feemax: null });
    state.shown = PAGE_SIZE;
    applyFiltersToControls();
    if (!isBrowse(state.routeName)) return;
    writeHash(state.routeName);
    track({ type: "filter_change", filters: filterPayload() });
    render({ track: false });
  });
  ["min-price", "max-price", "sort", "completion-year"].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener("change", onUserFilter);
  });
  var loadCities = document.getElementById("load-cities");
  if (loadCities) {
    loadCities.addEventListener("click", function () {
      var slugs = state.pendingSlugs.slice();
      state.pendingSlugs = [];
      loadCities.hidden = true;
      loadRemaining(state.category, slugs, state.loadToken);
    });
  }
  document.getElementById("reset-filters").addEventListener("click", resetFilters);
  document.getElementById("load-more").addEventListener("click", function () {
    state.shown += PAGE_SIZE;
    renderCards();
  });
  document.getElementById("cards").addEventListener("click", function (event) {
    if (event.target.closest("#empty-reset")) resetFilters();
  });
  document.getElementById("share-favs").addEventListener("click", shareFavs);
  document.getElementById("save-shared").addEventListener("click", saveShared);
}

function favPool() {
  if (state.routeName === "favourites" && state.sharedIds.length) return state.sharedIds.slice();
  return Array.from(state.favs);
}

function rowsForRoute() {
  if (state.routeName === "favourites") return allLoaded();
  if (state.category === "pre-construction") return state.projects;
  if (state.routeName === "sold") return state.soldRows[state.category] || [];
  var shards = state.shards[state.category] || {};
  var rows = [];
  Object.keys(shards).forEach(function (slug) { rows = rows.concat(shards[slug]); });
  return rows;
}

function currentFiltered() {
  var rows = rowsForRoute();
  if (state.routeName === "favourites") {
    var keys = new Set(favPool());
    rows = rows.filter(function (item) { return keys.has(favKey(item)) || keys.has(item.id); });
  }
  if (state.category === "pre-construction" && state.routeName !== "favourites") return filterProjects(rows, state.filters);
  if (state.routeName === "favourites") {
    var projects = filterProjects(rows.filter(function (item) { return item.category === "pre-construction"; }), state.filters);
    var homes = filterListings(rows.filter(function (item) { return item.category !== "pre-construction"; }), state.filters, { unlocked: true });
    return projects.concat(homes);
  }
  var opts = { unlocked: pricesOn(state.category) };
  if (state.routeName === "listings" || state.routeName === "home") opts.status = "active";
  else if (state.routeName === "sold") opts.status = "sold";
  return filterListings(rows, state.filters, opts);
}

function countLabel(shown, total, noun) {
  if (shown < total) return "Showing " + shown + " of " + total + " " + noun;
  return total + " " + noun;
}

function renderCards() {
  lastFilterStats.unknownHidden = 0;
  var filtered = currentFiltered();
  var unknownHidden = lastFilterStats.unknownHidden;
  var slice = pageWindow(filtered, state.shown);
  var cards = document.getElementById("cards");
  var more = document.getElementById("load-more");
  var noun = state.routeName === "sold" ? (filtered.length === 1 ? "sold home" : "sold homes") : (filtered.length === 1 ? "home" : "homes");
  if (!filtered.length && state.category === "pre-construction" && state.routeName !== "favourites" && !state.projects.length) {
    cards.innerHTML = '<li class="empty-card"><div style="display:block;width:100%"><h2 style="margin:0 0 0.6rem">Pre-construction projects coming soon</h2><p>Ammy is putting together builder projects across the GTA, with prices, deposit structures, incentives and completion dates. Book a consultation to hear about new launches and VIP pricing first.</p><a class="btn btn-primary" href="#/book" data-cta="book-consultation">Book a consultation</a></div></li>';
    more.hidden = true;
    document.getElementById("result-count").textContent = "Coming soon";
  } else if (!filtered.length) {
    var pool = state.routeName === "favourites" ? favPool().length : 0;
    cards.innerHTML = pool
      ? '<li class="empty-card"><p>No saved homes match these filters.</p><button type="button" class="btn btn-secondary" id="empty-reset">Reset filters</button></li>'
      : state.routeName === "favourites"
        ? '<li class="empty-card"><p>No favourites yet. Use the heart on a home. Saved homes stay on this device.</p></li>'
        : '<li class="empty-card"><p>No homes match these filters.</p><button type="button" class="btn btn-secondary" id="empty-reset">Reset filters</button></li>';
    more.hidden = true;
    document.getElementById("result-count").textContent = "0 " + (state.routeName === "sold" ? "sold homes" : "homes");
  } else {
    cards.innerHTML = slice.map(function (listing, index) {
      return "<li>" + cardFor(listing, index) + "</li>";
    }).join("");
    more.hidden = slice.length >= filtered.length;
    document.getElementById("result-count").textContent = countLabel(slice.length, filtered.length, noun);
  }
  var notes = [];
  buildCommunities();
  if (moreActive(state.filters) && state.category !== "pre-construction" && unknownHidden > 0) {
    notes.push(unknownHidden + (unknownHidden === 1 ? " listing is" : " listings are") + " hidden because details aren't available for the filters you chose.");
  }
  var missing = filtered.filter(function (listing) { return !hasCoords(listing); }).length;
  if (missing) notes.push(missing + (missing === 1 ? " home has" : " homes have") + " no map location and appear in the list only.");
  if (state.routeName === "sold" && !pricesOn(state.category) && priceFilterActive(state.filters)) {
    notes.push("Price filters apply to sold homes after you sign up. These cards stay listed so a price is not revealed by hiding them.");
  }
  if (state.routeName === "favourites") {
    var hiddenByFilters = favPool().length - filtered.length;
    if (hiddenByFilters > 0) notes.push(hiddenByFilters + " saved homes are hidden by filters.");
  }
  if (state.pendingSlugs.length && state.routeName === "listings") {
    var index = state.indexes[state.category];
    var loaded = state.shards[state.category] || {};
    var names = Object.keys(loaded).map(function (slug) {
      var city = (index && index.cities || []).filter(function (row) { return row.slug === slug; })[0];
      return city ? city.city : slug;
    });
    notes.push("Showing " + (names.join(", ") || "the largest city") + ". Other cities stay unloaded until you choose them.");
  }
  var note = document.getElementById("filter-note");
  note.hidden = notes.length === 0;
  note.textContent = notes.join(" ");
  syncLoadButton();
}

function syncLoadButton() {
  var button = document.getElementById("load-cities");
  if (!button) return;
  var meta = categoryById(state.category);
  button.hidden = state.routeName !== "listings" || !state.pendingSlugs.length || !!(meta && meta.projects);
  if (!button.hidden) button.textContent = "Load more cities (" + state.pendingSlugs.length + ")";
}

function renderBrowse(refit) {
  var label = (categoryById(state.category) || {}).label || "Homes";
  var copy = {
    listings: [label, "The map and the cards stay in sync. Cards load 24 at a time. Cities load as you need them."],
    sold: [label + " sold", "Photos, addresses, and home details are public. Sold prices and sold dates open after sign-up."],
    favourites: ["My favourites", "Hearts from every category are saved on this device. A share link sends the same homes."],
  }[state.routeName] || ["Homes", ""];
  document.getElementById("browse-title").textContent = copy[0];
  document.getElementById("browse-lede").textContent = copy[1];
  document.title = copy[0] + " | Ammy Gill, Realtor";
  var banner = document.getElementById("sold-banner");
  var bannerCopy = document.getElementById("sold-banner-copy");
  var bannerBtn = document.getElementById("sold-banner-btn");
  banner.hidden = state.routeName !== "sold";
  if (state.routeName === "sold") {
    if (pricesOn(state.category)) {
      bannerCopy.textContent = "Sold prices are on for this device.";
      bannerBtn.hidden = true;
    } else if (state.registered && state.soldLoadError) {
      bannerCopy.textContent = "You're signed up, but sold prices didn't load. Refresh the page to try again.";
      bannerBtn.hidden = true;
    } else {
      bannerCopy.textContent = "Sold prices and sold dates are hidden until you sign up. Photos, addresses, and home details stay visible.";
      bannerBtn.hidden = false;
    }
  }
  var tools = document.getElementById("browse-tools");
  var shareNote = document.getElementById("share-note");
  tools.hidden = state.routeName !== "favourites";
  document.getElementById("share-favs").disabled = state.favs.size === 0;
  document.getElementById("save-shared").hidden = !(state.routeName === "favourites" && state.sharedIds.length);
  shareNote.hidden = !(state.routeName === "favourites" && state.sharedIds.length);
  if (!shareNote.hidden) shareNote.textContent = "Showing a shared list of " + state.sharedIds.length + " homes.";
  var legend = document.getElementById("map-legend");
  var pinLabel = state.category === "lease" ? "For lease" : state.category === "pre-construction" ? "Project" : "For sale";
  if (state.routeName === "sold") legend.innerHTML = '<span><i class="legend-pin-sold" aria-hidden="true"></i> Sold</span>';
  else if (state.routeName === "favourites") legend.innerHTML = '<span><i class="legend-pin" aria-hidden="true"></i> Saved</span><span><i class="legend-pin-sold" aria-hidden="true"></i> Sold</span>';
  else legend.innerHTML = '<span><i class="legend-pin" aria-hidden="true"></i> ' + pinLabel + "</span>";
  renderCards();
  writeHash(state.routeName);
  ensureMap();
  if (refit) drawMarkers(currentFiltered());
}

function renderHome() {
  document.title = "Ammy Gill | Your Trusted & Result-Driven Realtor";
  var shards = state.shards["power-of-sale"] || {};
  var active = [];
  Object.keys(shards).forEach(function (slug) { active = active.concat(shards[slug]); });
  var sold = state.soldRows["power-of-sale"] || [];
  var index = state.indexes["power-of-sale"];
  document.querySelectorAll("[data-count]").forEach(function (el) { el.textContent = String(index ? index.total : active.length); });
  document.querySelectorAll("[data-sold-count]").forEach(function (el) { el.textContent = String(sold.length); });
  var regionCounts = document.getElementById("region-counts");
  if (regionCounts) {
    var bits = (index && index.regions || []).map(function (row) { return row.count + " " + row.region; });
    regionCounts.textContent = bits.length ? bits.join(" · ") : "active homes";
  }
  document.getElementById("home-preview").innerHTML = active.slice(0, 3).map(function (listing, indexNo) {
    return "<li>" + cardFor(listing, indexNo) + "</li>";
  }).join("");
  document.getElementById("home-sold").innerHTML = sold.slice(0, 3).map(function (listing, indexNo) {
    return "<li>" + cardFor(listing, indexNo) + "</li>";
  }).join("");
}

function gallerySources(listing) {
  var remote = (listing.photoUrls || []).map(assetUrl).filter(Boolean);
  var local = (listing.photos || []).map(assetUrl).filter(Boolean);
  if (remote.length) return { sources: remote, fallbacks: local };
  return { sources: local, fallbacks: [] };
}

function galleryHtml(listing) {
  var pack = gallerySources(listing);
  var photos = pack.sources;
  var n = photos.length;
  if (!n) return "";
  function btn(i, cls, eager) {
    var fallback = pack.fallbacks[i] || pack.fallbacks[0] || "";
    return '<button type="button" class="g-item ' + cls + '" data-photo="' + i + '" aria-label="Open photo ' + (i + 1) + " of " + n + '">' +
      '<img src="' + esc(photos[i]) + '" alt="' + esc(listing.address + ", photo " + (i + 1)) + '"' +
      (fallback ? ' data-fallback="' + esc(fallback) + '"' : "") +
      (eager ? ' fetchpriority="high"' : ' loading="lazy"') + ' decoding="async"></button>';
  }
  var html = '<div class="gallery g-count-' + Math.min(n, 3) + '" role="group" aria-label="Photos of ' + esc(listing.address) + '"><div class="g-stage">';
  html += btn(0, "g-main", true);
  if (n > 1) html += '<div class="g-side">' + btn(1, "g-s1", false) + (n > 2 ? btn(2, "g-s2", false) : "") + "</div>";
  html += '<button type="button" class="g-all" data-photo="0">View all ' + n + " photo" + (n === 1 ? "" : "s") + "</button></div>";
  if (n > 1) {
    html += '<div class="g-strip" aria-label="More photos">';
    for (var i = 1; i < Math.min(n, 9); i++) html += btn(i, "g-thumb", false);
    html += "</div>";
  }
  return html + "</div>";
}

function detailBucket(id) {
  var h = 0;
  for (var i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
  return h % 16;
}

function renderDetail(id) {
  detailToken += 1;
  var token = detailToken;
  clearDetailMap();
  var view = document.getElementById("view-detail");
  var listing = findListing(id);
  if (listing && listing.category === "pre-construction") {
    renderProject(listing);
    return;
  }
  if (listing && !listing._detailsTried && (listing.category === "regular" || listing.category === "lease") && listing.citySlug) {
    listing._detailsTried = true;
    loadJson("/data/" + listing.category + "/details/" + listing.citySlug + "-" + detailBucket(listing.id) + ".json").then(function (map) {
      var extra = map && map[listing.id];
      if (!extra) return;
      var changed = false;
      if (extra.r && !listing.remarks) { listing.remarks = extra.r; changed = true; }
      if (Array.isArray(extra.p) && extra.p.length) {
        var urls = (listing.photoUrls || []).slice();
        extra.p.forEach(function (u) { if (urls.indexOf(u) === -1) urls.push(u); });
        if (urls.length > (listing.photoUrls || []).length) { listing.photoUrls = urls.slice(0, 8); changed = true; }
      }
      if (changed && token === detailToken) renderDetail(id);
    }).catch(function () {});
  }
  if (!listing) {
    view.innerHTML = '<div class="wrap detail"><h1>That home isn\'t on this list</h1><p>It may have been removed from the file.</p><p><a class="btn btn-primary" href="#/listings">See the homes</a></p></div>';
    document.title = "Listing | Ammy Gill, Realtor";
    return;
  }
  document.title = listing.address + ", " + listing.city + " | Ammy Gill, Realtor";
  var back = state.backHash || "#/listings";
  var backLabel = state.backName === "sold" ? "Homes sold" : state.backName === "favourites" ? "Favourites" : "All homes";
  var ctx = cardCtx(0, listing);
  var saved = state.favs.has(favKey(listing));
  var link = kribUrl(listing.kribPowerOfSaleOnPage) || kribUrl(listing.url);
  var typeLine = [listing.propertyType || listing.type, listing.propertySubtype].filter(Boolean).join(" · ");
  view.innerHTML =
    '<div class="wrap detail">' +
      '<a class="back-link" href="' + esc(back) + '">← ' + esc(backLabel) + "</a>" +
      (listing.sample ? '<p class="sample-banner">Sample listing. Not a real property.</p>' : "") +
      galleryHtml(listing) +
      '<p class="card-kicker">' + (listing.status === "sold" ? '<span class="badge badge-sold">Sold</span> ' : "") + esc(placeLine(listing)) + "</p>" +
      priceBlockHtml(listing, ctx) +
      "<h1>" + esc(listing.address) + "</h1>" +
      '<p class="detail-place">' + esc([typeLine, bedBath(listing)].filter(Boolean).join(" · ")) + "</p>" +
      '<div class="detail-grid"><div>' +
        '<div class="actions">' +
          '<a class="btn btn-primary" href="#/book/' + encodeURIComponent(listing.id) + '" data-cta="book-showing">Book a Showing</a>' +
          '<button type="button" class="heart in-actions" data-fav="' + esc(favKey(listing)) + '" aria-pressed="' + (saved ? "true" : "false") + '" aria-label="' + esc((saved ? "Remove " : "Save ") + listing.address + (saved ? " from favourites" : " to favourites")) + '">' + HEART + "</button>" +
          (link ? '<a class="btn btn-secondary" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" data-cta="listing-link">Power of sale page</a>' : "") +
        "</div>" +
        infoHtml(listing, ctx) +
        remarksHtml(listing) +
        '<button type="button" class="text-btn" id="copy-link" data-cta="copy-link">Copy link</button>' +
      "</div><div>" +
        (hasCoords(listing) ? '<div id="detail-map" role="region" aria-label="Map location"></div>' : "<p>This home is not on the map.</p>") +
      "</div></div></div>";
  wireGallery(listing);
  var copyBtn = document.getElementById("copy-link");
  copyBtn.addEventListener("click", function () {
    var url = location.href;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { copyBtn.textContent = "Link copied"; }).catch(function () { copyBtn.textContent = url; });
    } else copyBtn.textContent = url;
  });
  if (!hasCoords(listing) || !Lmap) return;
  requestAnimationFrame(function () {
    if (token !== detailToken) return;
    var mapEl = document.getElementById("detail-map");
    if (!mapEl || document.getElementById("view-detail").hidden) return;
    state.detailMap = Lmap.map(mapEl, { scrollWheelZoom: false, maxZoom: 19 });
    tileLayer().addTo(state.detailMap);
    var sold = listing.status === "sold";
    var icon = Lmap.divIcon({
      className: "pin-wrap" + (sold ? " is-sold" : ""),
      html: '<span class="pin' + (sold ? " pin-sold" : "") + '" aria-hidden="true"></span>',
      iconSize: [36, 36],
      iconAnchor: [18, 32],
    });
    Lmap.marker([listing.lat, listing.lng], { icon: icon, keyboard: false }).addTo(state.detailMap);
    state.detailMap.setView([listing.lat, listing.lng], 15);
    setTimeout(function () {
      if (token === detailToken && state.detailMap) state.detailMap.invalidateSize();
    }, 80);
  });
}

function renderProject(project) {
  detailToken += 1;
  var token = detailToken;
  clearDetailMap();
  var view = document.getElementById("view-detail");
  document.title = project.name + " | Ammy Gill, Realtor";
  var saved = state.favs.has(favKey(project));
  var sqft = project.sqftFrom == null && project.sqftTo == null ? "" : (project.sqftFrom != null && project.sqftTo != null && project.sqftFrom !== project.sqftTo ? project.sqftFrom + " – " + project.sqftTo + " sq ft" : (project.sqftFrom || project.sqftTo) + " sq ft");
  var rows = [
    ["Builder", project.builder],
    ["Status", project.status],
    ["City", project.city],
    ["Region", project.region],
    ["Neighbourhood", project.neighbourhood],
    ["Home types", (project.propertyTypes || []).join(", ")],
    ["Price", priceRange(project) === "Not listed" ? "" : priceRange(project)],
    ["Lot sizes", project.lotSizes],
    ["Size", sqft],
    ["Estimated completion", project.estimatedCompletion],
    ["Deposit structure", project.depositStructure],
    ["Incentives", project.incentives],
    ["Fees", project.fees],
    ["Last checked", project.lastChecked],
  ];
  var info = rows.map(function (row) {
    return '<div class="info-row"><dt>' + esc(row[0]) + "</dt><dd>" + esc(shown(row[1])) + "</dd></div>";
  }).join("");
  var amenities = amenityRows(project).map(function (row) {
    if (!row.item) return "<li><strong>" + esc(row.label) + ":</strong> Not listed</li>";
    return "<li><strong>" + esc(row.label) + ":</strong> " + esc(row.item.name) + " · " + esc(row.item.km) + " km</li>";
  }).join("");
  view.innerHTML =
    '<div class="wrap detail">' +
      '<a class="back-link" href="#/c/pre-construction">← Pre-construction</a>' +
      (project.sample ? '<p class="sample-banner">Sample project. Not a real development.</p>' : "") +
      galleryHtml({ address: project.name, photoUrls: project.photoUrls, photos: [] }) +
      (priceRange(project) === "Not listed" ? '<p class="card-price price-request">Not listed</p>' : '<p class="card-price">' + esc(priceRange(project)) + "</p>") +
      "<h1>" + esc(project.name) + "</h1>" +
      '<p class="detail-place">' + esc(project.builder || "Builder not listed") + " · " + esc(project.city) + "</p>" +
      '<div class="actions">' +
        '<a class="btn btn-primary" href="#/book/precon:' + encodeURIComponent(project.id) + '" data-cta="book-consultation">Book a consultation</a>' +
        '<a class="btn btn-secondary" href="#/book/precon:' + encodeURIComponent(project.id) + '" data-cta="vip-pricing">Register for VIP pricing</a>' +
        '<button type="button" class="heart in-actions" data-fav="' + esc(favKey(project)) + '" aria-pressed="' + (saved ? "true" : "false") + '" aria-label="' + esc((saved ? "Remove " : "Save ") + project.name) + '">' + HEART + "</button>" +
      "</div>" +
      '<section class="info"><h2>Project details</h2><dl class="info-grid">' + info + "</dl></section>" +
      (project.description ? '<section class="remarks"><h2>Description</h2><p>' + esc(project.description) + "</p></section>" : "") +
      '<section class="info"><h2>Nearest amenities</h2><ul class="amenity-list">' + amenities + "</ul></section>" +
      (hasCoords(project) ? '<div id="detail-map" role="region" aria-label="Project and amenity map"></div>' : "<p>This project is not on the map.</p>") +
    "</div>";
  wireGallery({ address: project.name, photoUrls: project.photoUrls, photos: [] });
  if (!hasCoords(project) || !Lmap) return;
  requestAnimationFrame(function () {
    if (token !== detailToken) return;
    var mapEl = document.getElementById("detail-map");
    if (!mapEl) return;
    state.detailMap = Lmap.map(mapEl, { scrollWheelZoom: false, maxZoom: 19 });
    tileLayer().addTo(state.detailMap);
    var points = [[project.lat, project.lng]];
    Lmap.marker([project.lat, project.lng], {
      icon: Lmap.divIcon({ className: "pin-wrap", html: '<span class="pin"></span>', iconSize: [36, 36], iconAnchor: [18, 32] }),
      keyboard: false,
    }).bindTooltip(esc(project.name), { direction: "top", offset: [0, -16] }).addTo(state.detailMap);
    amenityRows(project).forEach(function (row) {
      if (!row.item || !Number.isFinite(Number(row.item.lat)) || !Number.isFinite(Number(row.item.lng))) return;
      points.push([row.item.lat, row.item.lng]);
      Lmap.circleMarker([row.item.lat, row.item.lng], { radius: 7, color: "#161616", weight: 2, fillColor: "#f3efe8", fillOpacity: 1 })
        .bindTooltip(esc(row.label + ": " + row.item.name), { direction: "top" })
        .addTo(state.detailMap);
    });
    if (points.length > 1) state.detailMap.fitBounds(points, { padding: [24, 24] });
    else state.detailMap.setView(points[0], 14);
    setTimeout(function () { if (token === detailToken && state.detailMap) state.detailMap.invalidateSize(); }, 80);
  });
}

function renderBook(id) {
  var project = id && String(id).indexOf("precon:") === 0 ? findListing(String(id).slice(7)) : null;
  var listing = !project && id ? findListing(id) : null;
  var view = document.getElementById("view-book");
  document.title = project ? "Book a consultation | Ammy Gill, Realtor" : "Book a Showing | Ammy Gill, Realtor";
  var context = project
    ? '<p class="book-property"><span class="summary-kicker">Pre-construction</span><strong>' + esc(project.name + ", " + project.city) + "</strong></p>" +
      '<p class="book-instruction">Use this calendar to register for VIP pricing or book a consultation. Please mention ' + esc(project.name) + ".</p>"
    : listing
    ? '<p class="book-property"><span class="summary-kicker">Selected property</span><strong>' + esc(listing.address + ", " + listing.city) + "</strong></p>" +
      '<p class="book-instruction">Please enter this address in the \'Which property would you like to see?\' field.</p>'
    : '<p class="book-instruction">When you book, please enter the property address in the \'Which property would you like to see?\' field. <a href="#/c/power-of-sale">See the homes</a></p>';
  view.innerHTML =
      '<div class="wrap book-intro"><h1>' + (project ? "Book a consultation" : "Book a Showing") + "</h1><p>Choose a date and time on Ammy's Google Calendar booking page below.</p></div>" +
    '<div class="wrap book-google"><div class="panel book-panel">' + context +
      '<iframe id="gcal-booking" class="booking-frame" src="' + esc(BOOKING_EMBED_URL) + '" title="Property Showing with Ammy Gill: Google Calendar booking page" width="100%" height="650"></iframe>' +
      '<div class="actions book-actions">' +
        '<a class="btn btn-secondary" href="' + esc(BOOKING_PAGE_URL) + '" target="_blank" rel="noopener noreferrer" data-cta="booking-tab">Open booking page in a new tab</a>' +
        (project ? '<a class="btn btn-secondary" href="' + listingHref(project) + '">Back to ' + esc(project.name) + "</a>" : "") +
        (listing ? '<a class="btn btn-secondary" href="' + listingHref(listing) + '">Back to ' + esc(listing.address) + "</a>" : "") +
      "</div>" +
      '<p class="form-fine">Prefer to talk? Call <a href="tel:+16478789898" data-cta="call">647-878-9898</a> or email <a href="mailto:Agillco@gmail.com" data-cta="email">Agillco@gmail.com</a>.</p>' +
    "</div></div>";
}


  // Off-Market Highway 413 video button
  function addOffMarketVideoButton() {
    var existing = document.getElementById("offmarket-video-btn");
    if (existing) existing.remove();
    var container = document.getElementById("om-listings-wrap") || document.querySelector("#main") || document.body;
    var btn = document.createElement("button");
    btn.id = "offmarket-video-btn";
    btn.innerHTML = "▶ Watch Highway 413 Corridor Overview";
    btn.style.cssText = "display:block;margin:1.5rem auto 1.25rem;padding:0.85rem 1.7rem;background:#d4b07a;color:#12100e;border:none;border-radius:6px;font-weight:600;font-size:1.05rem;cursor:pointer;";
    btn.onclick = function () {
      var overlay = document.createElement("div");
      overlay.style.cssText = "position:fixed;inset:0;background:rgba(18,16,14,0.94);z-index:9999;display:flex;align-items:center;justify-content:center;";
      overlay.innerHTML = '<div style="position:relative;width:90%;max-width:960px;"><video controls autoplay style="width:100%;border-radius:8px;background:#000;" src="/Highway-413-Corridor-Ammy-Gill.mp4"></video><button style="position:absolute;top:-14px;right:-14px;background:#d4b07a;color:#12100e;border:none;width:38px;height:38px;border-radius:50%;font-weight:bold;cursor:pointer;font-size:20px;line-height:1;">×</button></div>';
      var closeBtn = overlay.querySelector("button");
      closeBtn.onclick = function () { overlay.remove(); };
      overlay.onclick = function (e) { if (e.target === overlay) overlay.remove(); };
      document.body.appendChild(overlay);
    };
    var anchor = document.getElementById("om-listings") || container.firstChild;
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(btn, anchor);
    } else {
      container.prepend(btn);
    }
  }


// Off-Market map view
var omMap, omMarkers = [];
function initOffMarketMap(rows) {
  if (typeof L === "undefined") return;
  if (!omMap) {
    omMap = L.map("om-map").setView([43.78, -79.75], 10);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap"
    }).addTo(omMap);
    // Approximate Highway 413 corridor (blue line based on reference maps)
    var hwy413 = [
      [43.52, -79.85], [43.58, -79.82], [43.65, -79.78], [43.72, -79.75],
      [43.78, -79.72], [43.82, -79.68], [43.85, -79.62], [43.88, -79.55]
    ];
    L.polyline(hwy413, {color: "#1a73e8", weight: 5, opacity: 0.85}).addTo(omMap);
    // Community labels
    var communities = [
      {name: "Georgetown", lat: 43.65, lng: -79.92},
      {name: "Brampton", lat: 43.73, lng: -79.76},
      {name: "Caledon", lat: 43.85, lng: -79.87},
      {name: "Bolton", lat: 43.87, lng: -79.74},
      {name: "Vaughan", lat: 43.84, lng: -79.53}
    ];
    communities.forEach(function (c) {
      L.marker([c.lat, c.lng]).addTo(omMap).bindPopup("<strong>" + c.name + "</strong><br>Highway 413 corridor");
    });
  }
  // Clear old markers
  omMarkers.forEach(function (m) { omMap.removeLayer(m); });
  omMarkers = [];
  // Approximate property locations (Caledon / Humber / King-Kennedy area)
  var locs = [
    {id: "om-creditview-mayfield", lat: 43.78, lng: -79.85},
    {id: "om-mississauga-mayfield", lat: 43.76, lng: -79.82},
    {id: "om-creditview-rmd", lat: 43.79, lng: -79.84},
    {id: "om-king-kennedy-rr", lat: 43.82, lng: -79.78},
    {id: "om-king-kennedy-small", lat: 43.81, lng: -79.77},
    {id: "om-humber-large", lat: 43.88, lng: -79.72},
    {id: "om-humber-346", lat: 43.87, lng: -79.71},
    {id: "om-humber-ranch", lat: 43.86, lng: -79.70},
    {id: "om-humber-sidesplit", lat: 43.85, lng: -79.69}
  ];
  rows.forEach(function (row) {
    var loc = locs.find(function (l) { return l.id === row.id; });
    if (loc) {
      var m = L.marker([loc.lat, loc.lng]).addTo(omMap)
        .bindPopup("<strong>" + (row.neighbourhood || row.city) + "</strong><br>" + (row.priceNote || "Please Contact") + "<br>" + (row.sqft || ""));
      omMarkers.push(m);
    }
  });
  if (omMarkers.length) omMap.fitBounds(L.featureGroup(omMarkers).getBounds().pad(0.2));
}
function setupOffMarketViewToggle() {
  var wrap = document.getElementById("om-listings-wrap");
  var listEl = document.getElementById("om-listings");
  if (!wrap || !listEl) return;

  // Inject buttons and map container if they are missing
  if (!document.getElementById("om-view-list")) {
    var bar = document.createElement("div");
    bar.style.cssText = "margin:1rem 0 1.5rem;display:flex;gap:0.5rem;";
    bar.innerHTML = '<button id="om-view-list" class="btn btn-primary" style="background:#d4b07a;color:#12100e;">List View</button><button id="om-view-map" class="btn" style="background:#f6f1e8;color:#12100e;border:1px solid #d4b07a;">Map View</button>';
    listEl.parentNode.insertBefore(bar, listEl);
  }
  if (!document.getElementById("om-map")) {
    var mapDiv = document.createElement("div");
    mapDiv.id = "om-map";
    mapDiv.style.cssText = "height:520px;border-radius:8px;margin-bottom:1.5rem;display:none;border:1px solid #e5e0d8;";
    listEl.parentNode.insertBefore(mapDiv, listEl);
  }

  var listBtn = document.getElementById("om-view-list");
  var mapBtn = document.getElementById("om-view-map");
  var mapEl = document.getElementById("om-map");
  if (!listBtn || !mapBtn) return;
  listBtn.onclick = function () {
    mapEl.style.display = "none";
    listEl.style.display = "";
    listBtn.style.background = "#d4b07a";
    mapBtn.style.background = "#f6f1e8";
  };
  mapBtn.onclick = function () {
    mapEl.style.display = "block";
    listEl.style.display = "none";
    mapBtn.style.background = "#d4b07a";
    listBtn.style.background = "#f6f1e8";
    if (state.offMarket) {
      if (typeof L === "undefined") {
        var s = document.createElement("script");
        s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
        s.onload = function () { initOffMarketMap(state.offMarket); };
        document.head.appendChild(s);
      } else {
        initOffMarketMap(state.offMarket);
      }
    }
  };
}

function renderOffMarket() {
  document.title = "Off-Market & Exclusive Properties | Ammy Gill, Realtor";
  var wrap = document.getElementById("om-listings-wrap");
  var list = document.getElementById("om-listings");
  var empty = document.getElementById("om-empty");
  var show = function (rows) {
    var valid = (Array.isArray(rows) ? rows : []).filter(function (row) { return row && (row.city || row.neighbourhood || row.address); });
    wrap.hidden = valid.length === 0;
    empty.hidden = valid.length > 0;
    list.innerHTML = valid.map(function (row, index) { return "<li>" + offMarketCard(row, index) + "</li>"; }).join("");
    addOffMarketVideoButton();
    setupOffMarketViewToggle();
  };
  if (state.offMarket) { show(state.offMarket); return; }
  loadJson("/data/off-market/listings.json").then(function (rows) {
    state.offMarket = Array.isArray(rows) ? rows : [];
    if (state.routeName === "offmarket") show(state.offMarket);
  }).catch(function () { state.offMarket = []; });
}

function offMarketCard(row, index) {
  var hide = row.hideAddress && !state.registered;
  var photo = Array.isArray(row.photoUrls) && row.photoUrls.length ? row.photoUrls[0] : "";
  var place = [row.neighbourhood, row.city].filter(Boolean).join(", ");
  var price = Number.isFinite(Number(row.price)) && row.price !== null && row.price !== "" ? money(Number(row.price)) : (row.priceNote || "Price on request");
  var meta = bedBath({ beds: row.beds == null ? null : row.beds, baths: row.baths == null ? null : row.baths });
  return '<div class="card-wrap"><div class="card om-card om-listing-card">' +
    (photo ? '<img class="card-photo" src="' + esc(photo) + '" alt="" width="640" height="400"' + (index > 1 ? ' loading="lazy"' : "") + ' decoding="async">' : "") +
    '<p class="card-kicker"><span class="badge">Off market</span> ' + esc(place) + "</p>" +
    '<p class="card-price">' + esc(price) + "</p>" +
    (hide
      ? '<p class="card-address">Address shared with registered buyers</p><p class="om-lock"><a href="#om-buyer-panel" data-om-jump="om-buyer-form">Get off-market access</a></p>'
      : '<p class="card-address">' + esc(row.address || place) + "</p>") +
    (row.propertyType ? '<p class="card-type">' + esc(row.propertyType) + "</p>" : "") +
    '<p class="card-meta">' + esc(meta) + (row.sqft ? " · " + esc(row.sqft) : "") + "</p>" +
    (row.description ? '<p class="card-note">' + esc(String(row.description).slice(0, 240)) + "</p>" : "") +
    "</div></div>";
}

function setupOffMarketForms() {
  var specs = [
    { id: "om-buyer-form", event: "offmarket_lead_submit", extra: null },
    { id: "om-seller-form", event: "offmarket_seller_submit", extra: "address" },
  ];
  specs.forEach(function (spec) {
    var form = document.getElementById(spec.id);
    if (!form) return;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var alertBox = form.querySelector("[data-om-alert]");
      alertBox.hidden = true;
      var ok = validateForm(form);
      if (spec.extra) ok = setField(form, spec.extra, form.elements[spec.extra].value.trim().length > 4, "Enter the property address.") && ok;
      if (!ok) return;
      if (form.elements["bot-field"].value) return;
      var button = form.querySelector("button[type=submit]");
      button.disabled = true;
      try {
        var body = new URLSearchParams(new FormData(form)).toString();
        var response = await fetch("/", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: body,
        });
        if (!response.ok) throw new Error(String(response.status));
        track({ type: spec.event, category: "off-market" });
        form.hidden = true;
        var panel = form.closest(".om-panel");
        panel.querySelectorAll(".om-panel-sub").forEach(function (el) { el.hidden = true; });
        var thanks = panel.querySelector("[data-om-thanks]");
        thanks.hidden = false;
        thanks.focus();
      } catch (err) {
        alertBox.hidden = false;
        alertBox.textContent = "The form didn't go through. Check your connection and try again, or call 647-878-9898.";
      } finally {
        button.disabled = false;
      }
    });
  });
  document.addEventListener("click", function (event) {
    var jump = event.target.closest("[data-om-jump]");
    if (!jump) return;
    event.preventDefault();
    var form = document.getElementById(jump.getAttribute("data-om-jump"));
    if (!form) return;
    var panel = form.closest(".om-panel");
    panel.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    var first = form.hidden ? null : form.querySelector("input[name=name]");
    if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 350);
  });
}

function setupHomeValue() {
  var open = document.getElementById("hv-open");
  var layer = document.getElementById("hv-layer");
  var form = document.getElementById("hv-form");
  if (!open || !layer || !form) return;
  var lastFocus = null;
  function show() {
    lastFocus = document.activeElement;
    layer.hidden = false;
    document.documentElement.classList.add("hv-open");
    var first = form.hidden ? document.getElementById("hv-close") : form.elements.name;
    first.focus();
  }
  function hide() {
    layer.hidden = true;
    document.documentElement.classList.remove("hv-open");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  open.addEventListener("click", show);
  document.getElementById("hv-close").addEventListener("click", hide);
  layer.addEventListener("click", function (event) { if (event.target === layer) hide(); });
  document.addEventListener("keydown", function (event) { if (event.key === "Escape" && !layer.hidden) hide(); });
  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    var alertBox = document.getElementById("hv-alert");
    alertBox.hidden = true;
    var ok = validateForm(form);
    ok = setField(form, "address", form.elements.address.value.trim().length > 4, "Enter the house address.") && ok;
    if (!ok) return;
    if (form.elements["bot-field"].value) return;
    var button = form.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      var body = new URLSearchParams(new FormData(form)).toString();
      var response = await fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body });
      if (!response.ok) throw new Error(String(response.status));
      track({ type: "home_value_submit" });
      form.hidden = true;
      var thanks = document.getElementById("hv-thanks");
      thanks.hidden = false;
      thanks.focus();
    } catch (err) {
      alertBox.hidden = false;
      alertBox.textContent = "The form didn't go through. Check your connection and try again, or call 647-878-9898.";
    } finally {
      button.disabled = false;
    }
  });
}

function tileLayer() {
  return Lmap.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  });
}

function ensureMap() {
  if (!Lmap || state.map) return;
  var el = document.getElementById("map");
  if (!el) return;
  state.map = Lmap.map(el, { scrollWheelZoom: false, maxZoom: 19 });
  tileLayer().addTo(state.map);
  if (Lmap.MarkerClusterGroup) {
    state.cluster = new Lmap.MarkerClusterGroup({
      chunkedLoading: false,
      maxClusterRadius: 48,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false,
      zoomToBoundsOnClick: true,
      removeOutsideVisibleBounds: true,
      animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      iconCreateFunction: function (cluster) {
        var markers = cluster.getAllChildMarkers();
        var sold = markers.length > 0 && markers.every(function (marker) { return marker.options.sold; });
        return Lmap.divIcon({
          className: "cluster-icon" + (sold ? " cluster-sold" : ""),
          html: "<span>" + cluster.getChildCount() + "</span>",
          iconSize: [44, 44],
          iconAnchor: [22, 22],
        });
      },
    });
  } else {
    state.cluster = Lmap.layerGroup();
  }
  state.cluster.addTo(state.map);
  state.map.setView([43.72, -79.38], 9);
}

function makeMarker(listing) {
  var sold = listing.status === "sold";
  var label = tooltipText(listing, { unlocked: pricesOn(listing.category) });
  var icon = Lmap.divIcon({
    className: "pin-wrap" + (sold ? " is-sold" : ""),
    html: '<button type="button" class="pin-btn" aria-label="' + esc(label) + '"><span class="pin' + (sold ? " pin-sold" : "") + '"></span></button>',
    iconSize: [36, 36],
    iconAnchor: [18, 32],
  });
  var marker = Lmap.marker([listing.lat, listing.lng], {
    icon: icon,
    keyboard: false,
    listingId: listing.id,
    sold: sold,
  });
  marker.bindTooltip(esc(label), { direction: "top", offset: [0, -18], opacity: 1 });
  marker.on("click", function () { location.hash = "#/listing/" + encodeURIComponent(listing.id); });
  marker.on("mouseover", function () { highlight(listing.id); });
  marker.on("mouseout", function () { highlight(""); });
  return marker;
}

function drawMarkers(listings) {
  var token = ++drawToken;
  state.markerById = {};
  state.hotId = "";
  if (!state.cluster) return;
  var placed = listings.filter(hasCoords);
  state.cluster.clearLayers();
  if (!placed.length) {
    fitMap([]);
    return;
  }
  var markers = [];
  var i = 0;
  function step() {
    if (token !== drawToken || !state.cluster) return;
    var end = Math.min(i + 200, placed.length);
    for (; i < end; i++) {
      var marker = makeMarker(placed[i]);
      markers.push(marker);
      state.markerById[placed[i].id] = marker;
    }
    if (i < placed.length) requestAnimationFrame(step);
    else {
      if (state.cluster.addLayers) state.cluster.addLayers(markers);
      else markers.forEach(function (marker) { state.cluster.addLayer(marker); });
      fitMap(placed.map(function (listing) { return [listing.lat, listing.lng]; }));
    }
  }
  step();
}

var boundaryCache = {};
fetch("/data/boundaries/index.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { state.boundaryIndex = j || {}; }).catch(function () { state.boundaryIndex = {}; });
var boundaryToken = 0;
var boundaryLayer = null;
var boundaryKey = "";

function boundarySlug(name) {
  return String(name || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\./g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function loadBoundary(file) {
  if (boundaryCache[file]) return boundaryCache[file];
  boundaryCache[file] = fetch("/data/boundaries/" + file, { cache: "force-cache" }).then(function (res) {
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  }).catch(function () { boundaryCache[file] = null; return null; });
  return boundaryCache[file];
}

// Which outline to draw: a single selected city wins, otherwise a selected region. Community is best effort.
function boundaryTarget() {
  if (!isBrowse(state.routeName) || state.routeName === "favourites") return null;
  var f = state.filters || {};
  var cities = f.cities || [];
  var base = null;
  if (cities.length === 1) base = { kind: "city", file: "city-" + boundarySlug(cities[0]) + ".geojson", label: cities[0] };
  else if (cities.length > 1) base = { kind: "cities", files: cities.map(function (c) { return "city-" + boundarySlug(c) + ".geojson"; }), label: cities.join(", ") };
  else if (f.region && f.region !== "all") base = { kind: "region", file: "region-" + boundarySlug(f.region) + ".geojson", label: f.region };
  if (f.comm && base) base.community = f.comm;
  else if (f.comm && !base) base = { kind: "community-only", community: f.comm };
  return base;
}

function clearBoundary() {
  if (boundaryLayer && state.map) state.map.removeLayer(boundaryLayer);
  boundaryLayer = null;
}

function drawBoundary(features) {
  clearBoundary();
  if (!features.length || !state.map) return null;
  boundaryLayer = Lmap.geoJSON({ type: "FeatureCollection", features: features }, {
    interactive: false,
    style: { color: "#c8102e", weight: 2.5, opacity: 0.9, fillColor: "#ec1e28", fillOpacity: 0.08, dashArray: null },
  }).addTo(state.map);
  if (boundaryLayer.bringToBack) boundaryLayer.bringToBack();
  return boundaryLayer.getBounds();
}

function fitDefault(coords) {
  if (!coords.length) state.map.setView([43.72, -79.38], 9);
  else if (coords.length === 1) state.map.setView(coords[0], 14);
  else state.map.fitBounds(coords, { padding: [28, 28], animate: false });
}

function listingBoundsFor(rows) {
  var pts = rows.filter(hasCoords).map(function (r) { return [r.lat, r.lng]; });
  return pts;
}

function fitMap(coords) {
  if (!state.map) return;
  requestAnimationFrame(function () {
    if (!state.map) return;
    state.map.invalidateSize();
    var target = boundaryTarget();
    var token = ++boundaryToken;
    if (!target) {
      boundaryKey = "";
      clearBoundary();
      fitDefault(coords);
      return;
    }
    var key = JSON.stringify(target) + "|" + state.category + "|" + state.routeName;
    var files = target.files || (target.file ? [target.file] : []);
    Promise.all(files.map(loadBoundary)).then(function (loaded) {
      if (token !== boundaryToken || !state.map) return;
      var features = loaded.filter(function (x) { return x && x.geometry; });
      // Community outline: only when a saved boundary exists (data/boundaries/community-<city>-<name>.geojson)
      var commPromise = Promise.resolve(null);
      if (target.community && target.kind === "city" && state.boundaryIndex && (state.boundaryIndex.communities || {})[boundarySlug(target.label) + "/" + boundarySlug(target.community)]) {
        commPromise = loadBoundary("community-" + boundarySlug(target.label) + "-" + boundarySlug(target.community) + ".geojson");
      }
      return commPromise.then(function (comm) {
        if (token !== boundaryToken || !state.map) return;
        var rows = currentFiltered();
        var bounds = null;
        if (comm && comm.geometry) bounds = drawBoundary([comm]);
        else if (features.length) bounds = drawBoundary(features);
        else if (target.community && rows.length) {
          clearBoundary();
          var pts = listingBoundsFor(rows);
          if (pts.length) bounds = Lmap.latLngBounds(pts);
        } else clearBoundary();
        if (bounds && bounds.isValid && bounds.isValid()) state.map.fitBounds(bounds, { padding: [24, 24], animate: false });
        else fitDefault(coords); // fallback: fit the listings of the selected area
        state.map.boundaryInfo = { target: target, drawn: !!(comm && comm.geometry) || features.length > 0 };
      });
    });
  });
}

function highlight(id) {
  if (state.hotId && state.markerById[state.hotId]) {
    var prev = state.markerById[state.hotId].getElement();
    if (prev) prev.classList.remove("is-hot");
  }
  state.hotId = id || "";
  document.querySelectorAll("#cards .card, #home-preview .card, #home-sold .card").forEach(function (card) {
    var on = !!id && card.dataset.id === id;
    card.classList.toggle("is-hot", on);
    if (on && window.matchMedia("(min-width: 1040px)").matches) card.scrollIntoView({ block: "nearest" });
  });
  if (id && state.markerById[id]) {
    var el = state.markerById[id].getElement();
    if (el) el.classList.add("is-hot");
  }
}

function clearDetailMap() {
  if (state.detailMap) {
    state.detailMap.remove();
    state.detailMap = null;
  }
}

function closeLightbox() {
  if (!lb) return;
  lb.root.remove();
  document.body.classList.remove("lb-open");
  document.removeEventListener("keydown", lb.onKey, true);
  var opener = lb.opener;
  lb = null;
  if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
}

function openLightbox(listing, index, opener) {
  closeLightbox();
  var photos = gallerySources(listing).sources;
  var n = photos.length;
  if (!n) return;
  var cur = Math.max(0, Math.min(index, n - 1));
  var root = document.createElement("div");
  root.className = "lightbox";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Photos of " + listing.address);
  root.innerHTML =
    '<div class="lb-bar"><p class="lb-count" aria-live="polite"></p><button type="button" class="lb-btn lb-close" aria-label="Close photos">&times;</button></div>' +
    '<div class="lb-stage"><img class="lb-img" alt="" draggable="false"></div>' +
    (n > 1 ? '<button type="button" class="lb-btn lb-nav lb-prev" aria-label="Previous photo">&#8249;</button><button type="button" class="lb-btn lb-nav lb-next" aria-label="Next photo">&#8250;</button>' : "");
  document.body.appendChild(root);
  document.body.classList.add("lb-open");
  var img = root.querySelector(".lb-img");
  var count = root.querySelector(".lb-count");
  function show(i) {
    cur = (i + n) % n;
    img.src = photos[cur];
    img.alt = listing.address + ", photo " + (cur + 1) + " of " + n;
    count.textContent = (cur + 1) + " / " + n;
  }
  function onKey(event) {
    if (event.key === "Escape") { event.preventDefault(); closeLightbox(); }
    else if (event.key === "ArrowRight") { event.preventDefault(); show(cur + 1); }
    else if (event.key === "ArrowLeft") { event.preventDefault(); show(cur - 1); }
  }
  document.addEventListener("keydown", onKey, true);
  root.addEventListener("click", function (event) {
    if (event.target.closest(".lb-close") || event.target.classList.contains("lb-stage")) closeLightbox();
    else if (event.target.closest(".lb-prev")) show(cur - 1);
    else if (event.target.closest(".lb-next")) show(cur + 1);
  });
  lb = { root: root, onKey: onKey, opener: opener };
  show(cur);
  root.querySelector(".lb-close").focus({ preventScroll: true });
}

function wireGallery(listing) {
  var root = document.querySelector("#view-detail .gallery");
  if (!root) return;
  root.addEventListener("click", function (event) {
    var target = event.target.closest("[data-photo]");
    if (!target) return;
    openLightbox(listing, Number(target.dataset.photo), target);
  });
}

function parseRoute() {
  var raw = (location.hash || "").replace(/^#/, "");
  if (raw.charAt(0) === "/") raw = raw.slice(1);
  var qIndex = raw.indexOf("?");
  var path = qIndex === -1 ? raw : raw.slice(0, qIndex);
  var params = new URLSearchParams(qIndex === -1 ? "" : raw.slice(qIndex + 1));
  var parts = path.split("/").filter(Boolean);
  var head = parts[0] || "home";
  if (head === "c" && parts[1] === "commercial") return { name: "commercial", category: "commercial", params: params };
  if (head === "c" && parts[1] === "off-market") return { name: "offmarket", category: "off-market", params: params };
  if (head === "c" && categoryById(parts[1])) {
    var category = parts[1];
    if (parts[2] === "sold") return { name: "sold", category: category, params: params };
    if (parts[2] && parts[3]) return { name: "detail", category: category, city: decodeURIComponent(parts[2]), id: decodeURIComponent(parts[3]), params: params };
    return { name: "listings", category: category, params: params };
  }
  if (head === "listings") return { name: "listings", category: "power-of-sale", params: params };
  if (head === "sold") return { name: "sold", category: "power-of-sale", params: params };
  if (head === "favourites") return { name: "favourites", category: "home", params: params };
  if (head === "listing" && parts[1]) return { name: "detail", category: "power-of-sale", id: decodeURIComponent(parts[1]), params: params };
  if (head === "book") return { name: "book", category: state.category || "home", id: parts[1] ? decodeURIComponent(parts[1]) : "", params: params };
  return { name: "home", category: "home", params: params };
}

function readIds(params) {
  var all = params.getAll("item").concat(params.getAll("id")).filter(Boolean);
  if (all.length === 1 && all[0].indexOf(",") !== -1 && all[0].indexOf("/") === -1) {
    return all[0].split(",").map(function (part) { return part.trim(); }).filter(Boolean);
  }
  return all;
}

function viewFor(name) {
  return isBrowse(name) ? "browse" : name;
}

async function render(opts) {
  if (!state.ready) return;
  closeLightbox();
  var route = parseRoute();
  var previous = state.routeName;
  var trackPage = !opts || opts.track !== false;
  if (document.documentElement.dataset.gate === "locked") trackPage = false;
  state.category = route.name === "home" ? "home" : (route.category || "power-of-sale");
  state.routeName = route.name;
  var dataRoute = route.name === "home" ? { name: "home", category: "power-of-sale", params: route.params } : route;
  if (route.name === "favourites") state.sharedIds = readIds(route.params);
  var started = state.loadToken;
  var dataCategory = dataRoute.category || "power-of-sale";
  var meta = categoryById(dataCategory);
  if (meta && meta.projects) await ensureProjects();
  else if (meta) {
    try { await ensureIndex(dataCategory); } catch (err) { showDataError(); }
  }
  refreshLookups();
  if (isBrowse(route.name)) {
    state.filters = parseFilters(route.params, filterKnown());
    applyFiltersToControls();
    state.shown = PAGE_SIZE;
  }
  await ensureViewData(dataRoute);
  if (state.loadToken !== started + 1) return;
  state.routeName = route.name;
  document.querySelectorAll("[data-view]").forEach(function (el) {
    el.hidden = el.dataset.view !== viewFor(route.name);
  });
  applyFiltersToControls();
  refreshNav();
  if (route.name === "home") renderHome();
  else if (isBrowse(route.name)) renderBrowse(true);
  else if (route.name === "detail") renderDetail(route.id);
  else if (route.name === "book") renderBook(route.id);
  else if (route.name === "offmarket") renderOffMarket();
  else if (route.name === "commercial") document.title = "Commercial listings coming soon | Ammy Gill, Realtor";
  var pageKey = route.name + ":" + (route.category || "") + ":" + (route.id || "");
  if (trackPage && pageKey !== state.pageKey) {
    state.pageKey = pageKey;
    track({ type: "page_view", path: route.name, category: state.category });
    if (route.name === "offmarket") track({ type: "offmarket_view", category: "off-market" });
    if (route.name === "detail" && route.id) track({ type: "listing_view", listingId: route.id, category: route.category || state.category });
  }
  if (previous && previous !== route.name) {
    window.scrollTo(0, 0);
    var heading = document.querySelector("[data-view]:not([hidden]) h1");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    }
  }
}

function toggleFav(id) {
  if (!id) return;
  var listing = findListing(id);
  var parts = String(id).split("/");
  var listingId = parts.length >= 3 ? parts.slice(2).join("/") : id;
  var category = parts.length >= 3 ? parts[0] : (listing && listing.category) || state.category;
  if (state.favs.has(id)) {
    state.favs.delete(id);
    track({ type: "favourite_remove", listingId: listingId, category: category });
  } else {
    state.favs.add(id);
    track({ type: "favourite_add", listingId: listingId, category: category });
  }
  writeFavs();
  var on = state.favs.has(id);
  document.querySelectorAll('[data-fav="' + id.replace(/"/g, "") + '"]').forEach(function (btn) {
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    var address = listing ? listing.address : "this home";
    btn.setAttribute("aria-label", (on ? "Remove " : "Save ") + address + (on ? " from favourites" : " to favourites"));
  });
  if (state.routeName === "favourites") renderCards();
}

function shareFavs() {
  var ids = Array.from(state.favs);
  if (!ids.length) return;
  var params = new URLSearchParams();
  ids.forEach(function (id) { params.append("item", id); });
  var url = location.origin + "/#/favourites?" + params.toString();
  var button = document.getElementById("share-favs");
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(function () { button.textContent = "Link copied"; }).catch(function () { button.textContent = url; });
  } else button.textContent = url;
}

function saveShared() {
  state.sharedIds.forEach(function (id) { state.favs.add(id); });
  writeFavs();
  document.getElementById("save-shared").textContent = "Saved";
}

function setField(form, name, ok, message) {
  var input = form.elements[name];
  var field = input.closest(".field");
  var error = field.querySelector(".field-error");
  field.classList.toggle("is-invalid", !ok);
  input.setAttribute("aria-invalid", ok ? "false" : "true");
  error.hidden = ok;
  error.textContent = ok ? "" : message;
  return ok;
}

function validateForm(form) {
  var nameOk = setField(form, "name", form.elements.name.value.trim().length > 0, "Enter your name.");
  var digits = form.elements.phone.value.replace(/\D/g, "").length;
  var phoneOk = setField(form, "phone", digits >= 10, "Enter a phone number with at least 10 digits.");
  var emailOk = setField(form, "email", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.elements.email.value.trim()), "Enter a valid email address.");
  if (nameOk && phoneOk && emailOk) return true;
  var invalid = form.querySelector(".field.is-invalid input");
  if (invalid) invalid.focus();
  return false;
}

async function ensureSoldFull() {
  var targets = [];
  if (state.routeName === "favourites") targets = ["power-of-sale", "estate"];
  else if (categoryById(state.category) && categoryById(state.category).sold) targets = [state.category];
  for (var i = 0; i < targets.length; i++) await ensureSold(targets[i], true);
}

function openLead(mode) {
  if (state.registered && pricesOn(state.category)) return;
  var heading = document.getElementById("lead-heading");
  var lede = document.getElementById("lead-lede");
  var button = document.querySelector("#vip-form button[type=submit]");
  if (mode === "sold") {
    heading.textContent = "Sign up free to see sold prices";
    lede.textContent = "Leave your name, phone, and email. Sold prices and sold dates then open on this device.";
    button.textContent = "See sold prices";
  }
  document.getElementById("lead-layer").classList.add("is-open");
  document.documentElement.classList.add("lead-open");
  document.getElementById("name").focus();
}

function closeLead() {
  if (document.documentElement.dataset.gate === "locked") return;
  document.getElementById("lead-layer").classList.remove("is-open");
  document.documentElement.classList.remove("lead-open");
}

async function onRegistered() {
  state.registered = true;
  document.documentElement.removeAttribute("data-gate");
  closeLead();
  var shell = document.getElementById("site-shell");
  if (shell) shell.inert = false;
  await ensureSoldFull();
  state.pageKey = "";
  render({ track: true });
  var video = document.getElementById("hero-video");
  if (video && video.paused) {
    var play = video.play();
    if (play && play.catch) play.catch(function () {});
  }
}

function setupForm() {
  var form = document.getElementById("vip-form");
  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    var alert = document.getElementById("form-alert");
    alert.hidden = true;
    if (!validateForm(form)) return;
    if (form.elements["bot-field"].value) return;
    var button = form.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      var body = new URLSearchParams(new FormData(form)).toString();
      var response = await fetch("/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body,
      });
      if (!response.ok) throw new Error(String(response.status));
      localStorage.setItem("posh.vip", JSON.stringify({
        ok: true,
        name: form.elements.name.value.trim(),
        at: new Date().toISOString(),
      }));
      track({ type: "form_submit" });
      await onRegistered();
    } catch (err) {
      alert.hidden = false;
      alert.textContent = "The form didn't go through. Check your connection and try again, or call 647-878-9898.";
    } finally {
      button.disabled = false;
    }
  });
  document.getElementById("lead-close").addEventListener("click", closeLead);
}

function setupClicks() {
  document.addEventListener("click", function (event) {
    var catLink = event.target.closest("[data-cat]");
    if (catLink) track({ type: "category_click", category: catLink.dataset.cat });
    var opener = event.target.closest("[data-open-sold-form]");
    if (opener) {
      event.preventDefault();
      if (state.registered) {
        ensureSoldFull().then(function () { render(); });
        return;
      }
      openLead("sold");
      track({ type: "cta_click", cta: "sold-signup" });
      return;
    }
    var fav = event.target.closest("[data-fav]");
    if (fav) {
      event.preventDefault();
      event.stopPropagation();
      toggleFav(fav.getAttribute("data-fav"));
      return;
    }
    var cta = event.target.closest("[data-cta]");
    if (cta) track({ type: "cta_click", cta: cta.dataset.cta });
  });
  document.addEventListener("keydown", function (event) {
    var layer = document.getElementById("lead-layer");
    var open = document.documentElement.dataset.gate === "locked" || layer.classList.contains("is-open");
    if (!open) return;
    if (event.key === "Escape") {
      closeLead();
      return;
    }
    if (event.key !== "Tab") return;
    var items = Array.prototype.filter.call(layer.querySelectorAll("a, button, input, select, textarea"), function (el) {
      return !el.disabled && !el.closest(".hp") && el.offsetParent !== null;
    });
    if (!items.length) return;
    var first = items[0];
    var last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
  document.addEventListener("error", function (event) {
    var img = event.target;
    if (!img || img.tagName !== "IMG") return;
    var fallback = img.getAttribute("data-fallback");
    if (fallback && img.getAttribute("src") !== fallback) {
      img.setAttribute("src", fallback);
      return;
    }
    img.hidden = true;
  }, true);
  var cards = document.getElementById("cards");
  cards.addEventListener("mouseover", function (event) {
    var card = event.target.closest(".card");
    if (card) highlight(card.dataset.id);
  });
  cards.addEventListener("mouseout", function (event) {
    var card = event.target.closest(".card");
    if (!card) return;
    var next = event.relatedTarget && event.relatedTarget.closest ? event.relatedTarget.closest(".card") : null;
    if (next !== card) highlight("");
  });
}

function setupVideo() {
  var video = document.getElementById("hero-video");
  var button = document.getElementById("sound-btn");
  if (!video || !button) return;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function sync() {
    var sounding = !video.paused && !video.muted;
    button.textContent = sounding ? "Mute" : "Play with sound";
    button.setAttribute("aria-pressed", sounding ? "true" : "false");
  }
  if (reduce) {
    video.removeAttribute("autoplay");
    video.pause();
  } else {
    video.muted = true;
    var play = video.play();
    if (play && play.catch) play.catch(function () {});
  }
  video.addEventListener("play", function () {
    if (!videoFlags.muted) {
      videoFlags.muted = true;
      track({ type: "video_play", sound: false });
    }
    sync();
  });
  button.addEventListener("click", function () {
    if (!video.paused && !video.muted) {
      video.muted = true;
      sync();
      return;
    }
    video.muted = false;
    var started = video.play();
    if (started && started.then) {
      started.then(function () {
        if (!videoFlags.sound) {
          videoFlags.sound = true;
          track({ type: "video_play", sound: true });
        }
        sync();
      }).catch(function () {
        video.muted = true;
        sync();
      });
    }
    sync();
  });
  sync();
}

async function init() {
  Lmap = window.L || null;
  state.entry = document.documentElement.dataset.entry === "vip" ? "vip" : "open";
  state.visitor = visitorId();
  state.favs = readFavs();
  state.registered = readVip();
  updateFavBadge();
  setupVideo();
  setupForm();
  setupOffMarketForms();
  setupHomeValue();
  setupClicks();
  var shell = document.getElementById("site-shell");
  if (document.documentElement.dataset.gate === "locked" && shell) shell.inert = true;
  if (!Lmap) {
    var map = document.getElementById("map");
    if (map) map.innerHTML = '<p class="map-fallback">The map could not be loaded. The list still works.</p>';
  }
  wireFilters();
  state.ready = true;
  await render({ track: document.documentElement.dataset.gate !== "locked" });
  if (document.documentElement.dataset.gate === "locked") {
    var name = document.getElementById("name");
    if (name) name.focus();
  }
  window.addEventListener("hashchange", function () { render(); });
  window.addEventListener("storage", function (event) {
    if (event.key !== "posh.favourites") return;
    state.favs = readFavs();
    updateFavBadge();
    if (state.ready) render({ track: false });
  });
}

init();
