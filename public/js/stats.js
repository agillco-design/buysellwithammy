var names = new Map();

function text(value) {
  return String(value == null ? "" : value);
}

function clear(node) {
  node.replaceChildren();
}

function addText(parent, tag, value) {
  var el = document.createElement(tag);
  el.textContent = text(value);
  parent.appendChild(el);
  return el;
}

async function loadNames() {
  var files = ["/data/active.json", "/data/sold-summary.json"];
  for (var i = 0; i < files.length; i++) {
    try {
      var response = await fetch(files[i], { cache: "no-cache" });
      if (!response.ok) continue;
      var rows = await response.json();
      if (!Array.isArray(rows)) continue;
      rows.forEach(function (row) {
        if (row && row.id) names.set(row.id, (row.address || row.id) + (row.city ? ", " + row.city : ""));
      });
    } catch (err) {}
  }
}

function label(id) {
  return names.get(id) || id;
}

var CTA_LABELS = {
  "sold-signup": "Sold sign-up",
  "book-showing": "Book a showing",
  call: "Call",
  "om-buyer-jump": "Get off-market access (button)",
  "om-seller-jump": "Sell off-market (button)",
  email: "Email",
  website: "Website",
  "view-homes": "View the homes",
  "listing-link": "Listing link",
  "share-favourites": "Share favourites",
  "copy-link": "Copy link",
  "booking-tab": "Booking page",
};

function bar(parent, name, count, max) {
  var row = document.createElement("div");
  row.className = "bar-row";
  addText(row, "span", name);
  addText(row, "strong", String(count));
  var track = document.createElement("div");
  track.className = "bar";
  var fill = document.createElement("i");
  fill.style.width = max ? Math.max(4, Math.round((count / max) * 100)) + "%" : "0%";
  track.appendChild(fill);
  row.appendChild(track);
  parent.appendChild(row);
}

function filterLine(filters) {
  if (!filters) return "All homes";
  var bits = [];
  if (filters.region && filters.region !== "all") bits.push(filters.region);
  if (filters.cities && filters.cities.length) bits.push(filters.cities.join(", "));
  if (filters.types && filters.types.length && filters.types.length < 7) bits.push(filters.types.join(", "));
  if (filters.min && filters.min !== "any") bits.push("min " + filters.min);
  if (filters.max && filters.max !== "any") bits.push("max " + filters.max);
  if (filters.beds) bits.push(filters.beds + "+ beds");
  if (filters.baths) bits.push(filters.baths + "+ baths");
  if (filters.age) bits.push("age " + filters.age);
  if (filters.bsmt) bits.push("basement " + filters.bsmt);
  if (filters.comm) bits.push(filters.comm);
  if (filters.sort === "desc") bits.push("high to low");
  if (filters.view) bits.push(filters.view);
  return bits.join(" · ") || "All homes";
}

function listRows(parent, rows, empty) {
  clear(parent);
  if (!rows.length) {
    addText(parent, "p", empty);
    return;
  }
  var max = rows[0].count || 1;
  rows.forEach(function (row) { bar(parent, label(row.id), row.count, max); });
}

function render(data) {
  document.getElementById("dashboard").hidden = false;
  document.getElementById("key-form").hidden = true;
  var totals = data.totals || {};
  var cards = [
    [totals.visitors || 0, "Visitors"],
    [totals.pageViews || 0, "Page views"],
    [totals.formSubmits || 0, "Lead form submissions"],
    [totals.videoPlays || 0, "Video plays"],
    [totals.videoWithSound || 0, "Plays with sound"],
    [totals.filterChanges || 0, "Filter changes"],
    [totals.offmarketViews || 0, "Off-market page views"],
    [totals.offmarketLeads || 0, "Off-market access requests"],
    [totals.offmarketSellers || 0, "Off-market seller requests"],
    [totals.homeValueRequests || 0, "Home value report requests"],
  ];
  var box = document.getElementById("totals");
  clear(box);
  cards.forEach(function (card) {
    var li = document.createElement("article");
    li.className = "stat-card";
    addText(li, "strong", String(card[0]));
    addText(li, "span", card[1]);
    box.appendChild(li);
  });
  var days = document.getElementById("days");
  clear(days);
  (data.days || []).forEach(function (day) {
    var tr = document.createElement("tr");
    [day.date, day.visitors, day.pageViews, day.open, day.vip].forEach(function (value) {
      addText(tr, "td", String(value));
    });
    days.appendChild(tr);
  });
  if (!(data.days || []).length) {
    var tr = document.createElement("tr");
    var td = addText(tr, "td", "No page views yet.");
    td.colSpan = 5;
    days.appendChild(tr);
  }
  var entry = document.getElementById("entry-bars");
  clear(entry);
  var openViews = totals.openViews || 0;
  var vipViews = totals.vipViews || 0;
  var entryMax = Math.max(openViews, vipViews, 1);
  bar(entry, "Open", openViews, entryMax);
  bar(entry, "VIP", vipViews, entryMax);
  addText(entry, "p", (totals.openVisitors || 0) + " open visitors · " + (totals.vipVisitors || 0) + " VIP visitors");
  var ctas = document.getElementById("ctas");
  clear(ctas);
  var ctaRows = data.ctas || [];
  if (!ctaRows.length) addText(ctas, "p", "No CTA clicks yet.");
  else {
    var ctaMax = ctaRows[0].count || 1;
    ctaRows.forEach(function (row) { bar(ctas, CTA_LABELS[row.id] || row.id, row.count, ctaMax); });
  }
  var categories = document.getElementById("categories");
  clear(categories);
  var categoryRows = data.categories || [];
  if (!categoryRows.length) addText(categories, "p", "No category clicks yet.");
  else {
    var categoryMax = categoryRows[0].count || 1;
    categoryRows.forEach(function (row) { bar(categories, row.id, row.count, categoryMax); });
  }
  listRows(document.getElementById("top-views"), data.topListings || [], "No listing views yet.");
  listRows(document.getElementById("top-favs"), data.topFavourites || [], "No favourites yet.");
  var filters = document.getElementById("filters");
  clear(filters);
  var recent = data.recentFilters || [];
  if (!recent.length) addText(filters, "p", "No filter changes yet.");
  recent.forEach(function (item) {
    var p = document.createElement("p");
    var when = item.ts ? item.ts.replace("T", " ").slice(0, 16) : "";
    p.textContent = when + " · " + filterLine(item.filters);
    filters.appendChild(p);
  });
  var generated = document.getElementById("generated");
  generated.textContent = "Updated " + (data.generatedAt || "") + (data.truncated ? " · showing the first 10,000 stored events" : "");
}

async function load(key) {
  var error = document.getElementById("key-error");
  error.hidden = true;
  var response = await fetch("/.netlify/functions/stats", { headers: { "x-stats-key": key }, cache: "no-store" });
  var data = await response.json().catch(function () { return {}; });
  if (!response.ok) {
    error.hidden = false;
    error.textContent = response.status === 401 ? "That key doesn't match." : (data.error || "The stats service didn't respond. The public site still works.");
    return;
  }
  try { sessionStorage.setItem("posh.statsKey", key); } catch (err) {}
  render(data);
}

document.getElementById("key-form").addEventListener("submit", function (event) {
  event.preventDefault();
  load(document.getElementById("stats-key").value);
});

document.getElementById("forget-key").addEventListener("click", function () {
  try { sessionStorage.removeItem("posh.statsKey"); } catch (err) {}
  document.getElementById("dashboard").hidden = true;
  document.getElementById("key-form").hidden = false;
  document.getElementById("stats-key").value = "";
});

loadNames().then(function () {
  var saved = "";
  try { saved = sessionStorage.getItem("posh.statsKey") || ""; } catch (err) {}
  if (saved) load(saved);
});
