var moneyFmt = new Intl.NumberFormat("en-CA", {
  style: "currency",
  currency: "CAD",
  maximumFractionDigits: 0,
});

export function esc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function money(amount) {
  return moneyFmt.format(amount);
}

export function moneyLine(amount, listing) {
  var text = money(Number(amount));
  if (listing && listing.priceUnit === "month") return text + "/mo";
  return text;
}

export function favKey(listing) {
  return (listing.category || "power-of-sale") + "/" + (listing.citySlug || "_") + "/" + listing.id;
}

export function listingHref(listing) {
  var category = listing.category || "power-of-sale";
  return "#/c/" + category + "/" + encodeURIComponent(listing.citySlug || "_") + "/" + encodeURIComponent(listing.id);
}

export function assetUrl(path) {
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  if (path.charAt(0) === "/") return path;
  return "/" + path;
}

export function kribUrl(value) {
  if (typeof value !== "string" || !value) return "";
  try {
    var parsed = new URL(value);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
  } catch (err) {
    return "";
  }
  return "";
}

export function formatSoldDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return "";
  var parts = iso.split("-").map(Number);
  var dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 16, 0, 0));
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(dt);
}

export function askDelta(listing) {
  var list = Number(listing.listPrice);
  var sold = Number(listing.soldPrice);
  if (!Number.isFinite(list) || !Number.isFinite(sold) || list <= 0) return null;
  var whole = Math.round(((sold - list) / list) * 100);
  var label = whole === 0 ? "At asking" : whole > 0 ? whole + "% over asking" : Math.abs(whole) + "% under asking";
  return { pct: whole, label: label };
}

export function bedLabel(beds) {
  if (beds == null || beds === "") return "Beds not listed";
  var text = String(beds);
  if (/^\d+\+\d+$/.test(text)) return text + " beds";
  if (Number(text) === 1) return "1 bed";
  return text + " beds";
}

export function feeText(listing) {
  var f = listing && listing.feeMonthly;
  if (f == null || !Number.isFinite(Number(f)) || Number(f) <= 0) return "";
  var n = Number(f);
  return "Maintenance fee: $" + n.toLocaleString("en-CA", { maximumFractionDigits: 2 }) + "/mo";
}

export function ownershipText(listing) {
  if (!listing || listing.type !== "Townhouse" || !listing.ownership) return "";
  if (listing.ownership === "freehold") return "Freehold";
  return feeText(listing) || "Maintenance fee (condo townhouse)";
}

export function ageText(listing, short) {
  var a = listing && listing.age ? String(listing.age) : "";
  if (!a) return "";
  if (a === "New") return "New";
  var span = a.replace("-", "\u2013");
  return span + (short ? " yrs" : " years");
}

export function bedBath(listing) {
  var beds = bedLabel(listing.beds);
  var baths = listing.baths == null || listing.baths === "" ? "Baths not listed" : listing.baths + " bath" + (Number(listing.baths) === 1 ? "" : "s");
  return beds + " · " + baths;
}

export function placeLine(listing) {
  if (listing.neighbourhood && listing.city) return listing.neighbourhood + ", " + listing.city;
  return listing.city || listing.neighbourhood || "";
}

export function tooltipText(listing, ctx) {
  var text = listing.address || "Home";
  if (listing.status === "sold") {
    if (ctx && ctx.unlocked && Number.isFinite(Number(listing.soldPrice))) text += " · " + money(Number(listing.soldPrice));
    else text += " · Sold";
  } else if (listing.price != null && Number.isFinite(Number(listing.price))) text += " · " + moneyLine(listing.price, listing);
  else text += " · Price on request";
  return text;
}

export function cardPhoto(listing) {
  if (listing.photos && listing.photos.length) return assetUrl(listing.photos[0]);
  if (listing.photoUrls && listing.photoUrls.length) return assetUrl(listing.photoUrls[0]);
  return "";
}

function heartButton(listing, ctx) {
  var key = favKey(listing);
  var on = ctx.favs && ctx.favs.has(key);
  var label = (on ? "Remove " : "Save ") + listing.address + (on ? " from favourites" : " to favourites");
  return (
    '<button type="button" class="heart on-photo" data-fav="' + esc(key) + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + esc(label) + '">' +
      '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 21s-6.7-4.4-9.3-8.2C.6 9.6 1.8 6 5.2 5.3c1.8-.4 3.5.2 4.6 1.7 1.1-1.5 2.8-2.1 4.6-1.7 3.4.7 4.6 4.3 2.5 7.5C18.7 16.6 12 21 12 21z"/></svg>' +
    "</button>"
  );
}

export function priceBlockHtml(listing, ctx) {
  var unlocked = !!(ctx && ctx.unlocked);
  if (listing.status === "sold" && !unlocked) {
    return (
      '<div class="sold-lock">' +
        '<p class="sold-lock-label">Sold price</p>' +
        '<div class="sold-lock-bars" aria-hidden="true"><span></span><span></span><span></span></div>' +
        '<button type="button" class="btn btn-primary btn-small" data-open-sold-form>Sign up free to see sold prices</button>' +
      "</div>"
    );
  }
  if (listing.status === "sold") {
    var sold = Number(listing.soldPrice);
    var list = Number(listing.listPrice);
    var delta = askDelta(listing);
    var date = formatSoldDate(listing.soldDate);
    var html = '<p class="card-price">' + (Number.isFinite(sold) ? esc(moneyLine(sold, listing)) : "Sold") + "</p>";
    var bits = [];
    if (Number.isFinite(list)) bits.push("List " + moneyLine(list, listing));
    if (delta) bits.push(delta.label);
    if (bits.length) html += '<p class="sold-compare">' + esc(bits.join(" · ")) + "</p>";
    if (date) html += '<p class="sold-date">Sold ' + esc(date) + "</p>";
    return html;
  }
  if (listing.price == null || listing.price === "" || !Number.isFinite(Number(listing.price))) {
    var note = listing.priceNote && listing.priceNote !== "Price on request" ? listing.priceNote : "";
    return '<p class="card-price price-request">Price on request</p>' + (note ? '<p class="card-meta">' + esc(note) + "</p>" : "");
  }
  return '<p class="card-price">' + esc(moneyLine(listing.price, listing)) + "</p>";
}

export function cardHtml(listing, ctx) {
  var photo = cardPhoto(listing);
  var lazy = ctx && ctx.index > 1;
  var typeLine = listing.propertyType || listing.type || "";
  if (listing.propertySubtype) typeLine += (typeLine ? " · " : "") + listing.propertySubtype;
  var badges = "";
  if (listing.sample) badges += '<span class="badge badge-sample">Sample</span> ';
  if (listing.status === "sold") badges += '<span class="badge badge-sold">Sold</span> ';
  if (listing.region) badges += '<span class="badge">' + esc(listing.region) + "</span> ";
  return (
    '<div class="card-wrap">' +
      heartButton(listing, ctx || {}) +
      '<a class="card" href="' + listingHref(listing) + '" data-id="' + esc(listing.id) + '">' +
        (photo
          ? '<img class="card-photo" src="' + esc(photo) + '" alt="" width="640" height="400"' +
            (lazy ? ' loading="lazy"' : ' fetchpriority="high"') +
            ' decoding="async">'
          : "") +
        '<p class="card-kicker">' + badges + esc(placeLine(listing)) + "</p>" +
        priceBlockHtml(listing, ctx) +
        '<p class="card-address">' + esc(listing.address) + "</p>" +
        (typeLine ? '<p class="card-type">' + esc(typeLine) + "</p>" : "") +
        '<p class="card-meta">' + esc(bedBath(listing)) + "</p>" +
        (listing.age && listing.category !== "lease" ? '<p class="card-age">Age: ' + esc(ageText(listing, true)) + "</p>" : "") +
        (ownershipText(listing) ? '<p class="card-age card-own">' + esc(ownershipText(listing)) + "</p>" : "") +
        (listing.type === "Condo" && feeText(listing) ? '<p class="card-age card-fee">' + esc(feeText(listing)) + "</p>" : "") +
      "</a>" +
    "</div>"
  );
}

function infoRow(label, value) {
  if (value == null || value === "") return "";
  return '<div class="info-row"><dt>' + esc(label) + "</dt><dd>" + esc(value) + "</dd></div>";
}

export function infoHtml(listing, ctx) {
  var unlocked = !!(ctx && ctx.unlocked);
  var rows = "";
  rows += infoRow("Status", listing.status === "sold" ? "Sold" : "For sale");
  rows += infoRow("Property type", listing.propertyType || listing.type);
  rows += infoRow("Subtype", listing.propertySubtype);
  rows += infoRow("Bedrooms", listing.beds == null || listing.beds === "" ? "" : String(listing.beds));
  rows += infoRow("Bathrooms", listing.baths == null || listing.baths === "" ? "" : String(listing.baths));
  rows += infoRow("Lot", listing.lot);
  if (listing.category !== "lease") rows += infoRow("Age of property", ageText(listing, false));
  rows += infoRow("Ownership", ownershipText(listing));
  if (listing.type === "Condo") rows += infoRow("Maintenance fee", listing.feeMonthly ? "$" + Number(listing.feeMonthly).toLocaleString("en-CA", { maximumFractionDigits: 2 }) + "/mo" : "");
  rows += infoRow("Basement", listing.basement);
  rows += infoRow("Parking", listing.parking);
  rows += infoRow("Days on market", listing.dom == null || listing.dom === "" ? "" : String(listing.dom));
  rows += infoRow("Neighbourhood", listing.neighbourhood);
  rows += infoRow("City", listing.city);
  rows += infoRow("Region", listing.region);
  if (listing.status !== "sold") {
    if (listing.price == null || !Number.isFinite(Number(listing.price))) rows += infoRow("Asking price", listing.priceNote || "Price on request");
    else rows += infoRow(listing.priceUnit === "month" ? "Rent" : "Asking price", moneyLine(listing.price, listing));
  } else if (unlocked) {
    if (Number.isFinite(Number(listing.listPrice))) rows += infoRow("List price", moneyLine(listing.listPrice, listing));
    if (Number.isFinite(Number(listing.soldPrice))) rows += infoRow("Sold price", moneyLine(listing.soldPrice, listing));
    var delta = askDelta(listing);
    if (delta) rows += infoRow("Compared with asking", delta.label);
    var date = formatSoldDate(listing.soldDate);
    if (date) rows += infoRow("Sold date", date);
  }
  return '<section class="info" aria-labelledby="info-h"><h2 id="info-h">Property Information</h2><dl class="info-grid">' + rows + "</dl></section>";
}

export function remarksHtml(listing) {
  var text = String(listing.remarks || "").trim();
  if (!text) return "";
  var paras = text.split(/\n{1,}/).map(function (line) {
    var trimmed = line.trim();
    return trimmed ? "<p>" + esc(trimmed) + "</p>" : "";
  }).join("");
  if (!paras) return "";
  return '<section class="remarks" aria-labelledby="remarks-h"><h2 id="remarks-h">Client Remarks</h2>' + paras + "</section>";
}
