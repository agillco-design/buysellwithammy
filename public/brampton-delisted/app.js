(function () {
  "use strict";
  var P = window.PROPERTIES || [];
  var current = 0;
  var photo = 0;

  function esc(s) {
    return String(s == null ? "n/a" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function photoSrc(p, i) { return "photos/" + p.slug + "/photo-" + pad(i + 1) + ".jpg"; }
  function thumbSrc(p, i) { return "photos/" + p.slug + "/thumbs/photo-" + pad(i + 1) + ".jpg"; }
  function fullName(p) { return p.address + ", " + p.neighbourhood + ", " + p.city; }

  var selector = document.getElementById("selector");
  var propertyEl = document.getElementById("property");
  var positionEl = document.getElementById("prop-position");

  function buildSelector() {
    selector.innerHTML = P.map(function (p, i) {
      return '<button type="button" class="sel-card" role="tab" id="tab-' + p.id + '" data-index="' + i + '" aria-selected="' + (i === 0) + '">' +
        '<img src="' + thumbSrc(p, 0) + '" alt="" loading="' + (i < 3 ? "eager" : "lazy") + '">' +
        '<span class="sel-body"><span class="sel-num">Home ' + (i + 1) + '</span><strong>' + esc(p.address) + '</strong>' +
        '<span class="sel-sub">' + esc(p.neighbourhood) + '</span><span class="sel-price">' + esc(p.price) + '</span></span></button>';
    }).join("");
    selector.addEventListener("click", function (e) {
      var b = e.target.closest(".sel-card");
      if (b) select(Number(b.dataset.index), true);
    });
  }

  function renderProperty() {
    var p = P[current];
    var thumbs = "";
    for (var i = 0; i < p.photos; i++) {
      thumbs += '<button type="button" data-photo="' + i + '" aria-label="Photo ' + (i + 1) + ' of ' + p.photos + '" aria-current="' + (i === 0) + '">' +
        '<img src="' + thumbSrc(p, i) + '" alt="" loading="lazy"></button>';
    }
    var facts = [
      ["Last asking price", p.price],
      ["Status", "Off market · " + p.status + " · " + p.offMarket + (p.statusNote ? " (" + p.statusNote + ")" : "")],
      ["Last listed", p.lastListed],
      ["MLS® #", p.mls],
      ["Neighbourhood", p.neighbourhood + ", " + p.city + ", ON " + p.postal],
      ["Type / style", p.type + " · " + p.style],
      ["Bedrooms", p.beds + (p.bedsNote ? " (" + p.bedsNote + ")" : "")],
      ["Bathrooms", p.baths],
      ["Interior size", p.sqft],
      ["Kitchens", p.kitchens],
      ["Garage", p.garage],
      ["Basement", p.basement],
      ["Lot", p.lot],
      ["Property taxes", p.taxes],
      ["Heating / cooling", p.heating],
      ["Listed by", p.brokerage],
      ["Listing history", p.history]
    ];
    propertyEl.innerHTML =
      '<div class="prop-head"><div>' +
        '<p class="eyebrow">Home ' + (current + 1) + ' of ' + P.length + '</p>' +
        '<h2>' + esc(p.address) + '</h2>' +
        '<p class="prop-loc">' + esc(p.neighbourhood) + ', ' + esc(p.city) + ', ON ' + esc(p.postal) + '</p>' +
        '<div class="badges"><span class="badge badge-off">Off market</span><span class="badge badge-status">' + esc(p.status) + ' · ' + esc(p.offMarket) + '</span><span class="badge">MLS® ' + esc(p.mls) + '</span></div>' +
      '</div>' +
      '<div class="prop-price"><span class="price-label">Last asking price</span><span class="price">' + esc(p.price) + '</span></div></div>' +

      '<div class="gallery" id="gallery">' +
        '<div class="stage" id="stage">' +
          '<img id="stage-img" src="' + photoSrc(p, 0) + '" alt="' + esc(p.address) + ', photo 1 of ' + p.photos + '">' +
          '<button type="button" class="g-arrow g-prev" id="g-prev" aria-label="Previous photo">‹</button>' +
          '<button type="button" class="g-arrow g-next" id="g-next" aria-label="Next photo">›</button>' +
          '<button type="button" class="g-expand" id="g-expand">View full screen</button>' +
          '<span class="g-count" id="g-count">1 / ' + p.photos + '</span>' +
        '</div>' +
        '<div class="thumbs" id="thumbs">' + thumbs + '</div>' +
      '</div>' +
      '<p class="gallery-hint">Use the arrows, thumbnails, the left and right arrow keys, or swipe to browse all ' + p.photos + ' photos. Tap a photo to view it full screen.</p>' +

      '<div class="key-facts">' +
        '<div class="kf"><strong>' + esc(p.beds) + '</strong><span>Bedrooms</span></div>' +
        '<div class="kf"><strong>' + esc(p.baths.replace(/ \(.*\)/, "")) + '</strong><span>Bathrooms</span></div>' +
        '<div class="kf"><strong>2,500–3,000</strong><span>Sq ft</span></div>' +
        '<div class="kf"><strong>Double</strong><span>Car garage</span></div>' +
        '<div class="kf"><strong>' + esc(p.style) + '</strong><span>' + esc(p.type) + '</span></div>' +
        '<div class="kf"><strong>' + p.photos + '</strong><span>Photos</span></div>' +
      '</div>' +

      '<div class="detail-grid">' +
        '<div class="panel"><h3>Listing details</h3><dl class="facts">' +
          facts.map(function (f) { return '<dt>' + esc(f[0]) + '</dt><dd>' + esc(f[1] || "n/a") + '</dd>'; }).join("") +
        '</dl></div>' +
        '<div class="panel"><h3>About this home</h3><ul class="highlights">' +
          p.highlights.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join("") +
        '</ul><p class="included"><strong>Included:</strong> ' + esc(p.included) + '</p>' +
        '<p class="source-link muted">Source: <a href="' + esc(p.source) + '" target="_blank" rel="noopener">Krib listing record for ' + esc(p.address) + '</a></p></div>' +
      '</div>' +
      '<div class="prop-actions">' +
        '<button type="button" class="btn btn-primary" data-book data-prop="' + current + '">Book a Showing at ' + esc(p.address) + '</button>' +
        '<a class="btn btn-secondary" href="tel:+16478789898">Call Ammy · 647-878-9898</a>' +
      '</div>';

    photo = 0;
    wireGallery();
    document.querySelectorAll(".sel-card").forEach(function (b, i) { b.setAttribute("aria-selected", String(i === current)); });
    positionEl.textContent = "Home " + (current + 1) + " of " + P.length;
    document.querySelectorAll("#compare tbody tr").forEach(function (tr, i) { tr.classList.toggle("is-active", i === current); });
    document.title = p.address + ", Brampton | Off-Market Homes | Ammy Gill";
  }

  function showPhoto(i) {
    var p = P[current];
    photo = (i + p.photos) % p.photos;
    var img = document.getElementById("stage-img");
    img.src = photoSrc(p, photo);
    img.alt = p.address + ", photo " + (photo + 1) + " of " + p.photos;
    document.getElementById("g-count").textContent = (photo + 1) + " / " + p.photos;
    var thumbs = document.getElementById("thumbs");
    thumbs.querySelectorAll("button").forEach(function (b, j) {
      b.setAttribute("aria-current", String(j === photo));
      if (j === photo) {
        var left = b.offsetLeft - thumbs.clientWidth / 2 + b.clientWidth / 2;
        thumbs.scrollTo({ left: left, behavior: "smooth" });
      }
    });
    // preload neighbours
    [photo + 1, photo - 1].forEach(function (n) { var im = new Image(); im.src = photoSrc(p, (n + p.photos) % p.photos); });
    if (!lightbox.hidden) updateLightbox();
  }

  function wireGallery() {
    document.getElementById("g-prev").addEventListener("click", function () { showPhoto(photo - 1); });
    document.getElementById("g-next").addEventListener("click", function () { showPhoto(photo + 1); });
    document.getElementById("g-expand").addEventListener("click", openLightbox);
    document.getElementById("stage-img").addEventListener("click", openLightbox);
    document.getElementById("thumbs").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-photo]");
      if (b) showPhoto(Number(b.dataset.photo));
    });
    var stage = document.getElementById("stage");
    var x0 = null, y0 = null;
    stage.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    stage.addEventListener("touchend", function (e) {
      if (x0 == null) return;
      var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) showPhoto(photo + (dx < 0 ? 1 : -1));
      x0 = y0 = null;
    }, { passive: true });
  }

  function select(i, scroll) {
    current = (i + P.length) % P.length;
    renderProperty();
    if (history.replaceState) history.replaceState(null, "", "#" + P[current].slug);
    if (scroll) {
      var top = document.querySelector(".selector-wrap").getBoundingClientRect().top + window.scrollY - 70;
      window.scrollTo({ top: top, behavior: "smooth" });
    }
  }

  // comparison table
  function buildCompare() {
    var rows = [
      ["Last asking", function (p) { return p.price; }],
      ["Status", function (p) { return p.status + " · " + p.offMarket; }],
      ["MLS® #", function (p) { return p.mls; }],
      ["Neighbourhood", function (p) { return p.neighbourhood; }],
      ["Style", function (p) { return p.type + " " + p.style; }],
      ["Bedrooms", function (p) { return p.beds; }],
      ["Bathrooms", function (p) { return p.baths; }],
      ["Size", function (p) { return p.sqft.split(" (")[0]; }],
      ["Garage", function (p) { return p.garage.split(" (")[0]; }],
      ["Basement", function (p) { return p.basement.split(";")[0].split(" (")[0]; }],
      ["Lot", function (p) { return p.lot; }],
      ["Taxes", function (p) { return p.taxes; }],
      ["Photos", function (p) { return String(p.photos); }]
    ];
    var html = '<thead><tr><th scope="col">Detail</th>' + P.map(function (p, i) {
      return '<th scope="col"><a href="#' + p.slug + '" data-index="' + i + '">' + esc(p.address) + '</a></th>';
    }).join("") + '</tr></thead><tbody>';
    rows.forEach(function (r) {
      html += '<tr><th scope="row">' + esc(r[0]) + '</th>' + P.map(function (p) { return '<td>' + esc(r[1](p)) + '</td>'; }).join("") + '</tr>';
    });
    html += '<tr><th scope="row"></th>' + P.map(function (p, i) {
      return '<td><button type="button" class="btn btn-primary btn-small" data-book data-prop="' + i + '">Book a Showing</button></td>';
    }).join("") + '</tr></tbody>';
    var t = document.getElementById("compare");
    // transpose: one row per property is nicer on mobile? keep details as rows, properties as columns
    t.innerHTML = html;
    t.addEventListener("click", function (e) {
      if (e.target.closest("[data-book]")) return;
      var a = e.target.closest("a[data-index]");
      var cell = e.target.closest("td, th");
      var idx = a ? Number(a.dataset.index) : (cell ? cell.cellIndex - 1 : -1);
      if (idx >= 0) { e.preventDefault(); select(idx, true); }
    });
  }

  document.getElementById("prev-prop").addEventListener("click", function () { select(current - 1, true); });
  document.getElementById("next-prop").addEventListener("click", function () { select(current + 1, true); });

  // lightbox
  var lightbox = document.getElementById("lightbox");
  var lbImg = document.getElementById("lb-img");
  var lastFocus = null;
  function updateLightbox() {
    var p = P[current];
    lbImg.src = photoSrc(p, photo);
    lbImg.alt = p.address + ", photo " + (photo + 1) + " of " + p.photos;
    document.getElementById("lb-count").textContent = p.address + " · " + (photo + 1) + " / " + p.photos;
  }
  function openLightbox() {
    lastFocus = document.activeElement;
    lightbox.hidden = false;
    document.body.style.overflow = "hidden";
    updateLightbox();
    document.getElementById("lb-close").focus();
  }
  function closeLightbox() {
    lightbox.hidden = true;
    document.body.style.overflow = "";
    if (lastFocus) lastFocus.focus();
  }
  document.getElementById("lb-close").addEventListener("click", closeLightbox);
  document.getElementById("lb-prev").addEventListener("click", function () { showPhoto(photo - 1); });
  document.getElementById("lb-next").addEventListener("click", function () { showPhoto(photo + 1); });
  lightbox.addEventListener("click", function (e) { if (e.target === lightbox) closeLightbox(); });
  (function () {
    var x0 = null;
    lightbox.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    lightbox.addEventListener("touchend", function (e) {
      if (x0 == null) return;
      var dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 40) showPhoto(photo + (dx < 0 ? 1 : -1));
      x0 = null;
    }, { passive: true });
  })();

  // booking modal
  var modal = document.getElementById("book-modal");
  var bookSelect = document.getElementById("book-property");
  var modalFocus = null;
  bookSelect.innerHTML = P.map(function (p, i) { return '<option value="' + i + '">' + esc(fullName(p)) + ' (MLS® ' + esc(p.mls) + ')</option>'; }).join("") +
    '<option value="any">Any of the 5 homes / not sure yet</option>';

  function updateBookLinks() {
    var v = bookSelect.value;
    var label = v === "any" ? "the 5 off-market Brampton homes" : fullName(P[Number(v)]);
    var subject = "Showing request: " + (v === "any" ? "Off-market Brampton homes" : P[Number(v)].address + ", Brampton");
    var body = "Hi Ammy,\n\nI'd like to book a showing for " + label + (v === "any" ? "" : " (MLS® " + P[Number(v)].mls + ")") + ".\n\nMy preferred day/time: \n\nThank you,\n";
    document.getElementById("book-email").href = "mailto:agillco@gmail.com?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
    var sms = "Hi Ammy, I'd like to book a showing for " + label + ".";
    var isiOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    document.getElementById("book-sms").href = "sms:+16478789898" + (isiOS ? "&" : "?") + "body=" + encodeURIComponent(sms);
    document.getElementById("form-property").value = v === "any" ? "Any of the 5 homes" : fullName(P[Number(v)]) + " (MLS " + P[Number(v)].mls + ")";
  }
  bookSelect.addEventListener("change", updateBookLinks);

  function openBook(idx) {
    modalFocus = document.activeElement;
    bookSelect.value = (idx == null || isNaN(idx)) ? String(current) : String(idx);
    updateBookLinks();
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    bookSelect.focus();
  }
  function closeBook() {
    modal.hidden = true;
    document.body.style.overflow = "";
    if (modalFocus) modalFocus.focus();
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-book]");
    if (b) { openBook(b.dataset.prop != null ? Number(b.dataset.prop) : null); return; }
    if (e.target.closest("#book-modal [data-close]")) closeBook();
  });

  document.getElementById("book-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var form = e.target;
    var status = document.getElementById("form-status");
    if (!form.reportValidity()) return;
    status.textContent = "Sending…";
    var data = new URLSearchParams(new FormData(form)).toString();
    fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: data })
      .then(function (r) {
        if (!r.ok) throw new Error("status " + r.status);
        window.location.href = "thanks.html";
      })
      .catch(function () {
        status.innerHTML = 'Sorry, the form could not be sent. Please <a href="' + document.getElementById("book-email").href + '">email Ammy</a> or call <a href="tel:+16478789898">647-878-9898</a>.';
      });
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (!lightbox.hidden) closeLightbox();
      else if (!modal.hidden) closeBook();
      return;
    }
    if (!modal.hidden) return;
    var tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea") return;
    if (e.key === "ArrowLeft") { showPhoto(photo - 1); }
    else if (e.key === "ArrowRight") { showPhoto(photo + 1); }
  });

  buildSelector();
  buildCompare();
  function hashIndex() {
    var hash = decodeURIComponent(location.hash.replace(/^#/, ""));
    return P.findIndex(function (p) { return p.slug === hash; });
  }
  window.addEventListener("hashchange", function () {
    var i = hashIndex();
    if (i >= 0 && i !== current) select(i, false);
  });
  var hash = decodeURIComponent(location.hash.replace(/^#/, ""));
  var start = P.findIndex(function (p) { return p.slug === hash; });
  current = start >= 0 ? start : 0;
  renderProperty();
})();
